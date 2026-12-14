"""P6-13: the WhatsApp server starts only the maintenance MCP client; the
property-search MCP server (unused since P6-6) is not spawned."""
import asyncio
import sys

import input_channels.whatsapp_server  # noqa: F401
from app.core_workflows.faq import mcp_client as faq_mcp_module

ws = sys.modules["input_channels.whatsapp_server"]


def test_lifespan_does_not_start_property_search(monkeypatch):
    calls = []

    async def record(name):
        calls.append(name)

    monkeypatch.setattr(ws.maintenance_mcp, "connect", lambda: record("maintenance.connect"))
    monkeypatch.setattr(ws.maintenance_mcp, "disconnect", lambda: record("maintenance.disconnect"))
    monkeypatch.setattr(faq_mcp_module.property_mcp_client, "connect", lambda: record("property.connect"))
    monkeypatch.setattr(faq_mcp_module.property_mcp_client, "disconnect", lambda: record("property.disconnect"))
    monkeypatch.setattr(ws, "_validate_whatsapp_token_sync", lambda: None)
    monkeypatch.setattr(ws.rent_scheduler, "start", lambda: False)

    async def nothing():
        return None
    monkeypatch.setattr(ws.rent_scheduler, "stop", nothing)
    monkeypatch.setattr(ws, "close_checkpointer", nothing)

    async def run():
        async with ws.lifespan(ws.app):
            pass
    asyncio.run(run())
    assert calls == ["maintenance.connect", "maintenance.disconnect"]


def test_module_has_no_property_search_client():
    assert not hasattr(ws, "faq_mcp")
