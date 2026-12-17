"""P11-14 / P11-15, from the live WhatsApp test:

  bot:    "Sorry to hear about the leak, Test. Is it still leaking right now? ..."
  tenant: "okay i need a technician, can you confirm it for me?"
  bot:    "Thanks. If you're out when the technician comes, is it OK for them to let themselves in?"

The direct request was ignored (C) and the priority question was silently taken
as answered ("medium") (D). Now: the request is acknowledged first, the skipped
question is asked again once, briefly, with the next one; skipped twice -> the
safer (higher) urgency."""
import importlib
import json
from types import SimpleNamespace

import pytest
from langchain_core.messages import HumanMessage

from app.core_workflows.maintenance import conversation as conv
from app.core_workflows.maintenance.nodes.validation_node import validation_node

icn = importlib.import_module("app.core_workflows.maintenance.nodes.issue_collection_node")

KNOWN = {"tenant_identity": "Test Tenant One", "property_unit": "U-TEST-01", "db_tenant_id": "T-TEST-01",
         "db_unit_id": "U-TEST-01", "user_id": "923710151072", "channel": "whatsapp"}
LEAK = "no i  have some maintenance issue ,, my shink is leaking"
SKIP = "okay i need a technician ,  can you confirm it for me  ?"


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    class L:
        async def ainvoke(self, prompt):
            return SimpleNamespace(content=json.dumps({}))
    monkeypatch.setattr(icn, "get_llm", lambda: L())


def _after_first_question(**slots):
    """State right after the bot asked "Is it still leaking right now?"."""
    return {**KNOWN, "messages": [HumanMessage(content=LEAK)], "issue_category": "plumbing",
            "issue_description": "sink is leaking",
            "missing_slots": ["urgency", "issue_location", "issue_since", "permission_to_enter", "pets_present"],
            "last_asked_slot": "urgency", **slots}


async def _turn(state, text):
    state = {**state, "messages": state["messages"] + [HumanMessage(content=text)]}
    state.update(await icn.issue_collection_node(state))
    out = await validation_node(state)
    state.update(out)
    return state, out.get("final_response")


@pytest.mark.parametrize("kind,answer,answered", [
    ("leak", SKIP, False), ("leak", "can you send someone?", False), ("leak", "ok", False),
    ("leak", "yes still dripping", True), ("leak", "no it stopped", True), ("leak", "I turned it off", True),
    ("leak", "it's urgent please", True), ("electrical", "no nothing like that", True),
    ("hvac", "it stopped completely", True), ("security", "I can't lock it", True), ("hvac", "please fix it", False),
])
def test_answers_check(kind, answer, answered):
    assert conv.answers_check(kind, answer) is answered


@pytest.mark.parametrize("text,direct", [
    (SKIP, True), ("I need a plumber", True), ("can you send someone today", True), ("please fix it", True),
    ("Can u book a technician", True), ("my sink is leaking", False), ("yes still dripping", False), ("no pets", False),
])
def test_direct_request(text, direct):
    assert conv.direct_request(text) is direct


@pytest.mark.asyncio
async def test_live_conversation_now_acknowledges_and_reasks():
    state, reply = await _turn(_after_first_question(), SKIP)
    assert not state.get("urgency")                                            # not guessed
    assert reply == ("Yes, I'll put in a request for a plumber. Quick question first: is it still leaking right now? "
                     "And where in your home is it: kitchen, bathroom, somewhere else?")
    assert reply.count("?") == 2                                               # E: at most 2 questions
    assert state["last_asked_slot"] == "issue_location"
    assert state["pending_checks"]["urgency"]["reasked"] is True

    # the tenant answers both
    state, reply = await _turn(state, "yes it's still leaking, it's in the kitchen")
    assert state["urgency"] == "high" and state["issue_location"] == "kitchen"
    assert reply.endswith("When did it start?") and reply.startswith("Thanks, I've noted")  # P11-21: acknowledged
    state, reply = await _turn(state, "since yesterday night")
    assert state["issue_since"].startswith("since yesterday")
    assert "let themselves in" in reply


@pytest.mark.asyncio
async def test_skipped_twice_errs_on_the_safe_side():
    state, _ = await _turn(_after_first_question(), "ok")
    state, _ = await _turn(state, "yes")                         # "yes" = still leaking; not a room
    assert state["urgency"] == "high" and state["issue_location"] == "not given"   # not saved as "yes"
    state2, _ = await _turn(_after_first_question(), "ok")
    state2, _ = await _turn(state2, "sure whatever")             # still no answer to the leak question
    assert state2["urgency"] == "high"                           # unknown leak -> the safer urgency
    assert "urgency" not in (state2.get("pending_checks") or {})


@pytest.mark.asyncio
async def test_a_real_answer_is_taken_as_before():
    state, reply = await _turn(_after_first_question(), "no, it stopped after I closed the valve")
    assert state["urgency"] == "medium"
    assert "Where in your home is it" in reply or "Which room is it in" in reply
    assert not reply.startswith("Yes, I'll") and "Quick check" not in reply


@pytest.mark.asyncio
async def test_room_and_time_in_the_first_message_are_not_asked_again():
    st = _after_first_question(messages=[HumanMessage(content="my kitchen sink has been leaking since yesterday")])
    state, reply = await _turn(st, "yes still dripping")
    assert state["issue_location"] == "kitchen" and state["issue_since"] == "since yesterday"
    assert "let themselves in" in reply and "Where" not in reply


@pytest.mark.asyncio
async def test_location_not_answered_is_not_given_and_not_asked_again():
    """Where/since are details, not priority questions: one try, then "not given" (never "ok")."""
    st = _after_first_question(urgency="high", last_asked_slot="issue_location",
                               missing_slots=["issue_location", "issue_since", "permission_to_enter", "pets_present"])
    state, reply = await _turn(st, "ok")
    assert state["issue_location"] == "not given"
    assert "Where" not in reply and "Which room" not in reply


def test_ticket_description_has_where_and_since():
    from app.core_workflows.maintenance.nodes.request_builder_node import _description
    assert _description({"issue_description": "sink leaking", "issue_location": "kitchen",
                         "issue_since": "since yesterday"}) == "sink leaking (Location: kitchen; Started: since yesterday)"
    assert _description({"issue_description": "sink leaking", "issue_location": "not given"}) == "sink leaking"


@pytest.mark.asyncio
async def test_direct_request_on_the_first_message_keeps_the_sorry_line():
    st = {**KNOWN, "messages": [HumanMessage(content="my sink is leaking, please send a plumber")],
          "issue_category": "plumbing", "issue_description": "sink leaking",
          "missing_slots": ["urgency", "permission_to_enter", "pets_present"]}
    reply = (await validation_node(st))["final_response"]
    assert "leak" in reply.split(".")[0].lower()                      # sorry-to-hear line first
    assert "Yes, I'll put in a request for a plumber. Quick question first: is it still leaking right now?" in reply


@pytest.mark.asyncio
async def test_direct_request_mid_intake_is_acknowledged():
    st = {**KNOWN, "messages": [HumanMessage(content="my sink is leaking"), HumanMessage(content="yes, can you send someone?")],
          "issue_category": "plumbing", "issue_description": "sink leaking", "urgency": "high",
          "issue_location": "bathroom", "issue_since": "today",
          "missing_slots": ["permission_to_enter", "pets_present"], "last_asked_slot": "urgency"}
    reply = (await validation_node(st))["final_response"]
    assert reply.startswith("Yes, I'll put in a request for a plumber. Quick question first: ")
    assert "let themselves in?" in reply and "Thanks." not in reply
