"""Phase 3 live finding (L2): the core API must connect its MCP clients at startup,
because dashboard approvals resume the maintenance graph in that process."""
import asyncio
import sys

import app.server  # noqa: F401
server = sys.modules["app.server"]


class FakeClient:
    def __init__(self, fail=False):
        self.connected, self.fail, self.disconnects = False, fail, 0

    async def connect(self):
        if self.fail:
            raise RuntimeError("no server")
        self.connected = True

    async def disconnect(self):
        self.disconnects += 1


def test_lifespan_connects_and_disconnects_mcp(monkeypatch):
    m, f = FakeClient(), FakeClient()
    monkeypatch.setattr(server, "_mcp_clients", lambda: (("maintenance", m), ("FAQ", f)))
    async def noop(): return None
    monkeypatch.setattr(server, "close_checkpointer", noop)

    real = server._mcp_clients()  # the real clients expose connect/disconnect
    assert all(callable(c.connect) and callable(c.disconnect) for _, c in real)

    async def run():
        async with server.lifespan(server.app):
            assert m.connected and f.connected
    asyncio.run(run())
    assert m.disconnects == f.disconnects == 1


def test_one_failing_client_does_not_block_startup(monkeypatch):
    bad, good = FakeClient(fail=True), FakeClient()
    monkeypatch.setattr(server, "_mcp_clients", lambda: (("maintenance", bad), ("FAQ", good)))
    asyncio.run(server.connect_mcp_clients())
    assert good.connected and not bad.connected
