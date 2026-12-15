"""
Tests for the approvals queue:
  * app/approvals.py  -- finds maintenance runs paused at human_approval_node and
    resumes them with Command(resume=...);
  * app/api/routers/approvals.py -- GET /api/v1/approvals (paused runs + open
    escalations), the two decision endpoints, and the audit feed.

The service tests run the real human_approval_node inside a subgraph that a parent
node invokes, the same nesting app/pipeline.py uses, on an in-memory checkpointer.
Nothing here touches the database.
"""
import asyncio
import os
import sys
from typing import Any, Dict, Optional, TypedDict

# Same convention as the other tests: langgraph_agent/ and the repo root (database/).
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from app.approvals import (
    ApprovalInProgress,
    ApprovalNotPending,
    MaintenanceApprovalService,
    conversation_id_for,
    is_vendor_approval,
    split_thread_id,
)
from app.core_workflows.maintenance.nodes.human_approval_node import human_approval_node


# ─── A small pipeline with the real approval node ──────────────────────────────

class SubState(TypedDict, total=False):
    created_ticket_id: str
    ticket_payload: Dict[str, Any]
    vendor_candidate: Dict[str, Any]
    assignment_strategy_used: str
    assignment_status: str
    human_approval_status: str
    final_response: str


class ParentState(TypedDict, total=False):
    text: str
    ask: str  # "vendor" -> maintenance approval, "other" -> unrelated interrupt
    final_response: Optional[str]


async def assignment(state: SubState):
    return {"final_response": f"{state['created_ticket_id']}:{state.get('human_approval_status')}"}


def build_pipeline(saver):
    sub = StateGraph(SubState)
    sub.add_node("human_approval", human_approval_node)
    sub.add_node("vendor_assignment", assignment)
    sub.add_edge(START, "human_approval")
    sub.add_edge("human_approval", "vendor_assignment")
    sub.add_edge("vendor_assignment", END)
    maintenance = sub.compile(checkpointer=saver)

    async def run_maintenance(state: ParentState, config):
        if state.get("ask") == "other":
            answer = interrupt({"question": "unrelated pause"})
            return {"final_response": f"other:{answer}"}
        r = await maintenance.ainvoke({
            "created_ticket_id": "TICK-1",
            "ticket_payload": {"unit_id": "U-4B", "category": "plumbing", "description": "Sink leak", "urgency": "high"},
            "vendor_candidate": {"vendor_id": "V-100", "name": "RapidFix"},
            "assignment_strategy_used": "contracted",
        }, config)
        return {"final_response": r.get("final_response")}

    parent = StateGraph(ParentState)
    parent.add_node("maintenance", run_maintenance)
    parent.add_edge(START, "maintenance")
    parent.add_edge("maintenance", END)
    return parent.compile(checkpointer=saver)


def threads_of(saver):
    async def lister():
        return sorted(saver.storage.keys())  # InMemorySaver.storage: thread_id -> namespaces
    return lister


async def make_service(*threads, ask="vendor"):
    saver = InMemorySaver()
    graph = build_pipeline(saver)
    for t in threads:
        await graph.ainvoke({"text": "hi", "ask": ask}, {"configurable": {"thread_id": t}})

    async def getter():
        return graph

    return MaintenanceApprovalService(graph_getter=getter, thread_lister=threads_of(saver)), graph, saver


# ─── helpers ───────────────────────────────────────────────────────────────────

def test_split_thread_id_and_conversation_id():
    assert split_thread_id("whatsapp:+923001234567") == ("whatsapp", "+923001234567")
    assert split_thread_id("email:a:b@example.com") == ("email", "a:b@example.com")
    assert split_thread_id("loner") == (None, "loner")
    # Must match pipeline.handle_request's id scheme so decisions land in the right transcript.
    assert conversation_id_for("WhatsApp", " +923001234567 ") == conversation_id_for("whatsapp", "+923001234567")
    assert conversation_id_for("whatsapp", "x").startswith("TF-")


def test_is_vendor_approval():
    assert is_vendor_approval({"ticket_id": "T", "proposed_vendor": {}})
    assert not is_vendor_approval({"question": "x"})
    assert not is_vendor_approval("approve?")


