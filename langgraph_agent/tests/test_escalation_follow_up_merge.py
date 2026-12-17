"""P11-24 (live WhatsApp, 17 Dec): "i have a dog ...", "i have a dog", "so can i keep a peet"
opened escalations #89, #90 and #91 for one question. A follow-up in the same
conversation within 30 minutes is added to the open hand-off: same id, one alert."""
import os
import uuid

import psycopg
import pytest

import app.escalations as esc

dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
@pytest.mark.asyncio
async def test_follow_ups_join_the_open_faq_escalation(monkeypatch):
    alerts = []

    async def fake_notify(*a, **k):
        alerts.append(k.get("reason"))
    monkeypatch.setattr(esc, "notify_team", fake_notify)
    conv = f"pytest-merge-{uuid.uuid4().hex[:8]}"
    profile = {"status": "unknown"}
    texts = ["i have a dog ,,  and he want to living with me ???", "i have a dog", "so can i keep a peet"]
    ids = []
    try:
        for t in texts:
            e = esc.make_escalation(esc.FAQ_HANDOFF, f"Question not answered: {t}", department="faq")
            ids.append(await esc.raise_escalation(e, user_profile=profile, channel="whatsapp", contact="15550000000",
                                                  conversation_id=conv, tenant_text=t))
        assert ids[0] and ids == [ids[0]] * 3
        assert alerts == [esc.FAQ_HANDOFF]                       # the team is alerted once
        async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as c:
            row = await (await c.execute("SELECT description, metadata->'follow_ups' FROM human_escalations "
                                         "WHERE escalation_id = %s", (ids[0],))).fetchone()
        assert "Follow-up: i have a dog" in row[0] and "so can i keep a peet" in row[0]
        assert row[1] == texts[1:]

        # another reason, or a closed escalation, is never merged into
        other = esc.make_escalation(esc.RENT_HANDOFF, "rent question", department="rent_reminder")
        rent_id = await esc.raise_escalation(other, user_profile=profile, channel="whatsapp", contact="15550000000",
                                             conversation_id=conv, tenant_text="how much do I owe")
        assert rent_id and rent_id != ids[0]
        ids.append(rent_id)
    finally:
        async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as c:
            await c.execute("DELETE FROM escalation_audit_logs WHERE escalation_id = ANY(%s)", ([i for i in ids if i],))
            await c.execute("DELETE FROM human_escalations WHERE metadata->>'conversation_id' = %s", (conv,))
            await c.commit()


@pytest.mark.asyncio
async def test_no_conversation_or_emergency_is_never_merged():
    assert await esc._open_twin(esc.FAQ_HANDOFF, None) is None
    assert await esc._open_twin("EMERGENCY", "any-conversation") is None
