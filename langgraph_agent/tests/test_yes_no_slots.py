"""
M2 regression: permission-to-enter and pets only accept a clear yes/no. An
unclear reply is asked again (max 2 re-asks), then stored as "unconfirmed".
"""
import json
import os
import sys

import pytest
from langchain_core.messages import AIMessage, HumanMessage

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core_workflows.maintenance.graph import validation_router  # noqa: E402
import importlib  # noqa: E402
icn = importlib.import_module("app.core_workflows.maintenance.nodes.issue_collection_node")
from app.core_workflows.maintenance.nodes.validation_node import validation_node  # noqa: E402
from app.core_workflows.maintenance.yes_no import REASK_PROMPTS, classify_yes_no  # noqa: E402

P, PETS = "permission_to_enter", "pets_present"


@pytest.mark.parametrize("slot,text,expected", [
    (P, "yes", "yes"), (P, "Yes, go ahead", "yes"), (P, "sure, anytime", "yes"), (P, "ji haan", "yes"),
    (P, "no", "no"), (P, "No, only when I'm home", "no"), (P, "you can't come in", "no"),
    (P, "Unit T1-101", None), (P, "not sure", None), (P, "maybe", None), (P, "I know", None),
    (P, "what time?", None), (P, "", None),
    (PETS, "one cat", "yes"), (PETS, "we have a dog", "yes"), (PETS, "no pets", "no"), (PETS, "none", "no"),
    (PETS, "Unit T1-101", None), (PETS, "don't know", None), (PETS, "now", None),
])
def test_classify_yes_no(slot, text, expected):
    assert classify_yes_no(slot, text) == expected


FULL = {"tenant_identity": "Test Tenant One", "property_unit": "U-TEST-01", "issue_category": "plumbing",
        "issue_description": "sink leak", "urgency": "medium",
        "issue_location": "kitchen", "issue_since": "yesterday"}        # P11-16


def _ask_state(slot, reply, **extra):
    st = {**FULL, "messages": [AIMessage(content="question"), HumanMessage(content=reply)],
          "missing_slots": [slot] + ([PETS] if slot == P else []), "last_asked_slot": slot}
    st.update(extra)
    return st


@pytest.fixture
def llm_says(monkeypatch):
    """The LLM wrongly extracts 'yes' for anything; M2 must not trust it."""
    class FakeLLM:
        def __init__(self, data):
            self.data = data

        async def ainvoke(self, _prompt):
            return AIMessage(content=json.dumps(self.data))

    def install(data):
        monkeypatch.setattr(icn, "get_llm", lambda: FakeLLM(data))
    return install


@pytest.mark.asyncio
async def test_unit_number_is_not_a_permission_answer(llm_says):
    llm_says({**FULL, P: "yes", PETS: None})
    out = await icn.issue_collection_node(_ask_state(P, "Unit T1-101"))
    assert P not in out
    assert out["missing_slots"][0] == P


@pytest.mark.asyncio
async def test_clear_answer_fills_slot(llm_says):
    llm_says({**FULL, P: "unconfirmed", PETS: None})
    out = await icn.issue_collection_node(_ask_state(P, "yes you can enter"))
    assert out[P] == "yes"
    assert out["missing_slots"] == [PETS]


@pytest.mark.asyncio
async def test_bare_yes_does_not_answer_another_question(llm_says):
    llm_says({**FULL, P: None, PETS: None})
    st = _ask_state(P, "yes")
    st["missing_slots"] = ["urgency", P, PETS]
    st["last_asked_slot"] = "urgency"       # the urgency question was the one asked (P11-15: active = last asked)
    st.pop("urgency")
    out = await icn.issue_collection_node(st)
    assert P not in out and PETS not in out


@pytest.mark.asyncio
async def test_volunteered_clear_answer_from_llm_is_kept(llm_says):
    llm_says({**FULL, P: "yes", PETS: "no"})
    st = {**FULL, "messages": [HumanMessage(content="Sink leaking, come in anytime, no pets")],
          "missing_slots": [], "last_asked_slot": None}
    out = await icn.issue_collection_node(st)
    assert out[P] == "yes" and out[PETS] == "no"


@pytest.mark.asyncio
async def test_reask_twice_then_unconfirmed():
    st = _ask_state(P, "Unit T1-101")
    counts = None
    for attempt in (1, 2):
        out = await validation_node({**st, "reask_counts": counts})
        assert out["final_response"] == REASK_PROMPTS[P]
        assert out["reask_counts"][P] == attempt
        assert validation_router(st) == "ask_user"
        counts = out["reask_counts"]
    out = await validation_node({**st, "reask_counts": counts})
    assert out[P] == "unconfirmed"
    assert out["missing_slots"] == [PETS]
    assert "pets" in out["final_response"].lower()


@pytest.mark.asyncio
async def test_last_slot_unconfirmed_lets_ticket_proceed():
    st = _ask_state(PETS, "hmm", reask_counts={PETS: 2})
    st["missing_slots"] = [PETS]
    out = await validation_node(st)
    assert out[PETS] == "unconfirmed" and out["missing_slots"] == []
    assert validation_router({**st, **out}) == "request_builder"


@pytest.mark.asyncio
async def test_run_maintenance_carries_reask_counts(monkeypatch):
    import app.department_nodes as dn
    from app.orchestrator.schemas import UnifiedRequest

    seen = {}

    class G:
        async def ainvoke(self, sub_input, *_a, **_k):
            seen.update(sub_input)
            return {"missing_slots": [P], "final_response": "again?"}

    async def get_graph():
        return G()
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_graph)
    req = UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text="hmm", channel_metadata={})
    await dn.run_maintenance({"request": req, "department_result": {"reask_counts": {P: 1}, "messages": []}}, {})
    assert seen["reask_counts"] == {P: 1}