# ─── service ───────────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_lists_paused_maintenance_run_with_ticket_and_vendor():
    svc, _, _ = await make_service("whatsapp:+111")
    items = await svc.list_pending()
    assert len(items) == 1
    item = items[0]
    assert item["thread_id"] == "whatsapp:+111"
    assert item["channel"] == "whatsapp" and item["requester"] == "+111"
    assert item["ticket_id"] == "TICK-1"
    assert item["unit_id"] == "U-4B" and item["category"] == "plumbing" and item["urgency"] == "high"
    assert item["proposed_vendor"] == {"vendor_id": "V-100", "name": "RapidFix"}
    assert item["strategy_used"] == "contracted"
    assert item["interrupt_id"]
    assert item["paused_at"]


@pytest.mark.asyncio
async def test_approve_resumes_the_interrupt_and_clears_it():
    svc, graph, _ = await make_service("whatsapp:+111")
    item = (await svc.list_pending())[0]
    result = await svc.decide(item["thread_id"], item["interrupt_id"], "approve")
    assert result["decision"] == "approve"
    assert result["final_response"] == "TICK-1:approved"
    assert result["still_paused"] is False
    assert await svc.list_pending() == []
    state = await graph.aget_state({"configurable": {"thread_id": "whatsapp:+111"}})
    assert state.next == ()


@pytest.mark.asyncio
async def test_reject_resumes_with_rejected_status():
    svc, _, _ = await make_service("whatsapp:+111")
    item = (await svc.list_pending())[0]
    result = await svc.decide(item["thread_id"], item["interrupt_id"], "reject")
    assert result["final_response"] == "TICK-1:rejected"
    assert await svc.list_pending() == []


@pytest.mark.asyncio
async def test_only_the_decided_thread_is_resumed():
    svc, _, _ = await make_service("whatsapp:+111", "email:b@example.com")
    items = await svc.list_pending()
    assert {i["thread_id"] for i in items} == {"whatsapp:+111", "email:b@example.com"}
    target = next(i for i in items if i["thread_id"] == "email:b@example.com")
    await svc.decide(target["thread_id"], target["interrupt_id"], "approve")
    left = await svc.list_pending()
    assert [i["thread_id"] for i in left] == ["whatsapp:+111"]


@pytest.mark.asyncio
async def test_deciding_twice_or_with_stale_id_is_rejected():
    svc, _, _ = await make_service("whatsapp:+111")
    item = (await svc.list_pending())[0]
    with pytest.raises(ApprovalNotPending):
        await svc.decide(item["thread_id"], "not-the-interrupt-id", "approve")
    await svc.decide(item["thread_id"], item["interrupt_id"], "approve")
    with pytest.raises(ApprovalNotPending):
        await svc.decide(item["thread_id"], item["interrupt_id"], "reject")
    with pytest.raises(ApprovalNotPending):
        await svc.decide("whatsapp:+nobody", item["interrupt_id"], "approve")


@pytest.mark.asyncio
async def test_invalid_decision_value():
    svc, _, _ = await make_service("whatsapp:+111")
    item = (await svc.list_pending())[0]
    with pytest.raises(ValueError):
        await svc.decide(item["thread_id"], item["interrupt_id"], "maybe")
    assert len(await svc.list_pending()) == 1


@pytest.mark.asyncio
async def test_concurrent_decisions_on_one_thread():
    svc, _, _ = await make_service("whatsapp:+111")
    item = (await svc.list_pending())[0]
    results = await asyncio.gather(
        svc.decide(item["thread_id"], item["interrupt_id"], "approve"),
        svc.decide(item["thread_id"], item["interrupt_id"], "reject"),
        return_exceptions=True,
    )
    ok = [r for r in results if isinstance(r, dict)]
    errs = [r for r in results if isinstance(r, Exception)]
    assert len(ok) == 1 and ok[0]["final_response"] == "TICK-1:approved"
    assert len(errs) == 1 and isinstance(errs[0], (ApprovalInProgress, ApprovalNotPending))


@pytest.mark.asyncio
async def test_other_interrupts_are_not_listed():
    svc, _, _ = await make_service("whatsapp:+222", ask="other")
    assert await svc.list_pending() == []


@pytest.mark.asyncio
async def test_one_unreadable_thread_does_not_hide_the_others():
    svc, graph, saver = await make_service("whatsapp:+111")

    class Flaky:
        async def aget_state(self, config):
            if config["configurable"]["thread_id"] == "broken":
                raise RuntimeError("corrupt checkpoint")
            return await graph.aget_state(config)

    async def getter():
        return Flaky()

    async def lister():
        return ["broken", "whatsapp:+111"]

    svc2 = MaintenanceApprovalService(graph_getter=getter, thread_lister=lister)
    items = await svc2.list_pending()
    assert [i["thread_id"] for i in items] == ["whatsapp:+111"]


# ─── router ────────────────────────────────────────────────────────────────────

