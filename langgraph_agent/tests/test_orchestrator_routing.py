"""
Layer 2 orchestrator routing: deterministic keyword safety nets must work
both after the LLM and when the LLM is unavailable (bad key / outage), and the
rent_renewal / rent_reminder departments must be reachable.
"""
import json
import os
import sys
from types import SimpleNamespace

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import app.orchestrator.nodes as on
from app.department_nodes import department_router


def _state(text):
    return {"request": SimpleNamespace(raw_text=text, user_id="+923001234567", channel="terminal",
                                       channel_metadata={}),
            "user_profile": {"status": "known", "user_id": "T-1", "role": "tenant"}}


class FailingLLM:
    async def ainvoke(self, prompt):
        raise RuntimeError("Error code: 401 - Invalid API Key")


def _llm_returning(intent, urgency="medium"):
    class FakeLLM:
        async def ainvoke(self, prompt):
            return SimpleNamespace(content=json.dumps({"intent": intent, "urgency": urgency, "entities": {}}))
    return FakeLLM()


@pytest.mark.asyncio
@pytest.mark.parametrize("text,intent,urgency", [
    ("Kitchen mein gas ki boo aa rahi hai, jaldi kisi ko bhejo", "maintenance", "emergency"),
    ("I smell gas in my apartment, it's very strong", "maintenance", "emergency"),
    ("Mere bathroom ka nalka toot gaya hai, pani bahar aa raha hai", "maintenance", "medium"),
    ("My lease ends next month, I want to renew it for another year", "rent_renewal", "medium"),
    ("I got a reminder that my rent is overdue, I will pay on Friday", "rent_reminder", "medium"),
    ("What is your pet policy?", "faq", "medium"),
])
async def test_fallback_when_llm_down(monkeypatch, text, intent, urgency):
    monkeypatch.setattr(on, "get_llm", lambda: FailingLLM())
    out = await on.classify_and_extract_node(_state(text))
    assert (out["intent"], out["urgency"]) == (intent, urgency)


@pytest.mark.asyncio
@pytest.mark.parametrize("text,llm_intent,expected", [
    ("I smell gas in my apartment", "general", "maintenance"),           # emergency forces maintenance
    ("My lease ends next month, I want to renew it", "leasing", "rent_renewal"),
    ("I got a reminder that my rent is overdue, I will pay on Friday", "billing", "rent_reminder"),
    ("How do I pay my rent online?", "billing", "billing"),               # plain payment question stays FAQ
    ("My lease ends next month, I want to renew it", "rent_renewal", "rent_renewal"),
])
async def test_keyword_overrides_after_llm(monkeypatch, text, llm_intent, expected):
    monkeypatch.setattr(on, "get_llm", lambda: _llm_returning(llm_intent))
    out = await on.classify_and_extract_node(_state(text))
    assert out["intent"] == expected


@pytest.mark.asyncio
@pytest.mark.parametrize("intent,department", [
    ("rent_renewal", "rent_renewal"),
    ("rent_reminder", "rent_reminder"),
    ("maintenance", "maintenance"),
    ("faq", "faq"),
])
async def test_rules_engine_and_router_reach_departments(intent, department):
    state = {**_state("x"), "intent": intent, "urgency": "medium", "entities": {}}
    rules = await on.rules_engine_node(state)
    cmd = department_router({**state, **rules})
    assert cmd.goto == department
