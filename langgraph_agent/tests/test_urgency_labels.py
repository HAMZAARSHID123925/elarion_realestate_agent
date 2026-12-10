"""
Canonical urgency labels (low / medium / high / emergency) across layers.
"""
import json
import os
import sys
from types import SimpleNamespace

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.constants import URGENCY_LEVELS, normalize_urgency, is_urgent


@pytest.mark.parametrize("raw,expected", [
    ("EMERGENCY", "emergency"), ("Emergency", "emergency"), ("critical", "emergency"),
    ("HIGH", "high"), ("urgent", "high"), (" Medium ", "medium"), ("normal", "medium"),
    ("low", "low"), ("minor", "low"),
])
def test_normalize_urgency(raw, expected):
    assert normalize_urgency(raw) == expected
    assert normalize_urgency(raw) in URGENCY_LEVELS


def test_normalize_unknown_uses_default():
    assert normalize_urgency("banana") == "medium"
    assert normalize_urgency(None, default=None) is None
    assert normalize_urgency("", default="low") == "low"


def test_is_urgent():
    assert is_urgent("EMERGENCY") and is_urgent("high")
    assert not is_urgent("medium") and not is_urgent(None)


def test_maintenance_priority_router_accepts_any_casing():
    from app.core_workflows.maintenance import graph as mgraph
    router = next(getattr(mgraph, n) for n in dir(mgraph)
                  if callable(getattr(mgraph, n)) and "priority" in n and "router" in n)
    assert router({"urgency": "EMERGENCY"}) == router({"urgency": "emergency"})
    assert router({"urgency": "EMERGENCY"}) != router({"urgency": "low"})


@pytest.mark.asyncio
async def test_sla_monitor_alerts_emergency_tickets(monkeypatch):
    """Tickets are stored as urgency='emergency'; the monitor used to only check 'high'."""
    from datetime import datetime, timedelta, timezone
    import app.jobs.maintenance_monitor as mm

    old = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    tickets = [{"ticket_id": "TKT-1", "urgency": "EMERGENCY", "assignment_status": "UNASSIGNED",
                "status": "OPEN", "created_at": old, "category": "gas", "description": "gas ki boo"}]
    alerts, escalations = [], []

    class FakeRepo:
        async def list_unassigned_open_tickets(self, *a, **k):
            return tickets

        async def record_ticket_escalation(self, ticket_id, level):
            escalations.append((ticket_id, level))

    monkeypatch.setattr(mm, "maintenance_repository", FakeRepo())
    monkeypatch.setattr(mm.alert_service, "send_maintenance_emergency_alert",
                        lambda **kw: alerts.append(kw) or {"status": "DISPATCHED"})
    await mm.check_stale_maintenance_tickets()
    assert alerts and alerts[0]["urgency"] == "emergency"
    assert escalations == [("TKT-1", "EMERGENCY_SLA")]


@pytest.mark.asyncio
async def test_sla_monitor_raises_when_tickets_cannot_be_queried(monkeypatch):
    """A failed query must surface as a job failure (retry/dead-letter), not SUCCESS."""
    import app.jobs.maintenance_monitor as mm

    class BrokenRepo:
        async def list_unassigned_open_tickets(self, *a, **k):
            raise RuntimeError('column "last_escalated_at" does not exist')

    monkeypatch.setattr(mm, "maintenance_repository", BrokenRepo())
    with pytest.raises(RuntimeError, match="could not query tickets"):
        await mm.check_stale_maintenance_tickets()


@pytest.mark.asyncio
@pytest.mark.parametrize("text,llm_urgency,expected", [
    ("Kitchen mein gas ki boo aa rahi hai", "medium", "emergency"),
    ("I smell gas in my apartment", "HIGH", "emergency"),
    ("My door lock is broken", "high", "medium"),
    ("Paint is peeling", "LOW", "low"),
])
async def test_orchestrator_emits_canonical_urgency(monkeypatch, text, llm_urgency, expected):
    import app.orchestrator.nodes as on

    class FakeLLM:
        async def ainvoke(self, prompt):
            return SimpleNamespace(content=json.dumps(
                {"intent": "maintenance", "urgency": llm_urgency, "entities": {}}))

    monkeypatch.setattr(on, "get_llm", lambda: FakeLLM())
    state = {"request": SimpleNamespace(raw_text=text, user_id="+923001234567", channel="terminal",
                                        channel_metadata={}),
             "user_profile": {"status": "known", "user_id": "T-1", "role": "tenant"}}
    out = await on.classify_and_extract_node(state)
    assert out["urgency"] == expected
