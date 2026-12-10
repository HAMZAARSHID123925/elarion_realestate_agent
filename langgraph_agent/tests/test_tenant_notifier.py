"""
H9 regression: the tenant is messaged on approve, reject, vendor assigned and
ticket status change, on the channel they used (voice callers on WhatsApp).
"""
import asyncio
import os
import sys
import uuid

import pytest

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import outbound  # noqa: E402
from app.outbound import (  # noqa: E402
    NEEDS_MANUAL, STATUS_CHANGED, TICKET_ASSIGNED, VENDOR_REJECTED,
    notify_tenant, resolve_tenant_target, tenant_message,
)

CTX = {"ticket_id": "TKT-1", "tenant_id": "T-TEST-01", "tenant_name": "Test Tenant One",
       "tenant_contact": "+923710151072", "source_channel": "whatsapp", "vendor_name": "Ali Plumbing",
       "status": "OPEN", "assignment_status": "ASSIGNED"}


def test_messages():
    assert "Ali Plumbing has been assigned" in tenant_message(TICKET_ASSIGNED, CTX)
    assert "#TKT-1" in tenant_message(TICKET_ASSIGNED, CTX)
    assert "arranging a technician" in tenant_message(VENDOR_REJECTED, CTX)
    assert "arranging a technician" in tenant_message(NEEDS_MANUAL, CTX)
    assert "in progress" in tenant_message(STATUS_CHANGED, CTX, "IN_PROGRESS")
    assert "marked as completed" in tenant_message(STATUS_CHANGED, CTX, "resolved".upper())
    assert tenant_message(STATUS_CHANGED, CTX, "WAITING_PARTS").endswith("waiting parts.")
    assert tenant_message(TICKET_ASSIGNED, {**CTX, "tenant_name": None}).startswith("Hi, ")


@pytest.mark.parametrize("ctx,channel,contact,expected", [
    (CTX, "whatsapp", "923710151072", ("whatsapp", "+923710151072")),
    (CTX, "vapi", "+923119051194", ("whatsapp", "+923119051194")),
    (CTX, "email", "Tenant@Example.com", ("email", "tenant@example.com")),
    ({**CTX, "source_channel": "api"}, None, None, ("whatsapp", "+923710151072")),
    ({**CTX, "tenant_contact": None}, None, None, (None, None)),
])
def test_resolve_target(ctx, channel, contact, expected):
    assert resolve_tenant_target(ctx, channel, contact) == expected


@pytest.fixture
def capture(monkeypatch):
    sent, records = [], []

    async def send(channel, to, text, subject="x"):
        sent.append((channel, to, text))
        return {"status": "SENT", "channel": channel}

    async def record(action, ticket_id, actor, result, transcript=None):
        records.append((action, ticket_id, result.get("status"), transcript))
    monkeypatch.setattr(outbound, "send_message", send)
    monkeypatch.setattr(outbound, "_record", record)
    return sent, records


@pytest.mark.asyncio
async def test_notify_tenant_sends_and_records(capture):
    sent, records = capture
    out = await notify_tenant(TICKET_ASSIGNED, "TKT-1", channel="vapi", contact="+923119051194", ctx=CTX)
    assert out["status"] == "SENT" and out["channel"] == "whatsapp"
    assert sent == [("whatsapp", "+923119051194", out["text"])]
    assert records == [("TENANT_NOTIFIED", "TKT-1", "SENT", ("vapi", "+923119051194"))]


@pytest.mark.asyncio
async def test_notify_tenant_without_contact_is_skipped_but_recorded(capture):
    sent, records = capture
    out = await notify_tenant(STATUS_CHANGED, "TKT-1", new_status="IN_PROGRESS",
                              ctx={**CTX, "tenant_contact": None})
    assert out["status"] == "SKIPPED" and not sent
    assert records[0][2] == "SKIPPED"


@pytest.mark.asyncio
async def test_notify_tenant_never_raises(monkeypatch):
    async def boom(_tid):
        raise RuntimeError("db down")
    monkeypatch.setattr(outbound, "load_ticket_context", boom)
    out = await notify_tenant(TICKET_ASSIGNED, "TKT-1")
    assert out["status"] == "FAILED"


# ── The approvals decision and the ticket PATCH call the notifier ────────────

