"""
Tests for the Layer-3 department wrappers in app/department_nodes.py:
  - run_rent_renewal returns the subgraph's real reply and carries renewal
    state across turns (multi-turn clarification -> confirmation).
  - run_rent_reminder returns a reply generated from the subgraph result.
No network, no database: classifier is mocked, graphs use MemorySaver.
"""
import os
import sys
from types import SimpleNamespace

import pytest
from langgraph.checkpoint.memory import MemorySaver

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import app.department_nodes as dn
import importlib
# nodes/__init__.py re-exports the function under the module's name, so
# resolve the module object explicitly.
icn = importlib.import_module("app.core_workflows.rent_renewal.nodes.intent_classification_node")
from app.core_workflows.rent_renewal.graph import build_rent_renewal_graph
from app.core_workflows.rent_reminder.graph import build_rent_reminder_graph


def _request(text, user_id="+923001234567"):
    return SimpleNamespace(raw_text=text, user_id=user_id, channel_metadata={})


def _intent(intent):
    return SimpleNamespace(intent=intent, confidence=0.9, reasoning="test",
                           requested_term_months=None, proposed_rent=None)


@pytest.fixture
def renewal_graph(monkeypatch):
    graph = build_rent_renewal_graph(checkpointer=MemorySaver())

    async def get_graph():
        return graph

    monkeypatch.setattr(dn, "_get_rent_renewal_graph", get_graph)

    async def fake_lease(tenant_id):
        return {"lease_id": "L-1", "tenant_id": tenant_id, "property_id": "P-1",
                "lease_end_date": "2027-01-31", "monthly_rent": 50000.0, "property_address": "1 Test Street"}

    async def fake_record(**kw):
        return 1

    async def fake_create(**kw):
        return 7

    notif = importlib.import_module("app.core_workflows.rent_renewal.renewal_intent.notifications")
    monkeypatch.setattr(dn, "load_active_lease", fake_lease)
    monkeypatch.setattr(icn, "record_renewal_intent", fake_record)
    monkeypatch.setattr(notif.repository, "create_manager_notification", fake_create)
    async def _none(*a, **k):
        return None

    async def _true(*a, **k):
        return True

    async def _logged(*a, **k):
        return "LOGGED_ONLY"

    monkeypatch.setattr(notif.repository, "get_open_manager_notification", _none)
    monkeypatch.setattr(notif.repository, "merge_manager_notification", _true)
    monkeypatch.setattr(notif, "_alert_team", _logged)
    return graph


@pytest.mark.asyncio
async def test_rent_renewal_multi_turn(renewal_graph, monkeypatch):
    seen = []
    answers = iter(["UNCLEAR", "YES"])

    async def fake_classify(text, ctx):
        seen.append(text)
        return _intent(next(answers))

    monkeypatch.setattr(icn, "classify_renewal_intent", fake_classify)
    config = {"configurable": {"thread_id": "t-renewal"}}

    # Turn 1: ambiguous -> subgraph asks a clarification question
    state = {"request": _request("hmm not sure about my lease"),
             "user_profile": {"status": "known", "user_id": "T-1", "name": "Ali"}}
    out1 = await dn.run_rent_renewal(state, config)
    assert out1["active_department"] == "rent_renewal"
    assert out1["final_response"]
    assert "Our team will present your options shortly" not in out1["final_response"]
    assert out1["department_result"]["renewal_status"] == "CLARIFICATION_REQUIRED"

    # Turn 2: state carried over; classifier must see the NEW text
    state2 = {**state, "request": _request("yes I want to renew for a year"),
              "department_result": out1["department_result"]}
    out2 = await dn.run_rent_renewal(state2, config)
    assert seen == ["hmm not sure about my lease", "yes I want to renew for a year"]
    assert "property manager" in out2["final_response"]
    assert out2["active_department"] is None  # complete
    assert out2["department_result"] is None


@pytest.mark.asyncio
async def test_rent_renewal_ignores_other_department_result(renewal_graph, monkeypatch):
    async def fake_classify(text, ctx):
        return _intent("NO")

    monkeypatch.setattr(icn, "classify_renewal_intent", fake_classify)
    state = {"request": _request("no I will move out"),
             "user_profile": {"status": "known", "user_id": "T-1", "name": "Ali"},
             "department_result": {"renewal_status": "COMPLETED", "messages": ["stale faq msg"]}}
    out = await dn.run_rent_renewal(state, {"configurable": {"thread_id": "t-2"}})
    assert "don't plan to renew" in out["final_response"]  # decline_node, not a stale result
    assert out.get("escalation") is None


@pytest.fixture
def reminder_graph(monkeypatch):
    import app.core_workflows.rent_reminder.nodes as rr_nodes
    import app.core_workflows.rent_reminder.notifications as rr_notif
    db_writes, sent = [], []
    monkeypatch.setattr(rr_nodes, "update_tenant_reminder_status", lambda **kw: db_writes.append(kw))

    async def fake_dispatch(recipient, subject, body, channel="email"):
        sent.append(recipient)
        return {"success": True, "status": "MOCKED", "channel": channel, "recipient": recipient}

    monkeypatch.setattr(rr_notif, "dispatch_reminder", fake_dispatch)
    graph = build_rent_reminder_graph(checkpointer=MemorySaver())

    async def get_graph():
        return graph

    monkeypatch.setattr(dn, "_get_rent_reminder_graph", get_graph)
    return SimpleNamespace(db_writes=db_writes, sent=sent)


@pytest.mark.asyncio
async def test_rent_reminder_reply_generated_from_result(reminder_graph, monkeypatch):
    from datetime import date
    tenant = {
        "tenant_id": "T-101", "tenant_name": "Ali", "tenant_phone": "+923001234567",
        "property_address": "Unit 1", "rent_amount": 45000.0, "rent_due_date": date.today().isoformat(),
        "payment_status": "overdue",
    }
    monkeypatch.setattr(dn, "get_tenant_by_contact", lambda contact: tenant)
    out = await dn.run_rent_reminder({"request": _request("I will pay friday")},
                                     {"configurable": {"thread_id": "t-rr"}})
    assert out["final_response"] != "Your rent reminder inquiry has been processed."
    assert "45,000.00" in out["final_response"]
    assert reminder_graph.sent == []  # replied in chat, no duplicate WhatsApp


@pytest.mark.asyncio
async def test_rent_reminder_unknown_tenant(reminder_graph, monkeypatch):
    monkeypatch.setattr(dn, "get_tenant_by_contact", lambda contact: None)
    out = await dn.run_rent_reminder({"request": _request("rent?")}, {"configurable": {"thread_id": "t-u"}})
    assert "find a rent account" in out["final_response"]
