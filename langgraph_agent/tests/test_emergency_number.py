"""Emergency number comes from the property's country, never a hard-coded 1122."""
import json
import os

import pytest
from langchain_core.messages import HumanMessage

from app.core_workflows.maintenance.mcp_client import mcp_client
from app.core_workflows.maintenance.nodes.escalation_node import escalation_node
from app.core_workflows.maintenance.replies import emergency_reply
from app.utils.emergency_numbers import emergency_number_for, emergency_safety_line, normalize_country


@pytest.mark.parametrize("country,number", [
    ("US", "911"), ("us", "911"), ("USA", "911"), ("United States", "911"),
    ("GB", "999"), ("UK", "999"), ("United Kingdom", "999"),
    ("PK", "1122"), ("Pakistan", "1122"),
    ("DE", "112"), ("AU", "000"),
])
def test_known_countries(country, number):
    assert emergency_number_for(country) == number
    assert number in emergency_safety_line(country)


@pytest.mark.parametrize("country", [None, "", "  ", "ZZ", "Atlantis", "XYZ"])
def test_unknown_country_has_a_safe_default(country):
    line = emergency_safety_line(country)
    assert emergency_number_for(country) is None
    assert "local emergency services" in line
    assert not any(ch.isdigit() for ch in line)


def test_normalize_country():
    assert normalize_country(" gb ") == "GB"
    assert normalize_country("England") == "GB"
    assert normalize_country(None) is None


@pytest.mark.parametrize("channel", ["whatsapp", "vapi", "email", "api"])
def test_reply_uses_the_country_number(channel):
    us = emergency_reply(channel, "TKT-1", country="US")
    uk = emergency_reply(channel, "TKT-1", country="GB")
    unknown = emergency_reply(channel, "TKT-1")
    assert "911" in us and "1122" not in us
    assert "999" in uk and "1122" not in uk
    assert "local emergency services" in unknown and "1122" not in unknown


def _state(unit="U-1"):
    return {"messages": [HumanMessage(content="I smell gas in the hallway")], "channel": "whatsapp",
            "urgency": "emergency", "db_tenant_id": "T-1", "db_unit_id": unit,
            "tenant_identity": "T", "property_unit": unit}


@pytest.mark.asyncio
@pytest.mark.parametrize("country,expected", [("US", "911"), ("PK", "1122"), (None, "local emergency services")])
async def test_escalation_node_looks_up_the_property_country(monkeypatch, country, expected):
    async def call_tool(name, args):
        if name == "create_ticket":
            return json.dumps({"status": "success", "ticket": {"ticket_id": "TKT-EMG1"}})
        if name == "lookup_property":
            assert args == {"unit_id": "U-1"}
            return json.dumps({"unit_id": "U-1", "property_id": "P-1", "country": country})
        return json.dumps({"error": "not found"})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    out = await escalation_node(_state())
    assert expected in out["final_response"]


@pytest.mark.asyncio
async def test_country_lookup_failure_falls_back(monkeypatch):
    async def call_tool(name, args):
        if name == "lookup_property":
            raise RuntimeError("mcp down")
        return json.dumps({"status": "success", "ticket": {"ticket_id": "TKT-EMG1"}})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    out = await escalation_node(_state())
    assert "local emergency services" in out["final_response"]
    assert "TKT-EMG1" in out["final_response"]


def _dev_db_ready():
    return bool(os.environ.get("DATABASE_URL")) and os.environ.get("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_lookup_property_returns_country_on_dev_branch():
    import mcp_server
    try:
        data = json.loads(await mcp_server.lookup_property("U-TEST-01"))
        assert data["property_id"] == "P-TEST-01"
        assert data["country"] == "PK"
    finally:
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
