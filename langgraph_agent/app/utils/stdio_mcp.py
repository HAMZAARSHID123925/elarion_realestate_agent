"""
Shared connection lifecycle for the process-wide stdio MCP client singletons
(maintenance + property search).

connect() is idempotent and serialized with an asyncio.Lock, so concurrent
requests hitting a cold singleton spawn exactly one MCP server subprocess
instead of racing to create several (and leaking all but the last). A failed
connect leaves the client cleanly disconnected so the next call can retry.
"""
import asyncio
import logging
import os
from contextlib import AsyncExitStack
from typing import Dict, Optional

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

logger = logging.getLogger(__name__)

# Set in every MCP subprocess environment we launch. A server that sees it must
# use ONLY the environment it was given and must not read a .env file itself
# (bug C1: the maintenance server used to read langgraph_agent/.env, so a
# process configured for another database still wrote tickets to that one).
PARENT_ENV_MARKER = "ELARION_MCP_ENV_FROM_PARENT"


def child_process_env(extra_pythonpath: Optional[str] = None) -> Dict[str, str]:
    """The full environment of this process, for an MCP server subprocess.

    The mcp library passes only a few system variables when env is None, so
    DATABASE_URL and every API key must be passed explicitly.
    """
    env = os.environ.copy()
    env[PARENT_ENV_MARKER] = "1"
    if extra_pythonpath:
        current = env.get("PYTHONPATH")
        env["PYTHONPATH"] = extra_pythonpath + (os.pathsep + current if current else "")
    return env


class StdioMCPClientBase:
    name = "MCP server"

    def __init__(self):
        self.session: Optional[ClientSession] = None
        self._exit_stack: Optional[AsyncExitStack] = None
        self._lock: Optional[asyncio.Lock] = None
        self._lock_loop = None

    def _server_params(self) -> StdioServerParameters:  # pragma: no cover - abstract
        raise NotImplementedError

    def _get_lock(self) -> asyncio.Lock:
        # An asyncio.Lock binds to one event loop; the CLI and tests call
        # asyncio.run() several times per process, so recreate per loop.
        loop = asyncio.get_running_loop()
        if self._lock is None or self._lock_loop is not loop:
            self._lock = asyncio.Lock()
            self._lock_loop = loop
        return self._lock

    @property
    def is_connected(self) -> bool:
        return self.session is not None

    async def connect(self):
        """Connects once; safe to call concurrently and repeatedly."""
        if self.session is not None:
            return
        async with self._get_lock():
            if self.session is not None:  # another task connected while we waited
                return
            stack = AsyncExitStack()
            try:
                read, write = await stack.enter_async_context(stdio_client(self._server_params()))
                session = await stack.enter_async_context(ClientSession(read, write))
                await session.initialize()
            except BaseException:
                await stack.aclose()
                raise
            self.read, self.write = read, write
            self._exit_stack = stack
            self.session = session
            logger.info("[MCP Client] Connected to %s over stdio.", self.name)

    async def call_tool(self, name: str, arguments: dict):
        """Execute a tool on the MCP server; returns the first text block."""
        if self.session is None:
            raise RuntimeError("MCP Client not connected. Call connect() first.")
        result = await self.session.call_tool(name, arguments=arguments)
        if result and result.content:
            return result.content[0].text
        return None

    async def disconnect(self):
        """Close the stdio transport and session (idempotent)."""
        async with self._get_lock():
            stack, self._exit_stack = self._exit_stack, None
            self.session = None
            if stack is not None:
                try:
                    await stack.aclose()
                except asyncio.CancelledError:
                    # anyio's stdio teardown can surface a CancelledError from its
                    # own cancel scope. Only propagate if *we* are being cancelled.
                    task = asyncio.current_task()
                    if task is not None and task.cancelling():
                        raise
                    logger.warning("[MCP Client] %s transport cancelled during disconnect", self.name)
                except RuntimeError as e:
                    # anyio refuses to close a transport from a different task
                    # than the one that opened it (e.g. connect() ran inside a
                    # request task, disconnect() at shutdown). The subprocess is
                    # torn down with the process anyway; don't crash shutdown.
                    logger.warning("[MCP Client] %s disconnect from another task: %s", self.name, e)
