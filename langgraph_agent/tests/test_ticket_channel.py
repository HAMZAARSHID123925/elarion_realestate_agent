"""M1 regression: tickets record the channel the tenant used, not "voice"."""
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core_workflows.maintenance.mcp_client import mcp_client  # noqa: E402
from app.core_workflows.maintenance.nodes.ticket_creation_node import (  # noqa: E402
    source_channel_for, ticket_creation_node,
)

PAYLOAD = {"tenant_id": "T-TEST-01", "unit_id": "U-TEST-01", "category": "plumbing",
           "description": "leak", "urgency": "medium", "permission_to_enter": "yes", "pets_present": "no"}


@pytest.mark.parametrize("channel,stored", [("whatsapp", "whatsapp"), ("WhatsApp", "whatsapp"),
                                            ("vapi", "vapi"), ("email", "email"), ("api", "api"),
                                            (None, "api"), ("carrier-pigeon", "api")])
def test_source_channel_for(channel, stored):
    assert source_channel_for(channel) == stored


@pytest.mark.asyncio
@pytest.mark.parametrize("channel", ["whatsapp", "vapi", "email"])
async def test_ticket_creation_passes_real_channel(monkeypatch, channel):
    seen = {}

    async def call_tool(name, args):
        seen.update(args)
        return json.dumps({"status": "success", "ticket": {"ticket_id": "TKT-1"}})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    await ticket_creation_node({"ticket_payload": PAYLOAD, "channel": channel})
    assert seen["source_channel"] == channel


def test_create_ticket_default_is_not_voice():
    import inspect
    import mcp_server
    assert inspect.signature(mcp_server.create_ticket).parameters["source_channel"].default == "api"
