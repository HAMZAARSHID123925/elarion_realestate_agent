"""P4-6: renewal requests in the Approvals queue. The manager approves, asks for
more information or declines; the tenant is messaged on their channel (sends are
faked); the decision is stored once. DB tests use a throwaway request on the dev
branch and remove it afterwards."""
import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import renewal_decisions as rd
from app.api.auth import AuthenticatedUser, require_auth
from app.api.routers import approvals as approvals_router
from tests.auth_helpers import sign_in

REQ = {"notification_id": 5, "tenant_name": "Test Tenant One", "property_address": "1 Test Street, Lahore",
       "property_country": "PK",
       "lease_end_date": "2027-01-31", "lease_id": "L-TEST-01", "tenant_id": "T-TEST-01",
       "channel": "whatsapp", "contact": "923710151072", "tenant_contact": "+923710151072"}


def test_approve_message_has_the_checklist_and_no_false_receipt():
    text = rd.tenant_text("approve", REQ, None)
    assert text.startswith("Hi Test, an update on your lease renewal for 1 Test Street, Lahore: Your property manager has approved")
    assert "31 January 2027" in text
    assert "Signed Renewal Lease Agreement" in text and "CNIC" in text
    assert "can't be received in this chat yet" in text
    assert "received your" not in text.lower()


def test_request_info_and_decline_messages():
    ask = rd.tenant_text("request_info", REQ, "Can you confirm your current employer?")
    assert "needs a little more information" in ask and "Can you confirm your current employer?" in ask
    no = rd.tenant_text("decline", REQ, "The owner is selling the unit.")
    assert "decided not to renew your lease, which ends on 31 January 2027" in no
    assert "The owner is selling the unit." in no


@pytest.mark.parametrize("channel,contact,expected", [
    ("whatsapp", "923710151072", ("whatsapp", "+923710151072", "whatsapp")),
    ("vapi", "+923710151072", ("whatsapp", "+923710151072", "vapi")),
    ("email", "Tenant@Example.com", ("email", "tenant@example.com", "email")),
    (None, None, ("whatsapp", "+923710151072", "whatsapp")),  # falls back to the stored contact
])
def test_resolve_target(channel, contact, expected):
    req = {**REQ, "channel": channel, "contact": contact}
    assert rd.resolve_target(req) == expected


@pytest.mark.asyncio
async def test_send_uses_the_renewal_update_template_params(monkeypatch):
    seen = {}

    async def fake_send(to, text, template_key=None, params=None):
        seen.update(to=to, text=text, key=template_key, params=params)
        return {"status": "SENT", "mode": "template", "text": "rendered"}

    import app.whatsapp_send as ws
    monkeypatch.setattr(ws, "send_whatsapp", fake_send)
    out = await rd.send_to_tenant("approve", REQ, None)
    assert out["status"] == "SENT" and out["mode"] == "template"
    assert seen["to"] == "+923710151072" and seen["key"] == "renewal_update"
    assert seen["params"][0] == "Test" and seen["params"][1] == "1 Test Street, Lahore"
    assert seen["params"][2].startswith("your property manager has approved")


@pytest.mark.asyncio
async def test_request_info_needs_a_note():
    with pytest.raises(rd.NoteRequired):
        await rd.decide(1, "request_info", "  ", "admin:test")


# ── API ──────────────────────────────────────────────────────────────────────

@pytest.fixture
def api(monkeypatch):
    calls = []

    async def fake_list(open_only=True, limit=100):
        return [{**REQ, "notification_type": "RENEWAL_INTENT_YES", "intent": "YES", "status": "PENDING",
                 "messages": []}]

    async def fake_decide(nid, decision, note, actor, request_id=None):
        calls.append((nid, decision, note, actor))
        if nid == 404:
            raise rd.RenewalNotPending(nid)
        if decision == "request_info" and not note:
            raise rd.NoteRequired("Write the question for the tenant.")
        return {"notification_id": nid, "decision": decision, "new_status": rd.DECISIONS[decision],
                "tenant_notified": True, "tenant_notification_status": "SENT",
                "tenant_notification_mode": "text", "tenant_message": "Hi"}

    class Empty:
        async def list_pending(self):
            return []

        async def list_escalations(self, limit=100):
            return []

    monkeypatch.setattr(approvals_router.renewal_decisions, "list_requests", fake_list)
    monkeypatch.setattr(approvals_router.renewal_decisions, "decide", fake_decide)
    monkeypatch.setattr(approvals_router, "maintenance_approval_service", Empty())
    monkeypatch.setattr(approvals_router, "escalation_repository", Empty())
    app = FastAPI()
    app.include_router(approvals_router.router)
    sign_in(app, AuthenticatedUser(key_identifier="tester", role="admin"))
    return TestClient(app), calls


