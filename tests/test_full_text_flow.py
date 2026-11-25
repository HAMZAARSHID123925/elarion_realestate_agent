"""
End-to-end text flow through the REAL master pipeline (Layer 2 orchestrator ->
Layer 3 department), replacing the old test for the removed `app.graph`.

This is an integration test: it uses the real LLM (GROQ_API_KEY) and the
Postgres checkpointer (DATABASE_URL). It is skipped automatically when either
is unavailable. Point DATABASE_URL at a Neon DEV branch -- it writes
checkpoints/conversations. No WhatsApp/Email is sent (terminal channel).

Run: pytest tests/test_full_text_flow.py -v
"""
import asyncio
import os
import socket
import sys
import uuid
from urllib.parse import urlparse

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
AGENT_DIR = os.path.join(ROOT, "langgraph_agent")
for p in (ROOT, AGENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from dotenv import load_dotenv  # noqa: E402

load_dotenv(os.path.join(AGENT_DIR, ".env"))


def _db_reachable() -> bool:
    url = os.getenv("DATABASE_URL", "")
    host = urlparse(url).hostname
    if not host:
        return False
    try:
        socket.create_connection((host, urlparse(url).port or 5432), timeout=3).close()
        return True
    except OSError:
        return False


from tests.live_env import groq_key_works  # noqa: E402  (langgraph_agent/tests)

pytestmark = pytest.mark.skipif(
    not _db_reachable(),
    reason="needs a reachable DATABASE_URL (use a dev branch)",
)
needs_llm = pytest.mark.skipif(not groq_key_works(), reason="needs a valid GROQ_API_KEY")


async def _turn(user_id, text):
    from app.pipeline import invoke_pipeline, resume_pipeline
    result, config = await invoke_pipeline(channel="terminal", user_id=user_id, raw_text=text)
    while "__interrupt__" in result:  # auto-approve any human-approval step
        result, config = await resume_pipeline(config, "yes")
    return result


async def _conversation(turns):
    from app.core_workflows.maintenance.mcp_client import mcp_client
    from app.core_workflows.faq.mcp_client import property_mcp_client
    from app.checkpointer import close_checkpointer

    for c in (mcp_client, property_mcp_client):
        try:
            await c.connect()
        except Exception:
            pass
    user_id = f"pytest_flow_{uuid.uuid4().hex[:6]}"
    results = []
    try:
        for text in turns:
            results.append(await _turn(user_id, text))
    finally:
        # anyio cancel scopes must close in reverse (LIFO) order of opening
        for c in (property_mcp_client, mcp_client):
            await c.disconnect()
        await close_checkpointer()
    return results


def _run(coro):
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    return asyncio.run(coro)


@needs_llm
def test_faq_flow_returns_answer():
    results = _run(_conversation(["What is your pet policy? Can I keep a cat?"]))
    first = results[0]
    assert first.get("intent") in ("faq", "billing")
    assert first.get("final_response")


def test_emergency_flow_is_flagged():
    # Runs even without a working LLM: the emergency keyword net is deterministic.
    results = _run(_conversation(["Kitchen mein gas ki boo aa rahi hai, jaldi kisi ko bhejo"]))
    first = results[0]
    assert first.get("urgency") == "emergency"
    assert first.get("final_response")
