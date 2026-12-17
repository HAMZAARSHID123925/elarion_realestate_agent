"""P4-12: a tenant who changes topic leaves the unfinished workflow; emergencies
always win; unfinished maintenance drafts expire after 24 hours (continue / new).
No network, no database: the LLM and the departments are fakes."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from langgraph.checkpoint.memory import MemorySaver

import app.pipeline as pipeline
import app.topic_switch as ts

PETS_Q = "Are there any pets in the unit? Please reply Yes or No."
DRAFT = {"issue_category": "plumbing", "issue_description": "kitchen sink leaking", "last_asked_slot": "pets_present"}
PROFILE = {"status": "known", "user_id": "T-TEST-02", "name": "Test Tenant Two"}


class NoLLM:
    async def ainvoke(self, *a, **k):
        raise AssertionError("the LLM must not be called for this message")


class LLM:
    def __init__(self, content=None, error=None):
        self.content, self.error, self.calls = content, error, []

    async def ainvoke(self, prompt):
        self.calls.append(prompt)
        if self.error:
            raise self.error
        return SimpleNamespace(content=self.content)


# --- the classifier -------------------------------------------------------

@pytest.mark.asyncio
@pytest.mark.parametrize("text,topic", [
    ("I smell gas in the kitchen", "emergency"),
    ("I want to talk to a person", "handoff"),
    ("any update on my ticket?", "status"),
    ("I want to renew my lease", "rent_renewal"),
    ("what is the pet policy here", "faq"),
])
async def test_clear_topic_changes_switch_without_the_llm(monkeypatch, text, topic):
    monkeypatch.setattr(ts, "_llm", lambda: NoLLM())
    d = await ts.classify_against_workflow("maintenance", PETS_Q, text)
    assert d.switch and d.topic == topic


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["No", "yes", "Unit 4B", "no pets", "haan ji", "maybe"])
async def test_short_answers_continue_without_the_llm(monkeypatch, text):
    monkeypatch.setattr(ts, "_llm", lambda: NoLLM())
    assert not (await ts.classify_against_workflow("maintenance", PETS_Q, text)).switch


@pytest.mark.asyncio
async def test_classifier_decides_longer_messages_with_context(monkeypatch):
    llm = LLM('{"continues": false, "topic": "rent"}')
    monkeypatch.setattr(ts, "_llm", lambda: llm)
    d = await ts.classify_against_workflow("maintenance", PETS_Q, "what was the total on my last month's statement?")
    assert d.switch and d.topic == "rent"
    assert PETS_Q in llm.calls[0] and "maintenance request" in llm.calls[0]

    # P5-5: balance questions match the rent keywords and switch without the LLM
    llm0 = LLM(error=RuntimeError("must not be called"))
    monkeypatch.setattr(ts, "_llm", lambda: llm0)
    d = await ts.classify_against_workflow("maintenance", PETS_Q, "how much do I owe for this month?")
    assert d.switch and d.topic == "rent" and not llm0.calls

    llm2 = LLM('{"continues": true, "topic": "maintenance"}')
    monkeypatch.setattr(ts, "_llm", lambda: llm2)
    assert not (await ts.classify_against_workflow("maintenance", PETS_Q, "the water is under the cabinet too")).switch


@pytest.mark.asyncio
async def test_renewal_rent_talk_stays_in_renewal(monkeypatch):
    monkeypatch.setattr(ts, "_llm", lambda: LLM('{"continues": true, "topic": "rent"}'))
    assert not (await ts.classify_against_workflow("rent_renewal", "Would you like to renew it?",
                                                   "can you lower the rent a bit please")).switch


@pytest.mark.asyncio
async def test_llm_down_resumes(monkeypatch):
    monkeypatch.setattr(ts, "_llm", lambda: LLM(error=RuntimeError("rate limited")))
    assert not (await ts.classify_against_workflow("maintenance", PETS_Q, "the water is under the cabinet too")).switch


def test_draft_expiry_rules():
    now = datetime(2026, 12, 11, 12, tzinfo=timezone.utc)
    old = (now - timedelta(hours=25)).isoformat()
    fresh = (now - timedelta(hours=2)).isoformat()
    assert ts.draft_expired("maintenance", old, now)
    assert not ts.draft_expired("maintenance", fresh, now)
    assert not ts.draft_expired("rent_renewal", (now - timedelta(days=5)).isoformat(), now)


# --- the pipeline pre-check (fake graph) -----------------------------------

class FakeGraph:
    def __init__(self, values, created_at=None):
        self.values, self.created_at = values, created_at or datetime.now(timezone.utc).isoformat()
        self.invoked, self.updates = [], []

    async def aget_state(self, config):
        return SimpleNamespace(values=self.values, created_at=self.created_at, interrupts=(), next=())

    async def ainvoke(self, inp, config):
        self.invoked.append(inp)
        return {"final_response": "handled", "handled_by": "x"}

    async def aupdate_state(self, config, values, as_node=None):
        self.updates.append(values)


def _thread(**extra):
    return {"active_department": "maintenance", "department_result": DRAFT, "final_response": PETS_Q,
            "user_profile": PROFILE, **extra}


async def _run(monkeypatch, graph, text, llm=None):
    async def get_graph():
        return graph
    monkeypatch.setattr(pipeline, "get_pipeline_graph", get_graph)
    monkeypatch.setattr(ts, "_llm", lambda: llm or NoLLM())
    result, _ = await pipeline.invoke_pipeline("whatsapp", "923245096264", text)
    return result


@pytest.mark.asyncio
async def test_S5_renewal_message_leaves_the_maintenance_draft(monkeypatch):
    g = FakeGraph(_thread())
    result = await _run(monkeypatch, g, "I want to renew my lease")
    assert g.invoked[0]["active_department"] is None and g.invoked[0]["department_result"] is None
    assert result["final_response"].startswith("handled")
    assert "should I keep the plumber request for your kitchen sink open?" in result["final_response"]  # P11-20: parked, not closed


@pytest.mark.asyncio
async def test_gas_mid_maintenance_clears_the_draft_and_adds_no_note(monkeypatch):
    g = FakeGraph(_thread())
    result = await _run(monkeypatch, g, "I smell gas")
    assert g.invoked[0]["department_result"] is None and g.invoked[0]["active_department"] is None
    assert result["final_response"] == "handled"


@pytest.mark.asyncio
async def test_slot_answer_resumes_the_draft(monkeypatch):
    g = FakeGraph(_thread())
    await _run(monkeypatch, g, "No")
    assert "active_department" not in g.invoked[0] and "department_result" not in g.invoked[0]


@pytest.mark.asyncio
async def test_expired_draft_asks_continue_or_new(monkeypatch):
    old = (datetime.now(timezone.utc) - timedelta(hours=30)).isoformat()
    g = FakeGraph(_thread(), created_at=old)
    result = await _run(monkeypatch, g, "No")
    assert g.invoked == [] and g.updates == [{"draft_prompt_pending": True}]
    assert "Is that still an issue?" in result["final_response"] and "kitchen sink leaking" in result["final_response"]
    assert result["user_profile"] == PROFILE


@pytest.mark.asyncio
async def test_expired_draft_new_topic_is_simply_handled(monkeypatch):
    old = (datetime.now(timezone.utc) - timedelta(hours=30)).isoformat()
    g = FakeGraph(_thread(), created_at=old)
    await _run(monkeypatch, g, "I want to renew my lease")
    assert g.updates == [] and g.invoked[0]["active_department"] is None


@pytest.mark.asyncio
async def test_continue_reasks_the_last_question(monkeypatch):
    g = FakeGraph(_thread(draft_prompt_pending=True))
    result = await _run(monkeypatch, g, "Continue")
    assert g.invoked == [] and g.updates == [{"draft_prompt_pending": False}]
    assert result["final_response"] == f"OK, let's carry on with that request. {PETS_Q}"


@pytest.mark.asyncio
async def test_new_closes_the_draft(monkeypatch):
    g = FakeGraph(_thread(draft_prompt_pending=True))
    result = await _run(monkeypatch, g, "new")
    assert g.updates[0]["active_department"] is None and g.updates[0]["department_result"] is None
    assert result["final_response"] == ts.NEW_REPLY


@pytest.mark.asyncio
async def test_anything_else_after_the_prompt_is_a_new_message(monkeypatch):
    g = FakeGraph(_thread(draft_prompt_pending=True))
    await _run(monkeypatch, g, "my AC is not cooling at all")
    assert g.invoked[0]["active_department"] is None and g.invoked[0]["draft_prompt_pending"] is False


@pytest.mark.asyncio
async def test_renewal_reply_days_later_is_not_asked_continue(monkeypatch):
    old = (datetime.now(timezone.utc) - timedelta(days=3)).isoformat()
    g = FakeGraph({"active_department": "rent_renewal", "final_response": "Would you like to renew it?"},
                  created_at=old)
    await _run(monkeypatch, g, "YES")
    assert g.updates == [] and "active_department" not in g.invoked[0]


# --- the real pipeline graph (fake orchestrator and departments) ------------

@pytest.fixture
def real_graph(monkeypatch):
    seen = []

    async def orchestrator(state):
        text = state["request"].raw_text.lower()
        intent = "maintenance" if ("gas" in text or "sink" in text) else "rent_renewal" if "renew" in text else "general"
        return {"intent": intent, "urgency": "emergency" if "gas" in text else "low", "response": None,
                "user_profile": PROFILE}

    async def maintenance(state, config):
        seen.append(("maintenance", state.get("department_result"), state["request"].raw_text))
        if "gas" in state["request"].raw_text.lower():
            return {"active_department": None, "department_result": None, "handled_by": "maintenance",
                    "final_response": "EMERGENCY: leave the unit now; the team has been alerted."}
        return {"active_department": "maintenance", "department_result": DRAFT, "handled_by": "maintenance",
                "final_response": PETS_Q}

    async def renewal(state, config):
        seen.append(("rent_renewal", state.get("department_result"), state["request"].raw_text))
        return {"active_department": None, "department_result": None, "handled_by": "rent_renewal",
                "final_response": "Your lease isn't due for renewal yet."}

    monkeypatch.setattr(pipeline, "orchestrator_graph", orchestrator)
    monkeypatch.setattr(pipeline, "run_maintenance", maintenance)
    monkeypatch.setattr(pipeline, "run_rent_renewal", renewal)
    monkeypatch.setattr(ts, "_llm", lambda: NoLLM())
    graph = pipeline.build_pipeline_graph().compile(checkpointer=MemorySaver())

    async def get_graph():
        return graph
    monkeypatch.setattr(pipeline, "get_pipeline_graph", get_graph)
    return graph, seen


@pytest.mark.asyncio
async def test_real_graph_S5_renewal_after_unfinished_maintenance(real_graph):
    graph, seen = real_graph
    await pipeline.invoke_pipeline("whatsapp", "923245096264", "my kitchen sink is leaking")
    result, config = await pipeline.invoke_pipeline("whatsapp", "923245096264", "I want to renew my lease")
    assert seen[-1] == ("rent_renewal", None, "I want to renew my lease")
    assert result["final_response"].startswith("Your lease isn't due for renewal yet.")
    assert "should I keep the plumber request" in result["final_response"]
    assert (await graph.aget_state(config)).values["active_department"] is None


@pytest.mark.asyncio
async def test_real_graph_gas_mid_maintenance_is_an_emergency_not_a_slot_answer(real_graph):
    graph, seen = real_graph
    await pipeline.invoke_pipeline("whatsapp", "923245096264", "my kitchen sink is leaking")
    result, _ = await pipeline.invoke_pipeline("whatsapp", "923245096264", "I smell gas")
    assert seen[-1] == ("maintenance", None, "I smell gas")   # fresh run: the old draft is not carried in
    assert result["final_response"].startswith("EMERGENCY")


@pytest.mark.asyncio
async def test_real_graph_slot_answer_still_reaches_the_draft(real_graph):
    graph, seen = real_graph
    await pipeline.invoke_pipeline("whatsapp", "923245096264", "my kitchen sink is leaking")
    await pipeline.invoke_pipeline("whatsapp", "923245096264", "No")
    assert seen[-1] == ("maintenance", DRAFT, "No")
