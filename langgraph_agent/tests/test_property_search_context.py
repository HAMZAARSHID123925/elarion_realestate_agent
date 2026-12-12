"""P6-6 (N1): a property search keeps its context across turns (city -> type ->
budget), resumes before the orchestrator, lets emergencies through, and shows
prices in the listing's own currency from the company's Neon listings."""
import asyncio
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import app.department_nodes as dn
from app.core_workflows.faq.nodes import collect_property_slots_node as slots
from app.core_workflows.faq.nodes import clarify_node as clarify


def test_short_answers_fill_the_asked_slot():
    assert slots._fallbacks("Austin", "location", {}) == {"location": "Austin"}
    assert slots._fallbacks("a house please", "property_type", {}) == {"property_type": "house"}
    assert slots._fallbacks("2k", "budget", {}) == {"budget": "2k"}
    assert slots._fallbacks("doesn't matter", "budget", {}) == {"budget": "any"}
    assert slots._fallbacks("2", "location", {}) == {}          # not a place
    assert slots._fallbacks("yes", "location", {}) == {}
    assert slots._fallbacks("2000", None, {}) == {}             # a bare number with no question asked is not a budget


def test_questions_use_the_company_cities_and_currency():
    q = clarify.field_question("location", {"available_cities": ["Austin", "Round Rock", "Pflugerville"]})
    assert q.endswith("We currently have listings in Austin, Round Rock and Pflugerville.")
    assert clarify.field_question("budget", {"currency": "USD"}) == "What's your maximum budget per month (in USD)?"
    assert clarify.field_question("budget", {"currency": "PKR", "property_filters": {"listing_type": "sale"}}) == \
        "What's your maximum budget (in PKR)?"


def _ps(open_, hours_ago=0.1, pending="budget"):
    at = (datetime.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()
    return {"faq_turn": True, "user_query": "x", "property_search": {
        "filters": {"location": "Austin", "property_type": "house"}, "open": open_, "pending": pending,
        "question": "What's your maximum budget per month (in USD)?", "at": at}}


def test_search_is_carried_only_while_recent_and_resumed_only_while_open():
    st = {"department_result": _ps(True), "active_department": "faq"}
    assert dn.search_inputs(st) == {"property_filters": {"location": "Austin", "property_type": "house"},
                                    "continuing_search": True, "pending_field": "budget"}
    # finished search: filters kept for a refinement, but nothing is "being answered"
    assert dn.search_inputs({"department_result": _ps(False), "active_department": None}) == \
        {"property_filters": {"location": "Austin", "property_type": "house"}}
    assert dn.search_inputs({"department_result": _ps(True, hours_ago=13), "active_department": "faq"}) == {}
    assert dn.search_inputs({"department_result": {"renewal_status": "X"}}) == {}


def test_side_question_keeps_the_search_open():
    st = {"department_result": _ps(True), "active_department": "faq"}
    kept = dn.next_search(st, {"intent": "KNOWLEDGE", "property_filters": {"location": "Austin"}})
    assert kept["open"] is True and kept["pending"] == "budget"
    done = dn.next_search(st, {"intent": "PROPERTY", "property_filters": {"location": "Austin", "property_type": "house",
                                                                       "budget": "3k", "budget_value": 3000.0},
                               "missing_property_fields": []})
    assert done["open"] is False and done["question"] is None


def test_entry_router_resumes_an_open_search_but_not_an_emergency():
    from app.orchestrator.schemas import UnifiedRequest
    from app.pipeline import entry_router

    def st(text):
        return {"active_department": "faq", "request": UnifiedRequest(channel="whatsapp", user_id="u", raw_text=text)}
    assert entry_router(st("Austin")) == "faq"
    assert entry_router(st("what is the pet policy?")) == "faq"   # answered inside the search, search stays open
    assert entry_router(st("there's a gas leak in my kitchen!")) == "orchestrator"


def test_topic_check_keeps_a_policy_question_inside_the_search():
    from app.topic_switch import classify_against_workflow
    d = asyncio.run(classify_against_workflow("faq", "Which city?", "what is the pet policy?"))
    assert d.switch is False
    assert asyncio.run(classify_against_workflow("faq", "Which city?", "fire in the building")).switch is True


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
def test_three_turn_search_on_dev_in_dollars():
    from app.orchestrator.schemas import UnifiedRequest
    thread = f"pytest-n1-{uuid.uuid4().hex[:8]}"
    state = {"active_department": None, "department_result": None, "user_profile": None}

    async def turn(text):
        req = UnifiedRequest(channel="dashboard", user_id=thread, raw_text=text,
                             channel_metadata={"company_id": "C-DEMO-US", "session_id": thread})
        out = await dn.run_faq({**state, "request": req}, {"configurable": {"thread_id": thread}})
        state.update(active_department=out["active_department"], department_result=out["department_result"])
        return out

    async def conversation():
        import app.checkpointer as cp
        dn._faq_graph, cp._saver, cp._pool = None, None, None  # the shared checkpointer belongs to one event loop
        return [await turn(t) for t in ("I'm looking for a place to rent", "Austin", "a house", "under $3,000")]

    a, b, c, d = asyncio.run(conversation())
    assert a["active_department"] == "faq" and "Austin" in a["final_response"]   # asks the city, names ours
    assert b["active_department"] == "faq" and "type of property" in b["final_response"]
    assert c["active_department"] == "faq" and "(in USD)" in c["final_response"]
    text = d["final_response"]
    assert d["active_department"] is None, text
    assert "SAMPLE 3-Bed House, Crestview" in text and "$2,895/month" in text and "lakh" not in text.lower()
    assert "SAMPLE 4-Bed House" not in text   # $3,600 is over budget
    assert d["department_result"]["property_search"]["filters"]["budget_value"] == 3000.0
