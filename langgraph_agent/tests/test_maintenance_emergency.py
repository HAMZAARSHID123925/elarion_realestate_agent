"""
Emergency path regression: an emergency creates an emergency maintenance
ticket linked to the tenant (plus the escalation + alert raised by the
pipeline), and the reply fits the channel (M3: no "stay on the line").
"""
import asyncio
import json
import os
import sys

import pytest
from langchain_core.messages import HumanMessage

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core_workflows.maintenance.graph import priority_router  # noqa: E402
from app.core_workflows.maintenance.mcp_client import mcp_client  # noqa: E402
from app.core_workflows.maintenance.nodes.escalation_node import escalation_node  # noqa: E402
from app.core_workflows.maintenance.replies import emergency_reply  # noqa: E402

GAS = "I smell gas in the hallway"


def _state(**kw):
    base = {"messages": [HumanMessage(content=GAS)], "channel": "whatsapp", "urgency": "emergency",
            "db_tenant_id": "T-TEST-01", "db_unit_id": "U-TEST-01", "tenant_identity": "Test Tenant One",
            "property_unit": "U-TEST-01"}
    base.update(kw)
    return base


@pytest.fixture
def fake_mcp(monkeypatch):
    calls = []

    async def call_tool(name, args):
        calls.append((name, args))
        if name == "create_ticket":
            return json.dumps({"status": "success", "ticket": {"ticket_id": "TKT-EMG1", "property_id": "P-TEST-01"}})
        return json.dumps({"error": "not found"})

    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    return calls


@pytest.mark.parametrize("channel", ["whatsapp", "email", "api", None])
def test_text_channel_reply_has_no_stay_on_the_line(channel):
    text = emergency_reply(channel, "TKT-1")
    assert "stay on the line" not in text.lower()
    assert "#TKT-1" in text and "contact you" in text


def test_voice_reply_promises_call_back_not_transfer():
    text = emergency_reply("vapi", "TKT-1")
    assert "stay on the line" not in text.lower()
    assert "call you back" in text and "#TKT-1" in text


def test_reply_without_ticket_claims_no_ticket():
    text = emergency_reply("whatsapp", None)
    assert "ticket" not in text.lower()


def test_emergency_routes_to_escalation():
    assert priority_router({"urgency": "emergency"}) == "escalation"
    assert priority_router({"urgency": "medium"}) == "validation"


@pytest.mark.asyncio
async def test_emergency_creates_ticket_for_known_tenant(fake_mcp):
    out = await escalation_node(_state())
    (name, args), = [c for c in fake_mcp if c[0] == "create_ticket"]
    assert args["tenant_id"] == "T-TEST-01" and args["unit_id"] == "U-TEST-01"
    assert args["urgency"] == "emergency"
    assert args["description"] == GAS
    assert args["permission_to_enter"] == "unconfirmed"
    assert out["created_ticket_id"] == "TKT-EMG1"
    assert out["escalation_record"]["ticket_id"] == "TKT-EMG1"
    assert "#TKT-EMG1" in out["final_response"]
    assert "stay on the line" not in out["final_response"].lower()


@pytest.mark.asyncio
async def test_unknown_sender_escalates_without_ticket(fake_mcp):
    out = await escalation_node(_state(db_tenant_id=None, db_unit_id=None, tenant_identity=None,
                                       property_unit=None))
    assert not [c for c in fake_mcp if c[0] == "create_ticket"]
    assert out["escalation_record"]["ticket_id"] is None
    assert out["escalation_record"]["issue"] == GAS
    assert "ticket" not in out["final_response"].lower()


@pytest.mark.asyncio
async def test_ticket_failure_still_escalates(monkeypatch):
    async def boom(name, args):
        raise RuntimeError("MCP down")
    monkeypatch.setattr(mcp_client, "call_tool", boom)
    out = await escalation_node(_state(channel="vapi"))
    assert out["escalation_record"]["reason"] == "EMERGENCY priority detected"
    assert out["created_ticket_id"] is None
    assert "call you back" in out["final_response"]


@pytest.mark.asyncio
async def test_run_maintenance_passes_channel_and_ticket_into_escalation(monkeypatch):
    import app.department_nodes as dn
    from app.orchestrator.schemas import UnifiedRequest

    seen = {}

    class G:
        async def ainvoke(self, sub_input, *_a, **_k):
            seen.update(sub_input)
            return {"escalation_record": {"issue": GAS, "ticket_id": "TKT-EMG1",
                                          "reason": "EMERGENCY priority detected"},
                    "created_ticket_id": "TKT-EMG1", "final_response": "x"}

    async def get_graph():
        return G()
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_graph)
    req = UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text=GAS, channel_metadata={})
    out = await dn.run_maintenance({"request": req}, {})
    assert seen["channel"] == "whatsapp"
    assert "TKT-EMG1" in out["escalation"]["summary"]
    assert out["escalation"]["details"]["ticket_id"] == "TKT-EMG1"
    assert out["active_department"] is None


# ── Integration: real create_ticket SQL on the dev branch ────────────────────

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_emergency_ticket_row_on_dev_branch(monkeypatch):
    import psycopg
    import mcp_server

    async def call_tool(name, args):   # in-process MCP: same SQL, no subprocess
        return await getattr(mcp_server, name)(**args)
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    url = os.environ["DATABASE_URL"]
    category = "pytest-emergency"
    # own category, so the test never collides with a real open ticket on the dev unit
    en = sys.modules["app.core_workflows.maintenance.nodes.escalation_node"]
    monkeypatch.setattr(en, "emergency_category", lambda text: category)
    ticket = None
    try:
        out = await escalation_node(_state(issue_category=category))
        ticket = out["created_ticket_id"]
        assert ticket and ticket.startswith("TKT-")
        with psycopg.connect(url) as c:
            row = c.execute("SELECT tenant_id, unit_id, property_id, urgency, status FROM maintenance_tickets "
                            "WHERE ticket_id = %s", (ticket,)).fetchone()
        assert row == ("T-TEST-01", "U-TEST-01", "P-TEST-01", "emergency", "OPEN")
    finally:
        with psycopg.connect(url) as c:
            if ticket:
                c.execute("DELETE FROM assignment_attempts WHERE ticket_id = %s", (ticket,))
                c.execute("DELETE FROM maintenance_tickets WHERE ticket_id = %s", (ticket,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
