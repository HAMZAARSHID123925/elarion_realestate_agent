"""
Pytest setup for langgraph_agent/tests.

Safety first: the dev-branch environment from .env.test, the main database
blocked, and outbound messages blocked (see safety_guard.py).
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import safety_guard  # noqa: E402

safety_guard.install()

# P10-1: .env.test switches dashboard login on for the live dev servers. Route tests
# run with login off (an anonymous admin) unless a test switches it on itself.
os.environ["ENABLE_API_AUTH"] = "false"
# P11-4: no LLM rewrite in tests unless a test turns it on (tests/test_voice_layer.py).
os.environ["VOICE_LAYER_ENABLED"] = "false"

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
