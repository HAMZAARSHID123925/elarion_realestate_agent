"""
Step 8: "any update on my request?" from an identified tenant is answered from
their own tickets (get_ticket_status) instead of starting a new intake.
"""
import asyncio
import json
import os
import sys
import uuid

import pytest

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.constants import ticket_id_in, wants_ticket_status  # noqa: E402
from app.core_workflows.maintenance.replies import ticket_status_reply  # noqa: E402
from app.orchestrator.schemas import UnifiedRequest  # noqa: E402


@pytest.mark.parametrize("text", [
    "any update on my request?", "Any update?", "any news", "What's the status of my repair request?",
    "what's happening with my sink ticket", "when will the plumber come?", "has anyone been assigned?",
    "update on TKT-0daff363 please", "koi update hai?",
])
def test_status_inquiries(text):
    assert wants_ticket_status(text)


@pytest.mark.parametrize("text", [
    "Water is leaking under my kitchen sink", "any update on my lease renewal?", "any update about rent?",
    "I want to renew my lease", "", "the tap is broken, please send someone",
])
def test_not_status_inquiries(text):
    assert not wants_ticket_status(text)


def test_ticket_id_in():
    assert ticket_id_in("status of tkt-0DAFF363?") == "TKT-0daff363"
    assert ticket_id_in("any update?") is None


T_OPEN = {"ticket_id": "TKT-a", "status": "OPEN", "assignment_status": "ASSIGNED", "vendor_name": "Ali",
          "category": "plumbing", "created_at": "2026-12-09 10:00:00"}
T_OPEN2 = {"ticket_id": "TKT-b", "status": "OPEN", "assignment_status": "NEEDS_MANUAL_ASSIGNMENT",
           "category": "electrical", "created_at": "2026-12-08 10:00:00"}
T_DONE = {"ticket_id": "TKT-c", "status": "RESOLVED", "category": "hvac", "created_at": "2026-11-01"}


def test_replies():
    one = ticket_status_reply([T_OPEN, T_DONE])
    assert "#TKT-a has been assigned to Ali" in one and "plumbing, reported 2026-12-09" in one
    many = ticket_status_reply([T_OPEN, T_OPEN2, T_DONE])
    assert many.startswith("You have 2 open maintenance requests") and "#TKT-b" in many and "#TKT-c" not in many
    assert "don't have any open" in ticket_status_reply([])
    assert "don't have any open" in ticket_status_reply([T_DONE, {**T_DONE, "ticket_id": "TKT-d"}])
    assert "has been completed" in ticket_status_reply([T_DONE], asked_for="TKT-c")
    assert "couldn't find ticket #TKT-zz" in ticket_status_reply([], asked_for="TKT-zz")


def _orch_state(text, status="known"):
    return {"request": UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text=text, channel_metadata={}),
            "intent": "maintenance", "urgency": "medium",
            "user_profile": {"status": status, "user_id": "T-TEST-01", "name": "Test Tenant One"}}


@pytest.mark.asyncio
async def test_rules_engine_routes_known_tenant_to_status():
    from app.orchestrator.nodes import rules_engine_node
    out = await rules_engine_node(_orch_state("any update on my sink leak request?"))
    assert out["response"].action_taken == "routed_to_ticket_status"


@pytest.mark.asyncio
async def test_rules_engine_unknown_sender_must_identify_first():
    """P11-1: the rules engine always routes a status question to ticket_status; the department
    router then sends an unknown sender to the identity gate (no lookup before name + unit)."""
    from app.department_nodes import department_router
    from app.orchestrator.nodes import rules_engine_node
    state = _orch_state("any update on my request?", status="unknown")
    out = await rules_engine_node(state)
    assert out["response"].action_taken == "routed_to_ticket_status"
    cmd = department_router({**state, **out})
    assert cmd.goto == "identity_gate" and cmd.update["pending_identity"]["department"] == "ticket_status"