def test_queue_lists_renewal_requests(api):
    client, _ = api
    body = client.get("/api/v1/approvals").json()
    assert body["total"] == 1 and body["renewals"][0]["lease_id"] == "L-TEST-01"
    assert body["renewals"][0]["intent"] == "YES"


def test_decision_endpoint(api):
    client, calls = api
    r = client.post("/api/v1/approvals/renewals/5/decision", json={"decision": "approve"})
    assert r.status_code == 200 and r.json()["new_status"] == "APPROVED" and r.json()["tenant_notified"] is True
    assert calls[-1] == (5, "approve", None, "admin:tester")
    assert client.post("/api/v1/approvals/renewals/404/decision", json={"decision": "decline"}).status_code == 404
    assert client.post("/api/v1/approvals/renewals/5/decision", json={"decision": "request_info"}).status_code == 422
    assert client.post("/api/v1/approvals/renewals/5/decision", json={"decision": "maybe"}).status_code == 422


# ── Dev branch: the decision is stored once ─────────────────────────────────

needs_dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                               reason="needs the Neon dev branch (.env.test)")


@needs_dev
@pytest.mark.asyncio
async def test_decide_on_the_dev_branch(monkeypatch):
    from app.core_workflows.rent_renewal.renewal_intent import repository

    sent = []

    async def fake_send(decision, req, note):
        sent.append((decision, req["lease_id"], req["channel"]))
        return {"status": "MOCKED", "channel": "whatsapp", "mode": "text", "text": rd.tenant_text(decision, req, note)}

    monkeypatch.setattr(rd, "send_to_tenant", fake_send)
    nid = await repository.create_manager_notification(
        notification_type="RENEWAL_INTENT_YES", lease_id="L-TEST-01", tenant_id="T-TEST-01",
        property_id="P-TEST-01", title="P4-6 test request",
        details={"reply_channel": "whatsapp", "reply_contact": "923710151072", "tenant_verbatim_response": "yes"})
    try:
        listed = [r for r in await rd.list_requests() if r["notification_id"] == nid]
        assert listed and listed[0]["tenant_name"] == "Test Tenant One" and listed[0]["channel"] == "whatsapp"

        r1 = await rd.decide(nid, "request_info", "Which month do you want the new lease to start?", "admin:test")
        assert r1["new_status"] == "INFO_REQUESTED"
        still_open = [r for r in await rd.list_requests() if r["notification_id"] == nid]
        assert still_open and still_open[0]["status"] == "INFO_REQUESTED"

        r2 = await rd.decide(nid, "approve", None, "admin:test")
        assert r2["new_status"] == "APPROVED" and r2["tenant_notification_status"] == "MOCKED"
        row = await rd.get_request(nid)
        assert row["status"] == "APPROVED" and row["decision"] == "approve" and row["decided_by"] == "admin:test"
        assert row["tenant_notice_status"] == "MOCKED" and len(row["decision_history"]) == 2
        assert nid not in [r["notification_id"] for r in await rd.list_requests()]

        with pytest.raises(rd.RenewalNotPending):
            await rd.decide(nid, "decline", None, "admin:test")
        assert sent == [("request_info", "L-TEST-01", "whatsapp"), ("approve", "L-TEST-01", "whatsapp")]
    finally:
        import psycopg
        async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as conn:
            await conn.execute("DELETE FROM manager_notifications WHERE notification_id = %s", (nid,))
            await conn.commit()
