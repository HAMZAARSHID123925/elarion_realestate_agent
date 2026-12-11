"""P4-7: renewal reminder dispatch. One reminder per lease (most urgent window),
none when the tenant already answered, WhatsApp through the 24-hour/template rule,
recipients normalized, and the tenant's WhatsApp thread primed so a bare "YES"
reaches the renewal workflow. Repository and sends are faked."""
import importlib
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from langgraph.checkpoint.memory import MemorySaver

from app.core_workflows.rent_renewal.renewal_reminder import conversation as conv
from app.core_workflows.rent_renewal.renewal_reminder import service

END = date.today() + timedelta(days=51)


def _event(eid, window, lease="L-TEST-01", contact="03710151072", days=51, end=END):
    return {"event_id": eid, "event_name": f"LEASE_EXPIRY_{window}_DAYS", "lease_id": lease, "tenant_id": "T-TEST-01",
            "property_id": "P-TEST-01", "unit_id": "U-TEST-01", "expiry_date": end, "days_remaining": days,
            "window_days": window, "tenant_name": "Test Tenant One", "tenant_contact": contact,
            "property_address": "1 Test Street, Lahore", "monthly_rent": 55000.0}


class Repo:
    def __init__(self, events, answered=None):
        self.events, self.answered = events, answered
        self.marked, self.recorded = {}, []

    async def get_pending_expiry_events(self):
        return self.events

    async def tenant_already_answered(self, lease_id):
        return self.answered

    async def mark_expiry_event_status(self, event_id, status):
        self.marked[event_id] = status

    async def record_renewal_reminder(self, **kw):
        self.recorded.append(kw)
        return len(self.recorded)


@pytest.fixture
def run(monkeypatch):
    import app.whatsapp_send as ws
    sends, primes = [], []
    result = {"value": {"success": True, "status": "SENT", "mode": "template", "template": "lease_renewal_reminder",
                        "message_id": "wamid.X"}}

    async def fake_send(to, text, template_key=None, params=None):
        sends.append({"to": to, "text": text, "key": template_key, "params": params})
        return {**result["value"], "text": f"rendered {template_key}"}

    async def fake_prime(phone, event, text):
        primes.append((phone, event["lease_id"], text))
        return "PRIMED"

    monkeypatch.setattr(ws, "send_whatsapp", fake_send)
    monkeypatch.setattr(conv, "prime_renewal_conversation", fake_prime)

    async def go(repo):
        monkeypatch.setattr(service, "repository", repo)
        return await service.run_renewal_reminder_dispatch()

    return SimpleNamespace(go=go, sends=sends, primes=primes, result=result)


@pytest.mark.asyncio
async def test_one_reminder_per_lease_the_most_urgent_window(run):
    repo = Repo([_event(1, 90), _event(2, 60)])
    summary = await run.go(repo)
    assert repo.marked == {1: "SUPERSEDED", 2: "SENT"}
    assert len(run.sends) == 1 and summary["reminders_sent"] == 1 and summary["superseded"] == 1


@pytest.mark.asyncio
async def test_whatsapp_reminder_uses_the_template_rule_and_normalized_number(run):
    repo = Repo([_event(2, 60)])
    await run.go(repo)
    s = run.sends[0]
    assert s["to"] == "+923710151072" and s["key"] == "renewal_reminder"
    assert s["params"][0] == "Test" and s["params"][1] == "1 Test Street, Lahore"
    assert s["params"][2] == f"{END.day} {END.strftime('%B %Y')}" and s["params"][3] == "51"
    rec = repo.recorded[0]
    assert rec["recipient"] == "+923710151072" and rec["status"] == "SENT"
    assert rec["message_body"] == "rendered renewal_reminder" and rec["metadata"]["mode"] == "template"
    assert run.primes == [("+923710151072", "L-TEST-01", "rendered renewal_reminder")]


@pytest.mark.asyncio
async def test_expired_lease_uses_the_update_template(run):
    repo = Repo([_event(9, 0, days=-5, end=date.today() - timedelta(days=5))])
    await run.go(repo)
    s = run.sends[0]
    assert s["key"] == "renewal_update" and "your lease ended on" in s["params"][2]


@pytest.mark.asyncio
async def test_no_reminder_when_the_tenant_already_answered(run):
    repo = Repo([_event(2, 60)], answered={"source": "intent", "what": "YES"})
    summary = await run.go(repo)
    assert repo.marked == {2: "SKIPPED_ANSWERED"} and run.sends == [] and summary["skipped_answered"] == 1


