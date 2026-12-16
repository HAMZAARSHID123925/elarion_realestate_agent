"""P11-2: replies sound like a person.

First reply answers what the tenant said; only the questions the workflow
needs, one at a time; a useful question per kind of problem (leak: "is it still
leaking?" + the valve tip) whose answer sets the urgency; no robotic lines, no
internal ids; wording varies between conversations; shorter on voice."""
import importlib
import json
import re
from types import SimpleNamespace

import pytest
from langchain_core.messages import HumanMessage

from app import identity
from app.core_workflows.maintenance import conversation as conv
from app.core_workflows.maintenance.nodes.response_generator_node import response_generator_node
from app.core_workflows.maintenance.nodes.validation_node import validation_node

icn = importlib.import_module("app.core_workflows.maintenance.nodes.issue_collection_node")

KNOWN = {"tenant_identity": "Sarah Mitchell", "property_unit": "U-ID-12B", "db_tenant_id": "T-ID-1",
         "db_unit_id": "U-ID-12B", "user_id": "+15125550111"}
ROBOTIC = ["(high / medium / low)", "Please reply Yes or No", "I have verified", "Could you please provide",
           "U-ID", "T-ID", "unit U-"]


def _questions(text):
    return text.count("?")


def _state(first, **slots):
    msgs = [HumanMessage(content=first)]
    return {**KNOWN, "messages": msgs, "channel": "whatsapp", **slots}


@pytest.mark.asyncio
async def test_first_reply_to_a_leak_is_human_and_useful():
    st = _state("Hi, my kitchen sink is leaking under the cabinet",
                issue_category="plumbing", issue_description="kitchen sink leaking under the cabinet",
                missing_slots=["urgency", "permission_to_enter", "pets_present"])
    out = (await validation_node(st))["final_response"]
    assert re.search(r"sorry to hear about the leak|Let's get the leak sorted", out)
    assert "Sarah" in out                       # by first name
    assert "still leaking" in out and "valve" in out
    assert _questions(out) == 1
    assert not any(r in out for r in ROBOTIC)


@pytest.mark.asyncio
async def test_voice_is_shorter():
    st = _state("my sink is leaking", issue_category="plumbing", issue_description="sink leaking",
                missing_slots=["urgency", "permission_to_enter", "pets_present"])
    text = (await validation_node(st))["final_response"]
    voice = (await validation_node({**st, "channel": "vapi"}))["final_response"]
    assert len(voice) < len(text) and "towel" not in voice and "valve" in voice


@pytest.mark.asyncio
async def test_later_questions_are_one_at_a_time_without_a_form_feel():
    st = _state("my sink is leaking", issue_category="plumbing", issue_description="sink leaking",
                urgency="high", missing_slots=["permission_to_enter", "pets_present"],
                last_asked_slot="urgency")
    st["messages"].append(HumanMessage(content="yes still dripping"))
    out = (await validation_node(st))["final_response"]
    assert "let themselves in" in out and _questions(out) == 1
    assert not out.lower().startswith(("oh no", "sorry to hear"))       # no second acknowledgement
    st2 = {**st, "permission_to_enter": "yes", "missing_slots": ["pets_present"], "last_asked_slot": "permission_to_enter"}
    out2 = (await validation_node(st2))["final_response"]
    assert "pets" in out2 and _questions(out2) == 1
    assert not any(r in out + out2 for r in ROBOTIC)


@pytest.mark.parametrize("kind,answer,urgency", [
    ("leak", "yes it's still dripping", "high"),
    ("leak", "no, I turned the valve off", "medium"),
    ("leak", "it stopped", "medium"),
    ("electrical", "no nothing like that", "medium"),
    ("electrical", "yes it's hot", "high"),
    ("security", "no, I can't lock it", "high"),
    ("security", "yes it still locks", "medium"),
    ("general", "it's stable", "low"),
    ("general", "getting worse", "medium"),
])
def test_the_answer_to_the_check_question_sets_the_urgency(kind, answer, urgency):
    assert conv.urgency_from_check(kind, answer) == urgency


@pytest.fixture
def llm_says(monkeypatch):
    def set_reply(data):
        class L:
            async def ainvoke(self, prompt):
                return SimpleNamespace(content=json.dumps(data))
        monkeypatch.setattr(icn, "get_llm", lambda: L())
    return set_reply


