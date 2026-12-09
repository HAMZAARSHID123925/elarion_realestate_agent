"""H1 regression: the property-search MCP server starts over stdio with the
pinned mcp SDK and answers tool calls (leasing questions need it)."""
import asyncio
import json
import sys

import pytest

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


def test_server_module_imports():
    import importlib
    mod = importlib.import_module("mcp_servers.property_search.server")
    assert mod.mcp is not None


@pytest.mark.asyncio
async def test_server_starts_and_answers_over_stdio():
    from app.core_workflows.faq.mcp_client import PropertySearchMCPClient

    client = PropertySearchMCPClient()
    await asyncio.wait_for(client.connect(), timeout=60)
    try:
        tools = await client.session.list_tools()
        names = {t.name for t in tools.tools}
        assert {"search_properties", "get_property_details", "get_available_cities"} <= names
        raw = await client.call_tool("get_available_cities", {})
        assert raw  # a JSON/text answer, not an exception
        try:
            json.loads(raw)
        except ValueError:
            pass  # some tools answer in plain text
    finally:
        await client.disconnect()
