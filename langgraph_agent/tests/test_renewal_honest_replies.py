"""P4-2: renewal replies state only what really happened. "Your property manager
has been notified" only when a manager_notifications row was created; anything
not recorded (no tenant, no lease, a failed write, still unclear) is escalated
to a person and the tenant is told so. Subgraph on MemorySaver, writes faked."""
import importlib
from types import SimpleNamespace

import pytest
from langgraph.checkpoint.memory import MemorySaver

import app.department_nodes as dn
from app.core_workflows.rent_renewal.graph import build_rent_renewal_graph
from app.escalations import RENEWAL_HANDOFF

icn = importlib.import_module("app.core_workflows.rent_renewal.nodes.intent_classification_node")
notif = importlib.import_module("app.core_workflows.rent_renewal.renewal_intent.notifications")

LEASE = {"lease_id": "L-TEST-01", "tenant_id": "T-TEST-01", "property_id": "P-TEST-01",
         "lease_end_date": "2027-01-31", "monthly_rent": 55000.0, "property_address": "1 Test Street, Lahore"}
KNOWN = {"status": "known", "user_id": "T-TEST-01", "name": "Test Tenant One", "unit_id": "U-TEST-01"}
NOTIFIED = "property manager has been notified"


def _req(text):
    return SimpleNamespace(raw_text=text, user_id="923710151072", channel="whatsapp", channel_metadata={})


class World:
    def __init__(self, monkeypatch):
        self.graph = build_rent_renewal_graph(checkpointer=MemorySaver())
        self.lease = dict(LEASE)
        self.lease_error = None
        self.intent_fails = False
        self.notif_fails = False
        self.intents, self.notifications, self.classified = [], [], []
        self.answers = []

        async def get_graph():
            return self.graph

        async def load(tenant_id):
            if self.lease_error:
                raise RuntimeError(self.lease_error)
            return self.lease

        async def record(**kw):
            if self.intent_fails:
                raise RuntimeError("db down")
            self.intents.append(kw)
            return len(self.intents)

        async def create(**kw):
            if self.notif_fails:
                raise RuntimeError("db down")
            self.notifications.append(kw)
            return 500 + len(self.notifications)

        async def classify(text, ctx):
            self.classified.append(text)
            return SimpleNamespace(intent=self.answers.pop(0), confidence=0.9, reasoning="t",
                                   requested_term_months=None, proposed_rent=None)

        monkeypatch.setattr(dn, "_get_rent_renewal_graph", get_graph)
        monkeypatch.setattr(dn, "load_active_lease", load)
        monkeypatch.setattr(icn, "record_renewal_intent", record)
        monkeypatch.setattr(icn, "classify_renewal_intent", classify)
        monkeypatch.setattr(notif.repository, "create_manager_notification", create)
        async def _none(*a, **k):
            return None

        async def _true(*a, **k):
            return True

        async def _logged(*a, **k):
            return "LOGGED_ONLY"

        monkeypatch.setattr(notif.repository, "get_open_manager_notification", _none)
        monkeypatch.setattr(notif.repository, "merge_manager_notification", _true)
        monkeypatch.setattr(notif, "_alert_team", _logged)

    async def turn(self, text, intent=None, profile=KNOWN, prev=None, thread="t"):
        if intent:
            self.answers.append(intent)
        state = {"request": _req(text), "user_profile": profile}
        if prev:
            state["department_result"] = prev
        return await dn.run_rent_renewal(state, {"configurable": {"thread_id": thread}})


@pytest.fixture
def world(monkeypatch):
    return World(monkeypatch)


def _handoff(out, key):
    assert out["escalation"]["reason"] == RENEWAL_HANDOFF
    assert out["escalation"]["details"]["handoff"] == key
    assert NOTIFIED not in out["final_response"]
    assert "passed" in out["final_response"] or "asked a member" in out["final_response"]
    assert out["active_department"] is None