@pytest.mark.asyncio
async def test_urgency_is_asked_not_guessed_on_the_first_message(llm_says):
    llm_says({"issue_category": "plumbing", "issue_description": "sink leaking", "urgency": "high"})
    out = await icn.issue_collection_node(_state("my kitchen sink is leaking"))
    assert "urgency" not in out and "urgency" in out["missing_slots"]
    llm_says({"issue_category": "plumbing", "issue_description": "pipe burst", "urgency": "high"})
    out = await icn.issue_collection_node(_state("urgent, water is flooding the kitchen"))
    assert out.get("urgency") == "high"   # said so themselves: nothing to ask


@pytest.mark.asyncio
async def test_check_answer_is_read_by_issue_collection(llm_says):
    llm_says({})
    st = _state("my sink is leaking", issue_category="plumbing", issue_description="sink leaking",
                missing_slots=["urgency", "permission_to_enter", "pets_present"])
    st["messages"].append(HumanMessage(content="no, it stopped after I closed the valve"))
    out = await icn.issue_collection_node(st)
    assert out["urgency"] == "medium"


def test_wording_varies_between_conversations_but_not_within_one():
    acks = {conv.acknowledge("my sink is leaking", f"seed-{i}") for i in range(12)}
    assert len(acks) >= 2
    assert conv.acknowledge("my sink is leaking", "same") == conv.acknowledge("my sink is leaking", "same")


@pytest.mark.asyncio
async def test_ticket_confirmation_names_the_tenant_and_the_ticket_only():
    out = (await response_generator_node({**KNOWN, "created_ticket_id": "TKT-9",
                                          "assignment_status": "NEEDS_MANUAL_ASSIGNMENT"}))["final_response"]
    assert out.startswith("Thanks, Sarah.") and "#TKT-9" in out and "maintenance board" in out
    assert not any(r in out for r in ROBOTIC)


def test_greeting_for_a_known_tenant_has_no_internal_ids(monkeypatch):
    import asyncio
    import app.persona as persona_mod

    async def no_persona(profile, meta=None):
        return persona_mod.default_persona()
    monkeypatch.setattr(persona_mod, "persona_for", no_persona)
    from app.orchestrator.nodes import rules_engine_node
    from app.orchestrator.schemas import UnifiedRequest
    st = {"request": UnifiedRequest(channel="whatsapp", user_id="+1", raw_text="hi"), "intent": "general",
          "urgency": "low", "entities": {},
          "user_profile": {"status": "known", "name": "Sarah Mitchell", "unit_id": "U-ID-12B", "user_id": "T-ID-1"}}
    msg = asyncio.run(rules_engine_node(st))["response"].response_message
    assert msg.startswith("Hi Sarah!") and "verified" not in msg and "U-" not in msg


def test_identity_question_answers_what_they_said_first():
    lead = identity.lead_in("maintenance", "my sink is leaking", "x")
    assert "the leak" in lead
    assert identity.lead_in("rent_reminder", "how much do I owe", "x").startswith(("Happy", "Sure"))
    q = identity.identity_question("rent_reminder")
    assert "full name and unit number" in q and "rent account" in q


@pytest.mark.asyncio
async def test_approval_wait_reply_has_ticket_and_name(monkeypatch):
    import app.pipeline as pipeline
    from langgraph.types import Interrupt

    async def fake_invoke(*a, **k):
        return ({"__interrupt__": [Interrupt(value={"ticket_id": "TKT-77", "type": "vendor_approval"})],
                 "user_profile": {"status": "known", "name": "Sarah Mitchell", "user_id": "T-ID-1"},
                 "handled_by": "maintenance"}, {})
    monkeypatch.setattr(pipeline, "invoke_pipeline", fake_invoke)

    class Repo:
        async def record_turn_and_update_state(self, **k):
            return None
    import database.conversation_repository as cr
    monkeypatch.setattr(cr, "conversation_repository", Repo())
    turn = await pipeline.handle_request_detailed("whatsapp", "+15125550111", "no pets")
    assert turn.final_response.startswith("Thanks, Sarah.") and "#TKT-77" in turn.final_response
    assert "submitted your request for review" not in turn.final_response
