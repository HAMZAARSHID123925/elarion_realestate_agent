"""P11-13: "no, I have a maintenance issue" closes the hand-off / ticket that the
misread PREVIOUS message created; nothing else (emergencies, older items, other
conversations, tickets with a vendor, same-department follow-ups) is touched."""
import asyncio
import json
import os
import sys
import uuid
from datetime import datetime, timedelta

import psycopg
import pytest

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from app import intent_correction as ic


@pytest.mark.parametrize("text", ["no i  have some maintenance issue ,, my shink is leaking", "No, I meant my rent",
                                  "nope, it's about the lease", "Actually I need a plumber", "I meant the parking",
                                  "that's not what I meant", "Not that, my sink"])
def test_corrections(text):
    assert ic.is_correction(text)


@pytest.mark.parametrize("text", ["my sink is leaking", "is there a gym?", "nothing else, thanks", "notice period?",
                                  "know any plumbers?", "November rent"])
def test_not_corrections(text):
    assert not ic.is_correction(text)


def test_acknowledgement():
    assert ic.acknowledgement({"escalations": [], "tickets": []}) == ""
    assert "ignore that question" in ic.acknowledgement({"escalations": [22], "tickets": []})
    assert "cancelled that request" in ic.acknowledgement({"escalations": [], "tickets": ["TKT-1"]})


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
@pytest.mark.asyncio
async def test_correction_closes_only_the_misread_items_on_dev():
    url = os.environ["DATABASE_URL"]
    tag = uuid.uuid4().hex[:8]
    conv, other_conv = f"TF-pytest-{tag}", f"TF-pytest-other-{tag}"
    tid = f"T-PYTEST-{tag}"
    prev_text = "yaa i how some questions about policy"
    now = datetime.utcnow()
    async with await psycopg.AsyncConnection.connect(url) as c:
        await c.execute("INSERT INTO tenants (tenant_id, phone_or_email, name) VALUES (%s, %s, 'Pytest Tenant')",
                        (tid, f"pytest-{tag}@example.com"))
        await c.execute("INSERT INTO conversations (conversation_id, contact_name, channel) VALUES (%s, 'Pytest', 'whatsapp'), "
                        "(%s, 'Pytest', 'whatsapp')", (conv, other_conv))
        await c.execute("INSERT INTO conversation_messages (conversation_id, sender_type, sender_name, content, timestamp) "
                        "VALUES (%s, 'tenant', 'Pytest', %s, %s)", (conv, prev_text, now))

        def esc(reason, conversation, text, dept="faq"):
            meta = {"conversation_id": conversation, "tenant_text": text, "department": dept}
            return c.execute("INSERT INTO human_escalations (tenant_id, escalation_reason, escalation_priority, status, "
                             "description, metadata) VALUES (%s, %s, 'ESCALATION', 'OPEN', 'pytest', %s) RETURNING escalation_id",
                             (tid, reason, json.dumps(meta)))
        misread = (await (await esc("FAQ_HANDOFF", conv, prev_text)).fetchone())[0]
        emergency = (await (await esc("EMERGENCY", conv, prev_text, "maintenance")).fetchone())[0]
        older = (await (await esc("FAQ_HANDOFF", conv, "an older question")).fetchone())[0]
        elsewhere = (await (await esc("FAQ_HANDOFF", other_conv, prev_text)).fetchone())[0]
        await c.execute("INSERT INTO maintenance_tickets (ticket_id, tenant_id, category, description, urgency, status, created_at, "
                        "idempotency_key) VALUES (%s, %s, 'plumbing', 'pytest', 'medium', 'OPEN', %s, %s), "
                        "(%s, %s, 'plumbing', 'pytest old', 'medium', 'OPEN', %s, %s)",
                        (f"TKT-PY{tag}", tid, now - timedelta(seconds=20), f"pytest-{tag}-1",
                         f"TKT-PYOLD{tag}", tid, now - timedelta(hours=2), f"pytest-{tag}-2"))
        await c.commit()
    try:
        # still an FAQ question -> the FAQ hand-off is a follow-up, not a misread; the
        # maintenance ticket from the previous turn IS a misread (different workflow)
        same = await ic.close_misread(conversation_id=conv, current_department="faq",
                                      tenant_text="no, I meant the pet policy", tenant_id=tid)
        assert same == {"escalations": [], "tickets": [f"TKT-PY{tag}"]}
        done = await ic.close_misread(conversation_id=conv, current_department="rent_reminder",
                                      tenant_text="no, I meant my rent", tenant_id=tid)
        assert done == {"escalations": [misread], "tickets": []}
        async with await psycopg.AsyncConnection.connect(url) as c:
            st = dict(await (await c.execute("SELECT escalation_id, status FROM human_escalations WHERE escalation_id = ANY(%s)",
                                             ([misread, emergency, older, elsewhere],))).fetchall())
            tk = dict(await (await c.execute("SELECT ticket_id, status FROM maintenance_tickets WHERE tenant_id = %s",
                                             (tid,))).fetchall())
            audit = (await (await c.execute("SELECT count(*) FROM audit_logs WHERE details LIKE %s",
                                            (f"Escalation #{misread} closed.%",))).fetchone())[0]
        assert st == {misread: "CLOSED", emergency: "OPEN", older: "OPEN", elsewhere: "OPEN"}
        assert tk == {f"TKT-PY{tag}": "CANCELLED", f"TKT-PYOLD{tag}": "OPEN"}
        assert audit == 1
        # not a correction -> nothing happens
        assert await ic.close_misread(conversation_id=conv, current_department="maintenance",
                                      tenant_text="my sink is leaking", tenant_id=tid) == {"escalations": [], "tickets": []}
    finally:
        async with await psycopg.AsyncConnection.connect(url) as c:
            await c.execute("DELETE FROM audit_logs WHERE actor = %s AND (details LIKE %s OR details LIKE %s)",
                            (ic.ACTOR, f"Escalation #{misread} closed.%", f"Ticket TKT-PY{tag} cancelled.%"))
            await c.execute("DELETE FROM escalation_audit_logs WHERE escalation_id IN "
                            "(SELECT escalation_id FROM human_escalations WHERE tenant_id = %s)", (tid,))
            await c.execute("DELETE FROM human_escalations WHERE tenant_id = %s", (tid,))
            await c.execute("DELETE FROM maintenance_tickets WHERE tenant_id = %s", (tid,))
            await c.execute("DELETE FROM conversation_messages WHERE conversation_id IN (%s, %s)", (conv, other_conv))
            await c.execute("DELETE FROM conversations WHERE conversation_id IN (%s, %s)", (conv, other_conv))
            await c.execute("DELETE FROM tenants WHERE tenant_id = %s", (tid,))
            await c.commit()