@pytest.mark.asyncio
async def test_yes_with_notification_says_notified(world):
    out = await world.turn("yes I want to renew", "YES")
    assert NOTIFIED in out["final_response"]
    assert "31 January 2027" in out["final_response"]
    assert out.get("escalation") is None
    assert len(world.notifications) == 1


@pytest.mark.asyncio
async def test_negotiation_with_notification_says_notified_and_terms(world):
    out = await world.turn("can you lower the rent?", "NEGOTIATION")
    assert NOTIFIED in out["final_response"]
    assert "discuss the renewal terms" in out["final_response"]
    assert world.notifications[0]["notification_type"] == "RENEWAL_NEGOTIATION"


@pytest.mark.asyncio
async def test_yes_when_the_notification_write_fails_escalates(world):
    world.notif_fails = True
    out = await world.turn("yes renew please", "YES")
    _handoff(out, "not_recorded")
    assert out["escalation"]["details"]["lease_id"] == "L-TEST-01"


@pytest.mark.asyncio
async def test_no_is_recorded_and_acknowledged(world):
    out = await world.turn("no, we are moving out", "NO")
    assert "I've recorded that you don't plan to renew" in out["final_response"]
    assert out.get("escalation") is None
    assert world.intents[0]["intent"] == "NO"
    assert world.notifications == []


@pytest.mark.asyncio
async def test_no_when_the_intent_write_fails_escalates(world):
    world.intent_fails = True
    out = await world.turn("no thanks", "NO")
    _handoff(out, "not_recorded")
    assert "recorded that you don't plan" not in out["final_response"]


@pytest.mark.asyncio
async def test_unclear_asks_then_hands_off_on_the_second_unclear(world):
    out1 = await world.turn("hmm what about my flat", "UNCLEAR", thread="u")
    assert "Would you like to renew it?" in out1["final_response"]
    assert out1["active_department"] == "rent_renewal"
    assert out1.get("escalation") is None
    out2 = await world.turn("maybe, not sure", "UNCLEAR", prev=out1["department_result"], thread="u")
    _handoff(out2, "still_unclear")


@pytest.mark.asyncio
async def test_unclear_then_yes_notifies(world):
    out1 = await world.turn("about my lease", "UNCLEAR", thread="uy")
    out2 = await world.turn("yes renew", "YES", prev=out1["department_result"], thread="uy")
    assert NOTIFIED in out2["final_response"]
    assert world.classified == ["about my lease", "yes renew"]


@pytest.mark.asyncio
async def test_unknown_sender_is_handed_off_without_running_the_workflow(world):
    out = await world.turn("I want to renew my lease", profile={"status": "unknown"})
    _handoff(out, "unknown_sender")
    assert world.classified == [] and world.intents == []


@pytest.mark.asyncio
async def test_tenant_without_a_lease_is_handed_off(world):
    world.lease = None
    out = await world.turn("I want to renew my lease")
    _handoff(out, "no_lease")
    assert "couldn't find an active lease" in out["final_response"]


@pytest.mark.asyncio
async def test_lease_lookup_failure_is_handed_off(world):
    world.lease_error = "connection refused"
    out = await world.turn("renew my lease please")
    _handoff(out, "lease_unavailable")


@pytest.mark.asyncio
async def test_second_yes_updates_the_open_request(world, monkeypatch):
    async def open_row(lease_id):
        return {"notification_id": 77, "notification_type": "RENEWAL_INTENT_YES", "details": {"messages": []}}

    monkeypatch.setattr(notif.repository, "get_open_manager_notification", open_row)
    out = await world.turn("yes, renew please", "YES")
    assert world.notifications == []  # no duplicate request
    assert "added this to your open renewal request" in out["final_response"]
    assert NOTIFIED in out["final_response"]


@pytest.mark.asyncio
async def test_the_request_records_the_tenants_channel(world):
    await world.turn("yes", "YES")
    details = world.notifications[0]["details"]
    assert details["reply_channel"] == "whatsapp" and details["reply_contact"] == "923710151072"