@pytest.mark.asyncio
@pytest.mark.parametrize("decision,assignment,event", [
    ("approve", "ASSIGNED", TICKET_ASSIGNED),
    ("approve", "NEEDS_MANUAL_ASSIGNMENT", NEEDS_MANUAL),
    ("reject", "NEEDS_MANUAL_ASSIGNMENT", VENDOR_REJECTED),
])
async def test_approval_decision_notifies_tenant(monkeypatch, decision, assignment, event):
    from app.api.routers import approvals as ar
    calls = []

    async def ctx(_tid):
        return {**CTX, "assignment_status": assignment}

    async def notify(ev, tid, **kw):
        calls.append((ev, tid, kw["channel"], kw["contact"]))
        return {"status": "SENT"}
    async def vendor(tid, **kw):
        calls.append(("vendor", tid))
        return {"status": "SENT"}
    monkeypatch.setattr(ar, "load_ticket_context", ctx)
    monkeypatch.setattr(ar, "notify_tenant", notify)
    monkeypatch.setattr(ar, "notify_vendor", vendor)
    out = await ar._notify_tenant_of_decision(decision, {"ticket_id": "TKT-1", "channel": "whatsapp",
                                                         "requester": "923710151072"}, "admin:k")
    expected = [(event, "TKT-1", "whatsapp", "923710151072")]
    if event == TICKET_ASSIGNED:          # step 7: the vendor gets the job details first
        expected.insert(0, ("vendor", "TKT-1"))
    assert calls == expected
    assert ar.delivered(out)


@pytest.mark.asyncio
@pytest.mark.parametrize("before,after,expected", [
    ({"status": "OPEN", "vendor_id": None}, {"status": "OPEN", "vendor_id": "V-1"}, ["vendor", TICKET_ASSIGNED]),
    ({"status": "OPEN"}, {"status": "IN_PROGRESS"}, [(STATUS_CHANGED, "IN_PROGRESS")]),
    ({"status": "OPEN"}, {"status": "OPEN"}, []),
])
async def test_ticket_patch_notifies_tenant(monkeypatch, before, after, expected):
    from app.api.routers import maintenance as mr
    calls = []

    async def notify(ev, tid, **kw):
        calls.append(ev if ev != STATUS_CHANGED else (ev, kw["new_status"]))
        return {"status": "SENT"}
    async def vendor(tid, **kw):
        calls.append("vendor")
        return {"status": "SENT"}
    monkeypatch.setattr(outbound, "notify_tenant", notify)
    monkeypatch.setattr(outbound, "notify_vendor", vendor)
    await mr._notify_tenant_of_update("TKT-1", before, after, actor="admin:k")
    assert calls == expected


# ── Integration on the dev branch (the send itself is blocked by the guard) ───

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_notify_tenant_on_dev_branch():
    import psycopg

    url = os.environ["DATABASE_URL"]
    tid = f"TKT-PYT-{uuid.uuid4().hex[:8]}"
    with psycopg.connect(url) as c:
        c.execute("""INSERT INTO maintenance_tickets (ticket_id, tenant_id, property_id, unit_id, category,
                     description, urgency, status, source_channel, created_by, idempotency_key, vendor_id,
                     assignment_status) VALUES (%s,'T-TEST-01','P-TEST-01','U-TEST-01','plumbing','pytest H9',
                     'medium','OPEN','whatsapp','pytest',%s,'V-TEST-01P','ASSIGNED')""", (tid, tid))
        c.commit()
    try:
        ctx = await outbound.load_ticket_context(tid)
        assert ctx["tenant_name"] == "Test Tenant One" and ctx["vendor_name"].startswith("Test Plumbing One")
        out = await notify_tenant(TICKET_ASSIGNED, tid, actor="pytest")
        assert out["channel"] == "whatsapp"
        assert out["status"] in ("FAILED", "MOCKED")      # never a real send in tests
        if out["status"] == "FAILED":
            assert "blocked in tests" in out["error"]
        with psycopg.connect(url) as c:
            n = c.execute("SELECT count(*) FROM audit_logs WHERE action='TENANT_NOTIFIED' AND details LIKE %s",
                          (f"%{tid}%",)).fetchone()[0]
        assert n == 1
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM audit_logs WHERE action='TENANT_NOTIFIED' AND details LIKE %s", (f"%{tid}%",))
            c.execute("DELETE FROM maintenance_tickets WHERE ticket_id=%s", (tid,))
            c.commit()
