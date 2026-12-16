"""Regression scenario: the live WhatsApp test of 16 Dec 2026 (+923710151072, T-TEST-01).

  1. "yaa i how some questions about policy"
       before: searched the documents, nothing found, hand-off + escalation #22
       now:    "Sure, go ahead. What would you like to know about our policies?" (no search, no escalation)  P11-12
  2. "no i  have some maintenance issue ,, my shink is leaking"
       before/now: sorry + "Is it still leaking right now?" + the valve tip (good); now also a correction:
       a hand-off from turn 1 would be closed                                                         P11-13
  3. "okay i need a technician ,  can you confirm it for me  ?"
       before: "Thanks. If you're out when the technician comes, is it OK for them to let themselves in?"
               (request ignored, urgency silently "medium")
       now:    "Yes, I'll put in a request for a plumber. Quick question first: is it still leaking right
               now? And where in your home is it: kitchen, bathroom, somewhere else?"         P11-14/15/16
The turns run in order through the real FAQ wrapper and maintenance nodes; LLM calls are stubbed."""
import importlib
import json
from types import SimpleNamespace

import pytest
from langchain_core.messages import HumanMessage

import app.department_nodes as dn
from app import intent_correction
from app.core_workflows.maintenance.nodes.validation_node import validation_node
from app.orchestrator.schemas import UnifiedRequest

icn = importlib.import_module("app.core_workflows.maintenance.nodes.issue_collection_node")

T1 = "yaa i how some questions about policy"
T2 = "no i  have some maintenance issue ,, my shink is leaking"
T3 = "okay i need a technician ,  can you confirm it for me  ?"
KNOWN = {"tenant_identity": "Test Tenant One", "property_unit": "U-TEST-01", "db_tenant_id": "T-TEST-01",
         "db_unit_id": "U-TEST-01", "user_id": "923710151072", "channel": "whatsapp"}


@pytest.fixture
def stubs(monkeypatch):
    calls = {"faq_graph": 0}

    class Graph:
        async def ainvoke(self, *a, **k):
            calls["faq_graph"] += 1
            return {"escalate": True, "coverage": "no_documents", "final_response": "handed off"}

    async def get_graph():
        return Graph()

    class L:   # maintenance extraction LLM: plays the category/description it would extract
        async def ainvoke(self, prompt):
            return SimpleNamespace(content=json.dumps({"issue_category": "plumbing", "issue_description": "sink is leaking"}))
    monkeypatch.setattr(dn, "_get_faq_graph", get_graph)
    monkeypatch.setattr(icn, "get_llm", lambda: L())
    return calls


async def _maintenance_turn(state, text):
    state = {**state, "messages": state.get("messages", []) + [HumanMessage(content=text)]}
    state.update(await icn.issue_collection_node(state))
    out = await validation_node(state)
    state.update(out)
    return state, out.get("final_response")


@pytest.mark.asyncio
async def test_live_whatsapp_16dec_three_turns(stubs):
    # turn 1: topic only -> open question, nothing searched, nothing escalated
    req = UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text=T1, channel_metadata={})
    t1 = await dn.run_faq({"request": req}, {})
    assert t1["final_response"] == "Sure, go ahead. What would you like to know about our policies?"
    assert t1["escalation"] is None and stubs["faq_graph"] == 0

    # turn 2: a correction ("no, ...") to a different workflow; the leak reply asks the key question
    assert intent_correction.is_correction(T2)
    state, r2 = await _maintenance_turn(KNOWN, T2)
    assert "sorry to hear about the leak" in r2.lower() or "let's get the leak sorted" in r2.lower()
    assert "Is it still leaking right now?" in r2 and "valve" in r2 and r2.count("?") == 1
    assert "until the technician gets there" in r2       # wording noted for a later fix, kept here on purpose
    assert state["last_asked_slot"] == "urgency"

    # turn 3: direct request acknowledged; the skipped key question asked again with the next one (max 2)
    state, r3 = await _maintenance_turn(state, T3)
    assert r3 == ("Yes, I'll put in a request for a plumber. Quick question first: is it still leaking right now? "
                  "And where in your home is it: kitchen, bathroom, somewhere else?")
    assert not state.get("urgency") and r3.count("?") == 2
