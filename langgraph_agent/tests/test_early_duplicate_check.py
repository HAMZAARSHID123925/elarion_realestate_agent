"""An open duplicate is found as soon as the category is known, before permission/pets are asked."""
import json
import os
import sys

import pytest

from app.core_workflows.maintenance.mcp_client import mcp_client
from app.core_workflows.maintenance.nodes.duplicate_check_node import duplicate_check_node
from app.core_workflows.maintenance import graph as graph_mod

EXISTING = {"ticket_id": "TKT-0ld00001", "status": "OPEN", "assignment_status": "ASSIGNED",
            "urgency": "medium", "created_at": "2026-12-10", "vendor_name": "Pipe Co"}


@pytest.fixture
def mcp(monkeypatch):
    calls, answer = [], {"value": {"status": "found", "existing_ticket": EXISTING}}

    async def call_tool(name, args):
        calls.append((name, args))
        if name == "find_open_ticket":
            return json.dumps(answer["value"])
        return json.dumps({"error": "unexpected"})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    return calls, answer


@pytest.mark.asyncio
async def test_found_duplicate_stops_the_intake(mcp):
    calls, _ = mcp
    out = await duplicate_check_node({"db_unit_id": "U-1", "issue_category": "plumbing"})
    assert calls == [("find_open_ticket", {"unit_id": "U-1", "category": "plumbing", "is_emergency": False})]
    assert out["ticket_creation_status"] == "duplicate"
    assert out["existing_ticket"]["ticket_id"] == "TKT-0ld00001"
    assert graph_mod.duplicate_check_router({**out}) == "response_generator"


@pytest.mark.asyncio
async def test_no_duplicate_continues_to_validation(mcp):
    calls, answer = mcp
    answer["value"] = {"status": "none"}
    out = await duplicate_check_node({"db_unit_id": "U-1", "issue_category": "plumbing",
                                      "ticket_creation_status": "duplicate"})   # stale value
    assert out == {"duplicate_checked": "U-1:plumbing", "ticket_creation_status": None}
    assert graph_mod.duplicate_check_router(out) == "validation"


@pytest.mark.asyncio
@pytest.mark.parametrize("state", [{"db_unit_id": "U-1"}, {"issue_category": "plumbing"}, {}])
async def test_skipped_until_unit_and_category_are_known(mcp, state):
    calls, _ = mcp
    out = await duplicate_check_node(state)
    assert calls == [] and out == {"ticket_creation_status": None}


@pytest.mark.asyncio
async def test_checked_once_per_unit_and_category(mcp):
    calls, _ = mcp
    await duplicate_check_node({"db_unit_id": "U-1", "issue_category": "plumbing",
                                "duplicate_checked": "U-1:plumbing"})
    assert calls == []
    await duplicate_check_node({"db_unit_id": "U-1", "issue_category": "electrical",
                                "duplicate_checked": "U-1:plumbing"})
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_lookup_failure_is_not_fatal(monkeypatch):
    async def boom(name, args):
        raise RuntimeError("mcp down")
    monkeypatch.setattr(mcp_client, "call_tool", boom)
    out = await duplicate_check_node({"db_unit_id": "U-1", "issue_category": "plumbing"})
    assert out == {"ticket_creation_status": None}


@pytest.mark.asyncio
async def test_graph_never_asks_permission_when_a_duplicate_exists(monkeypatch, mcp):
    asked = []

    async def receptionist(state):
        return {}

    async def collect(state):
        return {"issue_category": "plumbing", "issue_description": "Sink leaking again"}

    async def priority(state):
        return {"urgency": "medium"}

    async def validation(state):
        asked.append("validation")
        return {"missing_slots": ["permission_to_enter"], "final_response": "permission?"}

    for name, fn in (("receptionist_node", receptionist), ("issue_collection_node", collect),
                     ("priority_detection_node", priority), ("validation_node", validation)):
        monkeypatch.setattr(graph_mod, name, fn)
    g = graph_mod.build_maintenance_graph()
    out = await g.ainvoke({"db_tenant_id": "T-1", "db_unit_id": "U-1", "channel": "whatsapp", "messages": []},
                          {"configurable": {"thread_id": "dup-test"}})
    assert asked == []
    assert "TKT-0ld00001" in out["final_response"]
    assert "haven't created a second ticket" in out["final_response"]


def _dev_db_ready():
    return bool(os.environ.get("DATABASE_URL")) and os.environ.get("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_find_open_ticket_on_dev_branch():
    import psycopg
    import mcp_server
    url = os.environ["DATABASE_URL"]
    category = "pytest-early-dup"
    ticket = None
    try:
        assert json.loads(await mcp_server.find_open_ticket("U-TEST-01", category)) == {"status": "none"}
        created = json.loads(await mcp_server.create_ticket(
            tenant_id="T-TEST-01", unit_id="U-TEST-01", category=category, description="pytest",
            urgency="low", permission_to_enter="yes", pets_present="no",
            idempotency_key=f"pytest-early-dup-{os.getpid()}", source_channel="api"))
        ticket = created["ticket"]["ticket_id"]
        found = json.loads(await mcp_server.find_open_ticket("U-TEST-01", category))
        assert found["status"] == "found" and found["existing_ticket"]["ticket_id"] == ticket
        # Phase 3 live finding: an open emergency in the same category (gas = plumbing)
        # must not swallow a routine report, and a routine ticket must not swallow an emergency.
        assert json.loads(await mcp_server.find_open_ticket("U-TEST-01", category, True)) == {"status": "none"}
        with psycopg.connect(url) as c:
            c.execute("UPDATE maintenance_tickets SET urgency='emergency' WHERE ticket_id=%s", (ticket,)); c.commit()
        assert json.loads(await mcp_server.find_open_ticket("U-TEST-01", category)) == {"status": "none"}
        again = json.loads(await mcp_server.find_open_ticket("U-TEST-01", category, True))
        assert again["existing_ticket"]["ticket_id"] == ticket
    finally:
        with psycopg.connect(url) as c:
            if ticket:
                c.execute("DELETE FROM audit_logs WHERE details LIKE %s", (f"%{ticket}%",))
                c.execute("DELETE FROM maintenance_tickets WHERE ticket_id = %s", (ticket,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
