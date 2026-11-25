"""
The global MCP client singletons must connect exactly once under concurrency
and recover cleanly after a failed connect.
"""
import asyncio
import os
import sys
from contextlib import asynccontextmanager

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import app.utils.stdio_mcp as stdio_mcp
from app.core_workflows.maintenance.mcp_client import MaintenanceMCPClient
from app.core_workflows.faq.mcp_client import PropertySearchMCPClient


class FakeSession:
    def __init__(self, read, write):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def initialize(self):
        await asyncio.sleep(0.05)  # widen the race window


@pytest.fixture
def fake_transport(monkeypatch):
    stats = {"spawned": 0, "closed": 0, "fail_next": False}

    @asynccontextmanager
    async def fake_stdio_client(params):
        if stats["fail_next"]:
            stats["fail_next"] = False
            raise OSError("server failed to start")
        stats["spawned"] += 1
        await asyncio.sleep(0.01)
        try:
            yield ("r", "w")
        finally:
            stats["closed"] += 1

    monkeypatch.setattr(stdio_mcp, "stdio_client", fake_stdio_client)
    monkeypatch.setattr(stdio_mcp, "ClientSession", FakeSession)
    return stats


@pytest.mark.asyncio
@pytest.mark.parametrize("cls", [MaintenanceMCPClient, PropertySearchMCPClient])
async def test_concurrent_connect_spawns_once(fake_transport, cls):
    client = cls()
    await asyncio.gather(*(client.connect() for _ in range(10)))
    assert fake_transport["spawned"] == 1
    assert client.is_connected
    await client.connect()  # idempotent
    assert fake_transport["spawned"] == 1
    await client.disconnect()
    await client.disconnect()  # idempotent
    assert fake_transport["closed"] == 1 and not client.is_connected
    await client.connect()  # reconnect after disconnect works
    assert fake_transport["spawned"] == 2
    await client.disconnect()


@pytest.mark.asyncio
async def test_failed_connect_can_retry(fake_transport):
    client = MaintenanceMCPClient()
    fake_transport["fail_next"] = True
    with pytest.raises(OSError):
        await client.connect()
    assert not client.is_connected
    await client.connect()
    assert client.is_connected and fake_transport["spawned"] == 1
    await client.disconnect()
