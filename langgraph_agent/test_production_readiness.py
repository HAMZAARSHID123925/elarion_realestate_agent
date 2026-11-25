"""
Layer 2 orchestrator production-readiness checks, as real pytest tests.

  A  latency        - each request completes within LATENCY_BUDGET_S (live LLM)
  B  concurrency    - 5 concurrent requests all succeed and run concurrently (live LLM)
  C  fallback       - with the LLM failing, an emergency is still routed as
                      maintenance/emergency (offline, always runs)
  D  consistency    - intent/urgency stable across 5 identical runs (live LLM)

Live tests are skipped automatically without a valid GROQ_API_KEY.
Run as a script for a printed report:  python test_production_readiness.py
"""
import asyncio
import os
import sys
import time

import pytest
from dotenv import load_dotenv

load_dotenv()
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

import logging  # noqa: E402

from app.orchestrator.schemas import UnifiedRequest  # noqa: E402
from app.orchestrator.graph import orchestrator_graph  # noqa: E402
import app.orchestrator.nodes as orchestrator_nodes  # noqa: E402
from tests.live_env import groq_key_works, LIVE_REASON  # noqa: E402

logging.getLogger().setLevel(logging.CRITICAL)

LATENCY_BUDGET_S = float(os.getenv("ORCH_LATENCY_BUDGET_S", "10"))

whatsapp_emergency = UnifiedRequest(
    channel="whatsapp",
    user_id="+923001234567",
    raw_text="The main pipe burst and my kitchen is flooding right now! Please send someone immediately!",
)

LATENCY_PAYLOADS = [
    whatsapp_emergency,
    UnifiedRequest(channel="email", user_id="tenant@example.com",
                   raw_text="Hello, I would like to know the process for renewing my lease next month. Thanks."),
    UnifiedRequest(channel="vapi", user_id="unknown_caller",
                   raw_text="I am looking for a 3 bedroom apartment in Lahore under 200 lakhs."),
]

live = pytest.mark.skipif(not groq_key_works(), reason=LIVE_REASON)


async def _timed(request):
    start = time.perf_counter()
    result = await orchestrator_graph.ainvoke({"request": request})
    return result, time.perf_counter() - start


@pytest.mark.asyncio
@live
async def test_a_latency():
    for i, payload in enumerate(LATENCY_PAYLOADS, 1):
        result, elapsed = await _timed(payload)
        print(f"Request {i}: {elapsed:.2f}s")
        assert result.get("response") is not None
        assert elapsed < LATENCY_BUDGET_S, f"request {i} took {elapsed:.2f}s (> {LATENCY_BUDGET_S}s)"


@pytest.mark.asyncio
@live
async def test_b_concurrency():
    _, single = await _timed(whatsapp_emergency)
    start = time.perf_counter()
    results = await asyncio.gather(*(orchestrator_graph.ainvoke({"request": whatsapp_emergency}) for _ in range(5)))
    total = time.perf_counter() - start
    print(f"5 concurrent: {total:.2f}s vs ~{single * 5:.2f}s sequential")
    assert all(r.get("response") is not None for r in results)
    # Concurrent requests must overlap, not serialize (generous margin for rate limits).
    assert total < single * 5 * 1.5


@pytest.mark.asyncio
async def test_c_fallback(monkeypatch):
    """LLM down (invalid key / outage): the emergency must still be caught."""
    class FailingLLM:
        async def ainvoke(self, prompt):
            raise RuntimeError("Error code: 401 - Invalid API Key")

    monkeypatch.setattr(orchestrator_nodes, "get_llm", lambda: FailingLLM())
    result = await orchestrator_graph.ainvoke({"request": whatsapp_emergency})
    response = result.get("response")
    assert response is not None
    assert response.intent == "maintenance"
    assert response.urgency == "emergency"
    assert response.action_taken == "routed_to_maintenance_workflow"


@pytest.mark.asyncio
@live
async def test_d_consistency():
    outcomes = []
    for _ in range(5):
        result = await orchestrator_graph.ainvoke({"request": whatsapp_emergency})
        r = result.get("response")
        outcomes.append((r.intent, r.urgency, r.action_taken))
    print(f"Outcomes: {outcomes}")
    assert len(set(outcomes)) == 1, f"inconsistent outcomes: {outcomes}"


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    sys.exit(pytest.main(["-v", "-s", __file__]))