import app.api.routers.approvals as approvals_router  # noqa: E402
from app.api.auth import AuthenticatedUser, require_auth  # noqa: E402
from tests.auth_helpers import sign_in

PENDING = {
    "thread_id": "whatsapp:+111", "interrupt_id": "abc", "channel": "whatsapp", "requester": "+111",
    "message": "Approve vendor assignment for this maintenance ticket?", "ticket_id": "TICK-1",
    "unit_id": "U-4B", "category": "plumbing", "description": "Sink leak", "urgency": "high",
    "strategy_used": "contracted", "proposed_vendor": {"vendor_id": "V-100", "name": "RapidFix"},
    "paused_at": "2026-12-08T10:00:00+00:00",
}
ESC_OPEN = {"escalation_id": 1, "lease_id": "L-1", "tenant_id": "T-1", "escalation_reason": "Emergency Triage",
            "escalation_priority": "CRITICAL", "status": "OPEN", "description": "Sink leak"}
ESC_DONE = {**ESC_OPEN, "escalation_id": 2, "status": "RESOLVED"}


class FakeService:
    def __init__(self, pending=None, list_error=None, decide_error=None):
        self.pending = pending if pending is not None else [PENDING]
        self.list_error, self.decide_error = list_error, decide_error
        self.decided = []

    async def list_pending(self):
        if self.list_error:
            raise self.list_error
        return self.pending

    async def decide(self, thread_id, interrupt_id, decision):
        if self.decide_error:
            raise self.decide_error
        self.decided.append((thread_id, interrupt_id, decision))
        return {**PENDING, "decision": decision, "final_response": "Ticket TICK-1 assigned", "still_paused": False}


class FakeEscalations:
    def __init__(self, rows=None, error=None, update_ok=True):
        self.rows = rows if rows is not None else [ESC_OPEN, ESC_DONE]
        self.error, self.update_ok = error, update_ok
        self.updates = []

    async def list_escalations(self, **kw):
        if self.error:
            raise self.error
        return self.rows

    async def update_escalation(self, escalation_id, updates, actor="system"):
        self.updates.append((escalation_id, updates, actor))
        return self.update_ok


class FakeAudit:
    def __init__(self, rows=None):
        self.created, self.rows = [], rows or []

    async def create_audit_log(self, **kw):
        self.created.append(kw)
        return kw

    async def list_audit_logs(self, limit=50):
        return self.rows


class FakeConversations:
    def __init__(self):
        self.events = []

    async def append_system_event(self, conversation_id, content, system_event):
        self.events.append((conversation_id, content, system_event))
        return True


@pytest.fixture
def api(monkeypatch):
    fakes = {
        "service": FakeService(),
        "escalations": FakeEscalations(),
        "audit": FakeAudit(),
        "conversations": FakeConversations(),
    }
    monkeypatch.setattr(approvals_router, "maintenance_approval_service", fakes["service"])
    monkeypatch.setattr(approvals_router, "escalation_repository", fakes["escalations"])
    monkeypatch.setattr(approvals_router, "audit_repository", fakes["audit"])
    monkeypatch.setattr(approvals_router, "conversation_repository", fakes["conversations"])

    async def no_renewals(open_only=True, limit=100):
        return []

    monkeypatch.setattr(approvals_router.renewal_decisions, "list_requests", no_renewals)
    app = FastAPI()
    app.include_router(approvals_router.router)
    sign_in(app, AuthenticatedUser(key_identifier="tester", role="admin"))
    client = TestClient(app)

    def set_fake(name, value):
        fakes[name] = value
        target = {"service": "maintenance_approval_service", "escalations": "escalation_repository",
                  "audit": "audit_repository", "conversations": "conversation_repository"}[name]
        monkeypatch.setattr(approvals_router, target, value)

    return client, fakes, set_fake


def test_get_combines_paused_runs_and_open_escalations(api):
    client, _, _ = api
    r = client.get("/api/v1/approvals")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 2
    assert [m["ticket_id"] for m in body["maintenance"]] == ["TICK-1"]
    assert body["maintenance"][0]["proposed_vendor"]["name"] == "RapidFix"
    assert [e["escalation_id"] for e in body["escalations"]] == [1]  # RESOLVED one filtered out
    assert body["errors"] == {}