def test_department_router_and_entry_router():
    from app.department_nodes import department_router
    from app.orchestrator.schemas import UnifiedResponse
    from app.pipeline import entry_router
    resp = UnifiedResponse(intent="maintenance", urgency="medium", extracted_entities={},
                           action_taken="routed_to_ticket_status", response_message="x")
    cmd = department_router({"response": resp, "intent": "maintenance",
                             "user_profile": {"status": "known", "user_id": "T-TEST-01"}})
    assert cmd.goto == "ticket_status" and cmd.update["active_department"] is None
    st = _orch_state("any update on my request?")
    # P11-25: the status switch is decided before the graph (open_workflow_check);
    # the entry router resumes whatever that check left open.
    import asyncio
    import app.topic_switch as ts
    assert asyncio.run(ts.classify_against_workflow("maintenance", "Any pets?", "any update on my request?")).switch
    assert entry_router({**st, "active_department": "rent_renewal"}) == "rent_renewal"
    assert entry_router({**_orch_state("my kitchen is on fire"), "active_department": "maintenance"}) == "orchestrator"
    assert entry_router({**_orch_state("yes"), "active_department": "maintenance"}) == "maintenance"


@pytest.mark.asyncio
async def test_run_ticket_status_uses_only_this_tenant(monkeypatch):
    from app.core_workflows.maintenance.mcp_client import mcp_client
    from app.department_nodes import run_ticket_status
    seen = {}

    async def call_tool(name, args):
        seen.update(name=name, **args)
        return json.dumps({"status": "success", "tickets": [T_OPEN]})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    out = await run_ticket_status(_orch_state("any update on TKT-0daff363?"), {})
    assert seen == {"name": "get_ticket_status", "tenant_id": "T-TEST-01", "ticket_id": "TKT-0daff363"}
    assert "assigned to Ali" in out["final_response"] and out["handled_by"] == "ticket_status"


@pytest.mark.asyncio
async def test_run_ticket_status_failure_is_honest(monkeypatch):
    from app.core_workflows.maintenance.mcp_client import mcp_client
    from app.department_nodes import run_ticket_status

    async def boom(name, args):
        raise RuntimeError("down")
    monkeypatch.setattr(mcp_client, "call_tool", boom)
    out = await run_ticket_status(_orch_state("any update?"), {})
    assert "couldn't look up" in out["final_response"]


# ── Integration: get_ticket_status SQL on the dev branch ─────────────────────

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_get_ticket_status_on_dev_branch():
    import psycopg
    import mcp_server

    url = os.environ["DATABASE_URL"]
    tid = f"TKT-pyt{uuid.uuid4().hex[:6]}"
    with psycopg.connect(url) as c:
        c.execute("""INSERT INTO maintenance_tickets (ticket_id, tenant_id, property_id, unit_id, category,
                     description, urgency, status, source_channel, created_by, idempotency_key, vendor_id,
                     assignment_status) VALUES (%s,'T-TEST-02','P-TEST-02','U-TEST-02','pytest-status','pytest',
                     'low','OPEN','api','pytest',%s,'V-TEST-02P','ASSIGNED')""", (tid, tid))
        c.commit()
    try:
        mine = json.loads(await mcp_server.get_ticket_status("T-TEST-02", tid))
        assert [t["ticket_id"] for t in mine["tickets"]] == [tid]
        assert mine["tickets"][0]["vendor_name"].startswith("Test Plumbing Lahore")
        other = json.loads(await mcp_server.get_ticket_status("T-TEST-01", tid))   # not their ticket
        assert other["tickets"] == []
        listing = json.loads(await mcp_server.get_ticket_status("T-TEST-02"))
        assert tid in [t["ticket_id"] for t in listing["tickets"]] and len(listing["tickets"]) <= 5
        assert json.loads(await mcp_server.get_ticket_status(""))["status"] == "error"
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM maintenance_tickets WHERE ticket_id=%s", (tid,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
