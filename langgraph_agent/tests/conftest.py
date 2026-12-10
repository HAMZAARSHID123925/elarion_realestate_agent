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

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
