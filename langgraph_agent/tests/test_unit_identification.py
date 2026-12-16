"""P7-6: an unknown caller is never matched to a tenant by a stray letter.

Live voice call: "Uh, there is a water leak" gave unit 'h' ("U" + "h"); the lookup's
substring match turned 'h' into "House 12" and treated the caller as its tenant."""
import json
import os

import pytest
from langchain_core.messages import HumanMessage

from app.core_workflows.maintenance.mcp_client import mcp_client
from app.core_workflows.maintenance.nodes.receptionist_node import receptionist_node


@pytest.fixture
def calls(monkeypatch):
    seen = []

    async def call_tool(name, args):
        seen.append((name, args))
        if name == "lookup_tenant_by_unit":
            return json.dumps({"tenant_id": "T-1", "name": "Known", "unit_id": "U-" + args["unit_id"],
                               "property_id": "P-1"})
        return json.dumps({"error": "Tenant not found"})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    return seen


def _state(text):
    return {"user_id": "call-123", "messages": [HumanMessage(content=text)]}


@pytest.mark.asyncio
@pytest.mark.parametrize("text", [
    "Hi. Uh, there is a water leaking in my kitchen sink.",
    "My house is flooding",
    "The flat roof is leaking",
    "U know, the tap drips",
])
async def test_words_without_a_digit_are_not_units(calls, text):
    out = await receptionist_node(_state(text))
    assert not [c for c in calls if c[0] == "lookup_tenant_by_unit"]
    assert not out.get("db_tenant_id")


@pytest.mark.asyncio
@pytest.mark.parametrize("text", [
    "My AC is broken in Unit 204",
    "Leak in apt 4B please",
    "U-12 has no water",
    "Problem at #305",
])
async def test_a_unit_in_the_message_no_longer_identifies_anyone(calls, text):
    """P11-1 (4.18): a unit alone never identifies a sender; the identity gate needs
    name AND unit (tests/test_identity_gate.py)."""
    out = await receptionist_node(_state(text))
    assert not [c for c in calls if c[0] != "lookup_tenant"]
    assert not out.get("db_tenant_id")


@pytest.mark.asyncio
async def test_lookup_without_a_digit_returns_not_found_without_db():
    import mcp_server
    for value in ("h", "House", "unit", "U-"):
        assert "error" in json.loads(await mcp_server.lookup_tenant_by_unit(value))


@pytest.mark.asyncio
@pytest.mark.skipif(not os.getenv("DATABASE_URL"), reason="needs the dev database")
async def test_lookup_matches_exactly_on_dev_db():
    """Dev branch has U-12 'House 12' and U-4B 'Apt 4B'."""
    import mcp_server
    found = lambda r: json.loads(r).get("unit_id")  # noqa: E731
    assert found(await mcp_server.lookup_tenant_by_unit("12")) == "U-12"
    assert found(await mcp_server.lookup_tenant_by_unit("House 12")) == "U-12"
    assert found(await mcp_server.lookup_tenant_by_unit("U-12")) == "U-12"
    assert found(await mcp_server.lookup_tenant_by_unit("4b")) == "U-4B"
    assert found(await mcp_server.lookup_tenant_by_unit("Apt 4B")) == "U-4B"
    for partial in ("1", "2", "4", "112"):
        assert "error" in json.loads(await mcp_server.lookup_tenant_by_unit(partial)), partial
