"""Reject sets NEEDS_MANUAL_ASSIGNMENT on the ticket; a paused approval shows as PENDING_APPROVAL."""
import json
import os
import sys

import pytest

from app.core_workflows.maintenance.mcp_client import mcp_client
from app.core_workflows.maintenance.replies import describe_ticket, ticket_status_reply

van = sys.modules.get("app.core_workflows.maintenance.nodes.vendor_assignment_node")
if van is None:
    import importlib
    van = importlib.import_module("app.core_workflows.maintenance.nodes.vendor_assignment_node")


@pytest.fixture
def mcp(monkeypatch):
    calls, replies = [], {}

    async def call_tool(name, args):
        calls.append((name, args))
        return json.dumps(replies.get(name, {"status": "success"}))
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    return calls, replies


@pytest.mark.asyncio
async def test_reject_flags_the_ticket(mcp):
    calls, _ = mcp
    out = await van.vendor_assignment_node({"human_approval_status": "rejected", "created_ticket_id": "TKT-1",
                                            "vendor_candidate": {"vendor_id": "V-1"}})
    assert out == {"assignment_status": "NEEDS_MANUAL_ASSIGNMENT"}
    (name, args), = calls
    assert name == "mark_needs_manual_assignment"
    assert args["ticket_id"] == "TKT-1" and "rejected" in args["reason"] and "V-1" in args["reason"]


@pytest.mark.asyncio
async def test_failed_commit_flags_the_ticket(mcp):
    calls, replies = mcp
    replies["commit_assignment"] = {"status": "error", "message": "db down"}
    out = await van.vendor_assignment_node({"human_approval_status": "approved", "created_ticket_id": "TKT-1",
                                            "vendor_candidate": {"vendor_id": "V-1"}})
    assert out["assignment_status"] == "NEEDS_MANUAL_ASSIGNMENT"
    assert [c[0] for c in calls] == ["commit_assignment", "mark_needs_manual_assignment"]


@pytest.mark.asyncio
async def test_approve_does_not_flag(mcp):
    calls, _ = mcp
    out = await van.vendor_assignment_node({"human_approval_status": "approved", "created_ticket_id": "TKT-1",
                                            "vendor_candidate": {"vendor_id": "V-1"}})
    assert out == {"assignment_status": "ASSIGNED"}
    assert [c[0] for c in calls] == ["commit_assignment"]


@pytest.mark.asyncio
async def test_flag_failure_never_raises(monkeypatch):
    async def boom(name, args):
        raise RuntimeError("mcp down")
    monkeypatch.setattr(mcp_client, "call_tool", boom)
    out = await van.vendor_assignment_node({"human_approval_status": "rejected", "created_ticket_id": "TKT-1"})
    assert out == {"assignment_status": "NEEDS_MANUAL_ASSIGNMENT"}


def test_status_wording():
    pending = {"ticket_id": "TKT-1", "status": "OPEN", "assignment_status": "PENDING_APPROVAL"}
    manual = {"ticket_id": "TKT-2", "status": "OPEN", "assignment_status": "NEEDS_MANUAL_ASSIGNMENT"}
    assert "awaiting approval" in describe_ticket(pending)
    assert "manual assignment" in describe_ticket(manual)
    assert "awaiting approval" in ticket_status_reply([pending], None, "Sam")


def _dev_db_ready():
    return bool(os.environ.get("DATABASE_URL")) and os.environ.get("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_flags_on_dev_branch():
    import psycopg
    import mcp_server
    url = os.environ["DATABASE_URL"]
    ticket = None

    def status():
        with psycopg.connect(url) as c:
            return c.execute("SELECT assignment_status FROM maintenance_tickets WHERE ticket_id = %s",
                             (ticket,)).fetchone()[0]
    try:
        created = json.loads(await mcp_server.create_ticket(
            tenant_id="T-TEST-01", unit_id="U-TEST-01", category="plumbing-pytest-flags",
            description="pytest", urgency="low", permission_to_enter="yes", pets_present="no",
            idempotency_key=f"pytest-flags-{os.getpid()}", source_channel="api"))
        ticket = created["ticket"]["ticket_id"]
        matched = json.loads(await mcp_server.assign_vendor(ticket_id=ticket, category="plumbing",
                                                           property_id="P-TEST-01", urgency="low"))
        assert matched["status"] == "matched"
        assert status() == "PENDING_APPROVAL"
        res = json.loads(await mcp_server.mark_needs_manual_assignment(ticket, "pytest reject"))
        assert res["status"] == "success" and status() == "NEEDS_MANUAL_ASSIGNMENT"
        with psycopg.connect(url) as c:
            c.execute("UPDATE maintenance_tickets SET assignment_status='ASSIGNED' WHERE ticket_id=%s", (ticket,))
            c.commit()
        res = json.loads(await mcp_server.mark_needs_manual_assignment(ticket, "pytest"))
        assert res["status"] == "unchanged" and status() == "ASSIGNED"   # never downgrades
    finally:
        with psycopg.connect(url) as c:
            if ticket:
                c.execute("DELETE FROM assignment_attempts WHERE ticket_id = %s", (ticket,))
                c.execute("DELETE FROM audit_logs WHERE details LIKE %s", (f"%{ticket}%",))
                c.execute("DELETE FROM maintenance_tickets WHERE ticket_id = %s", (ticket,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
