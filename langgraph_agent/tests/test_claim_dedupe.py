"""A payment told twice makes ONE pending claim: Meta replaying a webhook (same
message id) is dropped at the WhatsApp server, and a resent "I paid ... ref X"
with the same reference is recognised as the same payment. Two copies arriving
together cannot both insert (per-tenant lock)."""
import asyncio
import os
import uuid
from datetime import date

import psycopg
import pytest

import app.core_workflows.rent_reminder.conversation as conv
from app.core_workflows.rent_reminder import ledger

TODAY = date(2026, 12, 16)


def test_same_reference_any_case_is_a_duplicate():
    existing = {"reference": "test-2", "claim_text": "I paid 42000 ref test-2", "details": {"messages": []}}
    assert conv.is_duplicate_claim(existing, {"reference": "TEST-2"}, "I paid 42000 ref TEST-2")
    assert not conv.is_duplicate_claim(existing, {"reference": "TEST-3"}, "I paid 42000 ref TEST-3")


def test_without_reference_only_identical_text_is_a_duplicate():
    existing = {"reference": None, "claim_text": "I paid the rent", "details": {"messages": [{"text": "I paid the rent"}]}}
    assert conv.is_duplicate_claim(existing, {"reference": None}, "  i paid   the rent ")
    assert not conv.is_duplicate_claim(existing, {"reference": None}, "I paid 42000 by bank transfer")


@pytest.mark.asyncio
async def test_duplicate_claim_gets_no_new_alert(monkeypatch):
    acc = {"lease": {"lease_id": "L-1", "tenant_id": "T-1", "tenant_name": "Test Tenant One",
                     "property_address": "1 Test Street", "lease_start_date": date(2026, 2, 1), "monthly_rent": 55000.0,
                     "rules": ledger.rules_for({}), "company_timezone": "Asia/Karachi"},
           "currency": "PKR", "open_charges": [], "balance": 0, "payment_methods": [],
           "pending_claims": [{"payment_id": 25, "status": "CLAIMED"}]}

    async def tenant_account(tid):
        return acc

    async def add(pid, claim, text, channel):
        return {"payment_id": pid, "updated": True, "duplicate": True}

    alerts = []
    monkeypatch.setattr(ledger, "tenant_account", tenant_account)
    monkeypatch.setattr(conv, "_add_to_claim", add)
    monkeypatch.setattr(conv, "_alert_claim", lambda *a: alerts.append(a) or "DISPATCHED")
    out = await conv.answer({"status": "known", "user_id": "T-1"}, "I paid 42000 ref TEST-2", "whatsapp", "923710151072",
                            today=TODAY)
    assert alerts == [] and out["alert"] == "DUPLICATE" and out["payment_id"] == 25
    assert "already have this payment (reference TEST-2)" in out["reply"]


def test_whatsapp_server_handles_each_message_id_once(monkeypatch):
    import input_channels.whatsapp_server as ws
    monkeypatch.setattr(ws, "_seen_messages", {})
    assert ws._already_handled("wamid.A") is False
    assert ws._already_handled("wamid.A") is True        # Meta replay
    assert ws._already_handled("wamid.B") is False       # a new message (the tenant resending) is still handled
    assert ws._already_handled(None) is False and ws._already_handled(None) is False
    monkeypatch.setattr(ws.time, "time", lambda: 10**12)  # long after the window
    assert ws._already_handled("wamid.A") is False


@pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")
@pytest.mark.asyncio
async def test_replay_and_resend_make_one_claim_on_dev(monkeypatch):
    from app.jobs.alerts import alert_service
    sent = []
    monkeypatch.setattr(alert_service, "_post_team_webhook", lambda m, meta: sent.append(m) or "DISPATCHED")
    url = os.environ["DATABASE_URL"]
    lease_id = f"L-PYTEST-{uuid.uuid4().hex[:6]}"
    tid = f"T-{lease_id}"
    async with await psycopg.AsyncConnection.connect(url) as c:
        await c.execute("INSERT INTO tenants (tenant_id, phone_or_email, name) VALUES (%s, %s, 'Pytest Tenant')",
                        (tid, f"pytest-{lease_id.lower()}@example.com"))
        await c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, lease_start_date, lease_end_date, monthly_rent, "
                        "status) VALUES (%s, %s, 'P-TEST-01', '2026-06-01', '2027-05-31', 42000, 'active')", (lease_id, tid))
        await c.commit()
    try:
        profile = {"status": "known", "user_id": tid, "name": "Pytest Tenant"}
        # two copies at the same moment (replay + resend racing), then a later resend in another case
        a, b = await asyncio.gather(
            conv.answer(profile, "I paid 42000 ref test-2", "whatsapp", "923710151072", today=TODAY),
            conv.answer(profile, "I paid 42000 ref test-2", "whatsapp", "923710151072", today=TODAY))
        c3 = await conv.answer(profile, "I paid 42000 ref TEST-2", "whatsapp", "923710151072", today=TODAY)
        async with await psycopg.AsyncConnection.connect(url) as c:
            rows = await (await c.execute(
                "SELECT payment_id, amount, reference, jsonb_array_length(details->'messages') FROM rent_payments "
                "WHERE lease_id = %s", (lease_id,))).fetchall()
        assert len(rows) == 1, rows
        assert rows[0][1] == 42000 and rows[0][2] == "test-2" and rows[0][3] == 1
        assert a["payment_id"] == b["payment_id"] == c3["payment_id"] == rows[0][0]
        assert sorted([a["alert"], b["alert"], c3["alert"]]) == ["DISPATCHED", "DUPLICATE", "DUPLICATE"]
        assert len(sent) == 1
    finally:
        async with await psycopg.AsyncConnection.connect(url) as c:
            await c.execute("DELETE FROM rent_payments WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM leases WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM tenants WHERE tenant_id = %s", (tid,))
            await c.commit()
