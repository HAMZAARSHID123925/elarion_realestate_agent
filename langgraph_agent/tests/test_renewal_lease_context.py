"""P4-1 (H4, renewal): run_rent_renewal loads the tenant's active lease from Neon
before the subgraph, so renewal_intents and manager_notifications are written.
Subgraph on MemorySaver; the DB writes are captured, nothing is sent."""
import importlib
import os
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from langgraph.checkpoint.memory import MemorySaver

import app.department_nodes as dn
from app.core_workflows.rent_renewal import lease_context
from app.core_workflows.rent_renewal.graph import build_rent_renewal_graph

icn = importlib.import_module("app.core_workflows.rent_renewal.nodes.intent_classification_node")
notif = importlib.import_module("app.core_workflows.rent_renewal.renewal_intent.notifications")

END = (date.today() + timedelta(days=51)).isoformat()
LEASE = {
    "lease_id": "L-TEST-01", "tenant_id": "T-TEST-01", "property_id": "P-TEST-01", "unit_id": "U-TEST-01",
    "lease_start_date": "2026-02-01", "lease_end_date": END, "monthly_rent": 55000.0,
    "property_address": "1 Test Street, Lahore", "tenant_contact": "+923710151072",
}


def _request(text, channel="whatsapp", user_id="923710151072"):
    return SimpleNamespace(raw_text=text, user_id=user_id, channel=channel, channel_metadata={})


def _profile():
    return {"status": "known", "user_id": "T-TEST-01", "name": "Test Tenant One", "unit_id": "U-TEST-01",
            "property_id": "P-TEST-01"}


@pytest.fixture
def wired(monkeypatch):
    graph = build_rent_renewal_graph(checkpointer=MemorySaver())
    writes = {"intents": [], "notifications": [], "lease_loads": []}

    async def get_graph():
        return graph

    async def fake_load(tenant_id):
        writes["lease_loads"].append(tenant_id)
        return dict(LEASE)

    async def fake_record(**kw):
        writes["intents"].append(kw)
        return len(writes["intents"])

    async def fake_create(**kw):
        writes["notifications"].append(kw)
        return 900 + len(writes["notifications"])

    monkeypatch.setattr(dn, "_get_rent_renewal_graph", get_graph)
    monkeypatch.setattr(dn, "load_active_lease", fake_load)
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
    return writes


def _classify(intent):
    async def fake(text, ctx):
        return SimpleNamespace(intent=intent, confidence=0.95, reasoning="test",
                               requested_term_months=None, proposed_rent=None)
    return fake


@pytest.mark.asyncio
async def test_yes_writes_intent_and_manager_notification_for_the_real_lease(wired, monkeypatch):
    monkeypatch.setattr(icn, "classify_renewal_intent", _classify("YES"))
    state = {"request": _request("yes I want to renew"), "user_profile": _profile()}
    out = await dn.run_rent_renewal(state, {"configurable": {"thread_id": "p41-yes"}})

    assert wired["lease_loads"] == ["T-TEST-01"]
    assert len(wired["intents"]) == 1
    rec = wired["intents"][0]
    assert rec["lease_id"] == "L-TEST-01" and rec["tenant_id"] == "T-TEST-01" and rec["intent"] == "YES"
    assert len(wired["notifications"]) == 1
    n = wired["notifications"][0]
    assert n["lease_id"] == "L-TEST-01" and n["property_id"] == "P-TEST-01"
    assert n["details"]["current_monthly_rent"] == 55000.0
    assert n["details"]["lease_end_date"] == END
    assert out["active_department"] is None


@pytest.mark.asyncio
async def test_no_records_the_intent_against_the_lease(wired, monkeypatch):
    monkeypatch.setattr(icn, "classify_renewal_intent", _classify("NO"))
    state = {"request": _request("no, I'll move out"), "user_profile": _profile()}
    await dn.run_rent_renewal(state, {"configurable": {"thread_id": "p41-no"}})
    assert [i["intent"] for i in wired["intents"]] == ["NO"]
    assert wired["intents"][0]["lease_id"] == "L-TEST-01"
    assert wired["notifications"] == []


@pytest.mark.asyncio
async def test_old_notification_id_in_the_checkpoint_does_not_leak(wired, monkeypatch):
    """A finished YES conversation leaves manager_notification_id in the thread's
    checkpoint; a later NO on the same thread must not inherit it."""
    config = {"configurable": {"thread_id": "p41-leak"}}
    monkeypatch.setattr(icn, "classify_renewal_intent", _classify("YES"))
    await dn.run_rent_renewal({"request": _request("yes"), "user_profile": _profile()}, config)
    monkeypatch.setattr(icn, "classify_renewal_intent", _classify("NO"))
    graph = await dn._get_rent_renewal_graph()
    await dn.run_rent_renewal({"request": _request("actually no"), "user_profile": _profile()}, config)
    values = (await graph.aget_state(config)).values
    assert values["renewal_status"] == "TENANT_DECLINED"
    assert values.get("manager_notification_id") is None


def test_lease_state_from_row():
    row = {"lease_id": "L-1", "tenant_id": "T-1", "property_id": "P-1", "unit_id": "U-1",
           "lease_start_date": date(2026, 2, 1), "lease_end_date": date(2027, 1, 31),
           "monthly_rent": 55000, "property_address": None, "property_title": "Tower", "tenant_contact": "+92300"}
    s = lease_context.lease_state(row)
    assert s["lease_end_date"] == "2027-01-31" and s["monthly_rent"] == 55000.0
    assert s["property_address"] == "Tower"
    assert lease_context.nice_date("2027-01-31") == "31 January 2027"


needs_dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1" or not os.environ.get("DATABASE_URL"),
                               reason="needs the Neon dev branch (.env.test)")


@needs_dev
@pytest.mark.asyncio
async def test_load_active_lease_reads_the_dev_branch():
    """Read-only: T-TEST-01's lease on the dev branch."""
    lease = await lease_context.load_active_lease("T-TEST-01")
    assert lease["lease_id"] == "L-TEST-01" and lease["property_id"] == "P-TEST-01"
    assert lease["monthly_rent"] > 0 and lease["lease_end_date"]
    assert await lease_context.load_active_lease("T-DOES-NOT-EXIST") is None