def test_get_reports_a_failing_source_but_returns_the_other(api):
    client, _, set_fake = api
    set_fake("service", FakeService(list_error=RuntimeError("checkpoint db down")))
    body = client.get("/api/v1/approvals").json()
    assert body["maintenance"] == [] and len(body["escalations"]) == 1
    assert "checkpoint db down" in body["errors"]["maintenance"]

    set_fake("service", FakeService())
    set_fake("escalations", FakeEscalations(error=RuntimeError("escalations table missing")))
    body = client.get("/api/v1/approvals").json()
    assert len(body["maintenance"]) == 1 and body["escalations"] == []
    assert "escalations table missing" in body["errors"]["escalations"]


def test_approve_maintenance_resumes_audits_and_logs_transcript(api):
    client, fakes, _ = api
    r = client.post("/api/v1/approvals/maintenance/decision",
                    json={"thread_id": "whatsapp:+111", "interrupt_id": "abc", "decision": "approve", "note": "ok"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["decision"] == "approve" and body["ticket_id"] == "TICK-1"
    assert body["final_response"] == "Ticket TICK-1 assigned"
    assert body["tenant_notified"] is False
    assert fakes["service"].decided == [("whatsapp:+111", "abc", "approve")]
    audit = fakes["audit"].created[0]
    assert audit["action"] == "MAINTENANCE_APPROVAL_DECISION"
    assert audit["actor"] == "admin:tester"
    assert "RapidFix approved" in audit["details"] and "Note: ok" in audit["details"]
    conv_id, content, event = fakes["conversations"].events[0]
    assert conv_id == conversation_id_for("whatsapp", "+111")
    assert event == "vendor_approved" and "TICK-1" in content


def test_reject_maintenance(api):
    client, fakes, _ = api
    r = client.post("/api/v1/approvals/maintenance/decision",
                    json={"thread_id": "whatsapp:+111", "interrupt_id": "abc", "decision": "reject"})
    assert r.status_code == 200
    assert fakes["service"].decided[-1][2] == "reject"
    assert fakes["conversations"].events[0][2] == "vendor_rejected"


def test_maintenance_decision_errors(api):
    client, _, set_fake = api
    body = {"thread_id": "whatsapp:+111", "interrupt_id": "abc", "decision": "approve"}
    set_fake("service", FakeService(decide_error=ApprovalNotPending("x")))
    assert client.post("/api/v1/approvals/maintenance/decision", json=body).status_code == 404
    set_fake("service", FakeService(decide_error=ApprovalInProgress("x")))
    assert client.post("/api/v1/approvals/maintenance/decision", json=body).status_code == 409
    set_fake("service", FakeService(decide_error=RuntimeError("mcp down")))
    r = client.post("/api/v1/approvals/maintenance/decision", json=body)
    assert r.status_code == 500 and "mcp down" in r.json()["detail"]
    assert client.post("/api/v1/approvals/maintenance/decision", json={**body, "decision": "maybe"}).status_code == 422


def test_escalation_decisions(api):
    client, fakes, _ = api
    r = client.post("/api/v1/approvals/escalations/1/decision", json={"decision": "resolve", "note": "plumber sent"})
    assert r.status_code == 200 and r.json()["new_status"] == "RESOLVED"
    esc_id, updates, actor = fakes["escalations"].updates[0]
    assert esc_id == 1 and updates["status"] == "RESOLVED" and updates["manager_notes"] == "plumber sent"
    assert actor == "admin:tester"
    assert fakes["audit"].created[0]["action"] == "ESCALATION_DECISION"

    r = client.post("/api/v1/approvals/escalations/1/decision", json={"decision": "dismiss"})
    assert r.json()["new_status"] == "CLOSED"
    assert client.post("/api/v1/approvals/escalations/1/decision", json={"decision": "approve"}).status_code == 422


def test_escalation_decision_not_found(api):
    client, _, set_fake = api
    set_fake("escalations", FakeEscalations(update_ok=False))
    assert client.post("/api/v1/approvals/escalations/99/decision", json={"decision": "resolve"}).status_code == 404


def test_audit_feed_keeps_only_approval_decisions(api):
    client, _, set_fake = api
    set_fake("audit", FakeAudit(rows=[
        {"log_id": 3, "action": "ESCALATION_DECISION", "actor": "admin:x", "details": "d3", "timestamp": "t3"},
        {"log_id": 2, "action": "TICKET_UPDATE", "actor": "admin:x", "details": "d2", "timestamp": "t2"},
        {"log_id": 1, "action": "MAINTENANCE_APPROVAL_DECISION", "actor": "admin:x", "details": "d1", "timestamp": "t1"},
    ]))
    rows = client.get("/api/v1/approvals/audit").json()
    assert [r["log_id"] for r in rows] == [3, 1]