@pytest.mark.asyncio
async def test_no_template_outside_the_window_is_recorded_not_sent(run):
    run.result["value"] = {"success": False, "status": "NO_TEMPLATE", "mode": "none",
                           "error": "outside the 24-hour window and no approved template configured"}
    repo = Repo([_event(2, 60)])
    summary = await run.go(repo)
    assert repo.marked == {2: "NO_TEMPLATE"} and summary["no_template"] == 1
    assert repo.recorded[0]["status"] == "NO_TEMPLATE" and run.primes == []


@pytest.mark.asyncio
async def test_email_tenant_gets_email(run, monkeypatch):
    sent = []

    async def fake_dispatch(recipient, subject, body, channel="email"):
        sent.append((recipient, channel))
        return {"success": True, "status": "MOCKED"}

    monkeypatch.setattr(service, "dispatch_reminder", fake_dispatch)
    repo = Repo([_event(3, 30, contact="Tenant@Example.com")])
    await run.go(repo)
    assert sent == [("tenant@example.com", "email")] and run.sends == [] and run.primes == []


# ── Priming the conversation, then a bare "YES" through the real pipeline graph ──

@pytest.fixture
def pipeline(monkeypatch):
    import app.department_nodes as dn
    from app.core_workflows.rent_renewal.graph import build_rent_renewal_graph
    from app.pipeline import build_pipeline_graph

    icn = importlib.import_module("app.core_workflows.rent_renewal.nodes.intent_classification_node")
    notif = importlib.import_module("app.core_workflows.rent_renewal.renewal_intent.notifications")
    renewal = build_rent_renewal_graph(checkpointer=MemorySaver())
    writes = {"intents": [], "notifications": [], "classified": []}

    async def get_graph():
        return renewal

    async def classify(text, ctx):
        writes["classified"].append((text, ctx.get("lease_id")))
        return SimpleNamespace(intent="YES", confidence=0.95, reasoning="t", requested_term_months=None,
                               proposed_rent=None)

    async def record(**kw):
        writes["intents"].append(kw)
        return 1

    async def create(**kw):
        writes["notifications"].append(kw)
        return 31

    async def none(*a, **k):
        return None

    async def true(*a, **k):
        return True

    async def logged(*a, **k):
        return "LOGGED_ONLY"

    async def no_lease_lookup(tenant_id):
        raise AssertionError("the primed lease must be used, not looked up again")

    monkeypatch.setattr(dn, "_get_rent_renewal_graph", get_graph)
    monkeypatch.setattr(dn, "load_active_lease", no_lease_lookup)
    monkeypatch.setattr(icn, "classify_renewal_intent", classify)
    monkeypatch.setattr(icn, "record_renewal_intent", record)
    monkeypatch.setattr(notif.repository, "create_manager_notification", create)
    monkeypatch.setattr(notif.repository, "get_open_manager_notification", none)
    monkeypatch.setattr(notif.repository, "merge_manager_notification", true)
    monkeypatch.setattr(notif, "_alert_team", logged)
    return build_pipeline_graph().compile(checkpointer=MemorySaver()), writes


@pytest.mark.asyncio
async def test_primed_thread_routes_a_bare_yes_to_renewal(pipeline):
    from app.pipeline import thread_config
    from app.orchestrator.schemas import UnifiedRequest

    graph, writes = pipeline
    status = await conv.prime_renewal_conversation("+923710151072", _event(2, 60), "Hi Test, your lease ends…",
                                                   graph=graph)
    assert status == "PRIMED"
    config = thread_config("whatsapp", "923710151072")
    values = (await graph.aget_state(config)).values
    assert values["active_department"] == "rent_renewal"
    assert values["user_profile"]["user_id"] == "T-TEST-01"

    request = UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text="YES", channel_metadata={})
    out = await graph.ainvoke({"request": request, "escalation": None, "handled_by": None}, config)
    assert writes["classified"] == [("YES", "L-TEST-01")]
    assert writes["intents"][0]["lease_id"] == "L-TEST-01"
    assert writes["notifications"][0]["details"]["reply_channel"] == "whatsapp"
    assert "property manager has been notified" in out["final_response"]


@pytest.mark.asyncio
async def test_a_busy_thread_is_not_primed(pipeline):
    from app.pipeline import thread_config

    graph, _ = pipeline
    config = thread_config("whatsapp", "923710151072")
    await graph.aupdate_state(config, {"active_department": "maintenance"}, as_node="compose_response")
    assert await conv.prime_renewal_conversation("+923710151072", _event(2, 60), "x", graph=graph) == "BUSY"
