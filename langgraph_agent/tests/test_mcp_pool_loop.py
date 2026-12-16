"""Run 11: mcp_server.pool was reused after the event loop it was opened on had closed
("Event loop is closed" in test_vendor_ranking during the full suite). One pool per loop."""
import asyncio

import mcp_server


class _FakePool:
    opened = 0

    def __init__(self, conninfo=None, min_size=None, max_size=None, open=None):
        self.loop = None

    async def open(self):
        self.loop = asyncio.get_running_loop()
        _FakePool.opened += 1


def test_a_new_event_loop_gets_a_new_pool(monkeypatch):
    monkeypatch.setattr(mcp_server, "AsyncConnectionPool", _FakePool)
    monkeypatch.setattr(mcp_server, "pool", None)
    monkeypatch.setattr(mcp_server, "_pool_loop", None)
    _FakePool.opened = 0

    async def twice():
        return await mcp_server.get_pool(), await mcp_server.get_pool()

    a1, a2 = asyncio.run(twice())
    b1, _ = asyncio.run(twice())
    assert a1 is a2                      # same loop: reused
    assert b1 is not a1 and b1.loop is not a1.loop   # the first loop is closed: a fresh pool
    assert _FakePool.opened == 2
