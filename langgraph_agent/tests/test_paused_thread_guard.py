"""N3: a new message on a thread paused for vendor approval must not drop the approval."""
from types import SimpleNamespace

import pytest

from app import pipeline

APPROVAL = {"ticket_id": "TKT-1234abcd", "proposed_vendor": {"vendor_id": "V-1", "name": "Pipe Co"}}


class FakeGraph:
    def __init__(self, interrupt_value=None):
        self.interrupt_value = interrupt_value
        self.invoked = []

    async def aget_state(self, config):
        intrs = [SimpleNamespace(id="i-1", value=self.interrupt_value)] if self.interrupt_value else []
        return SimpleNamespace(interrupts=intrs, values={"user_profile": {"status": "known", "user_id": "T-1"}})

    async def ainvoke(self, payload, config):
        self.invoked.append(config["configurable"]["thread_id"])
        return {"final_response": "ran", "handled_by": "x"}


@pytest.fixture
def graph(monkeypatch):
    holder = {}

    def use(g):
        async def get():
            return g
        monkeypatch.setattr(pipeline, "get_pipeline_graph", get)
        holder["g"] = g
        return g
    return use


@pytest.mark.asyncio
async def test_chit_chat_on_paused_thread_keeps_the_approval(graph):
    g = graph(FakeGraph(APPROVAL))
    result, config = await pipeline.invoke_pipeline("api", "+920000000001", "Thanks!")
    assert g.invoked == []                       # paused run untouched
    assert result["held_for_approval"] is True
    assert "TKT-1234abcd" in result["final_response"]
    assert "approving the technician" in result["final_response"]
    assert config["configurable"]["thread_id"] == "api:+920000000001"


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["I smell gas in the kitchen", "Any update on my request?"])
async def test_emergency_or_status_runs_on_a_side_thread(graph, text):
    g = graph(FakeGraph(APPROVAL))
    result, config = await pipeline.invoke_pipeline("whatsapp", "923000000001", text)
    assert len(g.invoked) == 1
    side = g.invoked[0]
    assert side.startswith("whatsapp:923000000001:while-paused:")
    assert config["configurable"]["thread_id"] == side
    assert result["final_response"] == "ran"


@pytest.mark.asyncio
async def test_unpaused_thread_runs_normally(graph):
    g = graph(FakeGraph(None))
    await pipeline.invoke_pipeline("api", "+920000000001", "Thanks!")
    assert g.invoked == ["api:+920000000001"]


@pytest.mark.asyncio
async def test_other_interrupts_are_not_treated_as_vendor_approval(graph):
    g = graph(FakeGraph({"question": "something else"}))
    await pipeline.invoke_pipeline("api", "+920000000001", "Thanks!")
    assert g.invoked == ["api:+920000000001"]


def test_held_turn_is_reported_as_awaiting_approval():
    held = pipeline.held_for_approval_result({"value": APPROVAL, "user_profile": None})
    assert held["held_for_approval"] and held["escalation"] is None
