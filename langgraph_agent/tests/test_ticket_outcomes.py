"""
H4 regression: a duplicate ticket is its own outcome. The tenant is told the
existing ticket's number and status, nothing downstream treats it as created,
and no reply claims an action that didn't happen.
"""
import asyncio
import json
import os
import sys
import uuid

import pytest
from langchain_core.messages import HumanMessage

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core_workflows.maintenance.graph import ticket_creation_router  # noqa: E402
from app.core_workflows.maintenance.mcp_client import mcp_client  # noqa: E402
from app.core_workflows.maintenance.nodes.escalation_node import escalation_node  # noqa: E402
from app.core_workflows.maintenance.nodes.response_generator_node import response_generator_node  # noqa: E402
from app.core_workflows.maintenance.nodes.ticket_creation_node import ticket_creation_node  # noqa: E402
from app.core_workflows.maintenance.replies import describe_ticket  # noqa: E402

EXISTING = {"ticket_id": "TKT-OLD1", "status": "OPEN", "assignment_status": "NEEDS_MANUAL_ASSIGNMENT",
            "urgency": "medium", "vendor_name": None}
PAYLOAD = {"tenant_id": "T-TEST-01", "unit_id": "U-TEST-01", "category": "plumbing",
           "description": "sink leak", "urgency": "medium", "permission_to_enter": "yes", "pets_present": "no"}


@pytest.fixture
def dup_mcp(monkeypatch):
    async def call_tool(name, args):
        assert name == "create_ticket"
        return json.dumps({"status": "duplicate", "existing_ticket_id": "TKT-OLD1", "existing_ticket": EXISTING})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)


@pytest.mark.asyncio
async def test_duplicate_is_its_own_outcome(dup_mcp):
    out = await ticket_creation_node({"ticket_payload": PAYLOAD})
    assert out["ticket_creation_status"] == "duplicate"
    assert out["existing_ticket"]["ticket_id"] == "TKT-OLD1"
    assert "created_ticket_id" not in out
    assert ticket_creation_router(out) == "response_generator"


@pytest.mark.asyncio
async def test_duplicate_reply_names_existing_ticket_and_status():
    out = await response_generator_node({"ticket_creation_status": "duplicate", "existing_ticket": EXISTING})
    text = out["final_response"]
    assert "#TKT-OLD1" in text and "needs manual assignment" in text
    assert "haven't created" in text
    assert "has been created" not in text and "has been logged" not in text


@pytest.mark.parametrize("ticket,phrase", [
    ({"ticket_id": "A", "status": "OPEN", "assignment_status": "ASSIGNED", "vendor_name": "Ali Plumbing"},
     "assigned to Ali Plumbing"),
    ({"ticket_id": "A", "status": "IN_PROGRESS", "vendor_name": "Ali"}, "in progress with Ali"),
    ({"ticket_id": "A", "status": "RESOLVED"}, "has been completed"),
    ({"ticket_id": "A", "status": "OPEN", "assignment_status": "UNASSIGNED"}, "waiting for a technician"),
    ({"ticket_id": "A", "status": "OPEN", "urgency": "emergency"}, "emergency ticket #A"),
])
def test_describe_ticket(ticket, phrase):
    assert phrase in describe_ticket(ticket)


@pytest.mark.asyncio
async def test_created_replies_state_only_what_happened():
    manual = (await response_generator_node({"created_ticket_id": "TKT-9",
                                             "assignment_status": "NEEDS_MANUAL_ASSIGNMENT"}))["final_response"]
    assert "#TKT-9" in manual and "personally" not in manual and "maintenance board" in manual
    assigned = (await response_generator_node({"created_ticket_id": "TKT-9", "assignment_status": "ASSIGNED",
                                               "vendor_candidate": {"name": "Ali"}}))["final_response"]
    assert "assigned to Ali" in assigned and "#TKT-9" in assigned
    plain = (await response_generator_node({"created_ticket_id": "TKT-9"}))["final_response"]
    assert "notified" not in plain


@pytest.mark.asyncio
async def test_emergency_duplicate_references_existing_ticket(dup_mcp):
    out = await escalation_node({"messages": [HumanMessage(content="gas smell")], "channel": "whatsapp",
                                 "db_tenant_id": "T-TEST-01", "db_unit_id": "U-TEST-01"})
    assert out["created_ticket_id"] is None
    assert out["escalation_record"]["ticket_id"] == "TKT-OLD1"
    assert out["escalation_record"]["existing_ticket"] is True
    assert "matches your open ticket #TKT-OLD1" in out["final_response"]
    assert "logged it as an emergency ticket" not in out["final_response"]


@pytest.mark.asyncio
async def test_run_maintenance_finishes_on_duplicate(monkeypatch):
    import app.department_nodes as dn
    from app.orchestrator.schemas import UnifiedRequest

    class G:
        async def ainvoke(self, *_a, **_k):
            return {"ticket_creation_status": "duplicate", "existing_ticket": EXISTING,
                    "final_response": "You already have a request open"}

    async def get_graph():
        return G()
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_graph)
    req = UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text="yes", channel_metadata={})
    out = await dn.run_maintenance({"request": req}, {})
    assert out["active_department"] is None and out["escalation"] is None
    assert out["final_response"].startswith("You already have")


# ── Integration: create_ticket duplicate detection on the dev branch ─────────

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_create_ticket_duplicate_on_dev_branch():
    import psycopg
    import mcp_server

    url = os.environ["DATABASE_URL"]
    cat = f"pytest-{uuid.uuid4().hex[:6]}"
    args = dict(tenant_id="T-TEST-02", unit_id="U-TEST-02", category=cat, description="pytest H4",
                urgency="medium", permission_to_enter="yes", pets_present="no", source_channel="api")
    ids = []
    try:
        first = json.loads(await mcp_server.create_ticket(idempotency_key=f"k-{uuid.uuid4()}", **args))
        assert first["status"] == "success"
        ids.append(first["ticket"]["ticket_id"])
        with psycopg.connect(url) as c:   # an assigned (not OPEN) ticket still counts
            c.execute("UPDATE maintenance_tickets SET status='ASSIGNED', assignment_status='ASSIGNED' "
                      "WHERE ticket_id=%s", (ids[0],))
            c.commit()
        dup = json.loads(await mcp_server.create_ticket(idempotency_key=f"k-{uuid.uuid4()}", **args))
        assert dup["status"] == "duplicate"
        assert dup["existing_ticket"]["ticket_id"] == ids[0]
        assert dup["existing_ticket"]["status"] == "ASSIGNED"
        with psycopg.connect(url) as c:   # finished tickets don't block a new one
            c.execute("UPDATE maintenance_tickets SET status='RESOLVED' WHERE ticket_id=%s", (ids[0],))
            c.commit()
        again = json.loads(await mcp_server.create_ticket(idempotency_key=f"k-{uuid.uuid4()}", **args))
        assert again["status"] == "success"
        ids.append(again["ticket"]["ticket_id"])
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM maintenance_tickets WHERE ticket_id = ANY(%s)", (ids,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
