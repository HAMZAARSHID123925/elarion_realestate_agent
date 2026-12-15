"""C4 / H6 regression: escalations come from the department result, carry the
real tenant / lease / property, and are only raised for emergencies and
explicit hand-offs -- never because a word like "leak" appears in the text."""
import asyncio
import os
import sys
import uuid

import pytest

if sys.platform == "win32":  # psycopg async needs the selector loop, as in the app servers
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from app.constants import wants_human
from app.escalations import (
    EMERGENCY, FAQ_HANDOFF, TENANT_REQUESTED_HUMAN, is_emergency, make_escalation,
)
from app.orchestrator.schemas import UnifiedRequest, UnifiedResponse


def _req(text, channel="whatsapp", user="923710151072"):
    return UnifiedRequest(channel=channel, user_id=user, raw_text=text, channel_metadata={})


# ── Explicit hand-off detection ──────────────────────────────────────────────

@pytest.mark.parametrize("text", ["Can I talk to a human?", "I want to speak to the manager",
                                  "real person please", "mujhe kisi insaan se baat karni hai"])
def test_wants_human(text):
    assert wants_human(text)


@pytest.mark.parametrize("text", ["Water is leaking under my kitchen sink", "humane society",
                                  "my manager at work is nice", "", None])
def test_not_wants_human(text):
    assert not wants_human(text)


@pytest.mark.asyncio
async def test_rules_engine_routes_explicit_handoff():
    from app.orchestrator.nodes import rules_engine_node
    out = await rules_engine_node({"request": _req("I want to talk to a person"), "intent": "general",
                                   "urgency": "low", "user_profile": {"status": "known"}})
    assert out["response"].action_taken == "human_escalation"


@pytest.mark.asyncio
async def test_rules_engine_keeps_emergency_in_maintenance():
    from app.orchestrator.nodes import rules_engine_node
    out = await rules_engine_node({"request": _req("gas smell, talk to a person"), "intent": "maintenance",
                                   "urgency": "emergency", "user_profile": {}})
    assert out["response"].action_taken == "routed_to_maintenance_workflow"


# ── Departments put a structured escalation in the result ────────────────────

def test_fallback_handoff_sets_escalation():
    from app.department_nodes import fallback_node
    resp = UnifiedResponse(intent="general", urgency="low", extracted_entities={},
                           action_taken="human_escalation", response_message="A person will call you.")
    out = fallback_node({"request": _req("talk to a human"), "response": resp,
                         "user_profile": {"status": "known"}})
    assert out["escalation"]["reason"] == TENANT_REQUESTED_HUMAN
    assert out["final_response"] == "A person will call you."


def test_fallback_unknown_user_does_not_escalate():
    from app.department_nodes import fallback_node
    resp = UnifiedResponse(intent="general", urgency="low", extracted_entities={},
                           action_taken="needs_human_review", response_message="x")
    out = fallback_node({"request": _req("hello"), "response": resp, "user_profile": {"status": "unknown"}})
    assert not out.get("escalation")


class _FakeGraph:
    def __init__(self, result):
        self.result = result

    async def ainvoke(self, *_a, **_k):
        return self.result


@pytest.mark.asyncio
async def test_maintenance_emergency_sets_escalation(monkeypatch):
    import app.department_nodes as dn
    fake = _FakeGraph({"escalation_record": {"tenant": "A", "unit": "U1", "issue": "gas smell in hallway",
                                             "reason": "EMERGENCY priority detected"},
                       "final_response": "Emergency"})

    async def get_graph():
        return fake
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_graph)
    out = await dn.run_maintenance({"request": _req("I smell gas in the hallway")}, {})
    assert out["escalation"]["reason"] == EMERGENCY
    assert is_emergency(out["escalation"])


@pytest.mark.asyncio
async def test_ordinary_leak_ticket_does_not_escalate(monkeypatch):
    import app.department_nodes as dn
    fake = _FakeGraph({"created_ticket_id": "TKT-1", "final_response": "Ticket created"})

    async def get_graph():
        return fake
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_graph)
    out = await dn.run_maintenance({"request": _req("Water is leaking under my kitchen sink")}, {})
    assert out["escalation"] is None


@pytest.mark.asyncio
async def test_faq_low_confidence_is_a_handoff(monkeypatch):
    import app.department_nodes as dn
    fake = _FakeGraph({"escalate": True, "final_response": "A team member will follow up."})

    async def get_graph():
        return fake
    monkeypatch.setattr(dn, "_get_faq_graph", get_graph)
    out = await dn.run_faq({"request": _req("Can I install solar panels?")}, {})
    assert out["escalation"]["reason"] == FAQ_HANDOFF


# ── handle_request raises the escalation with the identified tenant ──────────

@pytest.mark.asyncio
async def test_handle_request_raises_with_real_profile(monkeypatch):
    import app.pipeline as pipeline
    profile = {"status": "known", "user_id": "T-TEST-01", "property_id": "P-TEST-01", "name": "Test Tenant One"}
    esc = make_escalation(EMERGENCY, "Emergency reported: gas", department="maintenance")

    async def fake_invoke(*_a, **_k):
        return {"final_response": "Emergency", "escalation": esc, "user_profile": profile,
                "intent": "maintenance"}, {}
    raised, logged = [], []

    async def fake_raise(escalation, **kw):
        raised.append((escalation, kw))
        return 1

    class Repo:
        async def record_turn_and_update_state(self, **kw):
            logged.append(kw)

    import database.conversation_repository as cr
    monkeypatch.setattr(pipeline, "invoke_pipeline", fake_invoke)
    monkeypatch.setattr(pipeline, "raise_escalation", fake_raise)
    monkeypatch.setattr(cr, "conversation_repository", Repo())
    await pipeline.handle_request("whatsapp", "923710151072", "I smell gas")
    assert raised and raised[0][1]["user_profile"]["user_id"] == "T-TEST-01"
    assert logged[0]["escalated"] is True and logged[0]["emergency"] is True


@pytest.mark.asyncio
async def test_handle_request_no_escalation_for_plain_leak_text(monkeypatch):
    import app.pipeline as pipeline

    async def fake_invoke(*_a, **_k):
        return {"final_response": "Ticket created for the leak", "escalation": None}, {}
    raised, logged = [], []

    async def fake_raise(*a, **k):
        raised.append(1)

    class Repo:
        async def record_turn_and_update_state(self, **kw):
            logged.append(kw)

    import database.conversation_repository as cr
    monkeypatch.setattr(pipeline, "invoke_pipeline", fake_invoke)
    monkeypatch.setattr(pipeline, "raise_escalation", fake_raise)
    monkeypatch.setattr(cr, "conversation_repository", Repo())
    await pipeline.handle_request("whatsapp", "923710151072", "Water is leaking, it's an emergency for me")
    assert not raised
    assert logged[0]["escalated"] is False and logged[0]["emergency"] is False


# ── Integration on the dev branch: the row gets the real tenant/lease/property ─

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_escalation_rows_on_dev_branch():
    import psycopg
    from app.escalations import raise_escalation
    from database.conversation_repository import conversation_repository

    marker = f"pytest-{uuid.uuid4().hex[:8]}"
    profile = {"status": "known", "user_id": "T-TEST-01", "name": "Test Tenant One"}
    esc_id = await raise_escalation(make_escalation(EMERGENCY, f"gas {marker}", department="maintenance"),
                                    user_profile=profile, channel="whatsapp", contact="+923710151072",
                                    conversation_id=f"T-{marker}", tenant_text="I smell gas")
    guest_id = await raise_escalation(make_escalation(TENANT_REQUESTED_HUMAN, f"human {marker}"),
                                      user_profile={"status": "unknown"}, channel="vapi",
                                      contact="+923000000099", conversation_id=None, tenant_text="a person")
    conv = f"T-{marker}"
    await conversation_repository.record_turn_and_update_state(
        conversation_id=conv, contact_name="Test", channel="whatsapp",
        tenant_text="Water is leaking under my sink, emergency fire smoke", ai_response="Ticket created")
    async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as c:
        row = await (await c.execute("SELECT tenant_id, lease_id, property_id, escalation_reason, "
                                     "escalation_priority FROM human_escalations WHERE escalation_id=%s",
                                     (esc_id,))).fetchone()
        assert row == ("T-TEST-01", "L-TEST-01", "P-TEST-01", "EMERGENCY", "CRITICAL")
        guest = await (await c.execute("SELECT tenant_id, lease_id, metadata->>'contact' FROM human_escalations "
                                       "WHERE escalation_id=%s", (guest_id,))).fetchone()
        assert guest == (None, None, "+923000000099")
        audit = await (await c.execute("SELECT count(*) FROM escalation_audit_logs WHERE escalation_id=%s "
                                       "AND event_type='ESCALATION_CREATED'", (esc_id,))).fetchone()
        assert audit[0] == 1
        n = await (await c.execute("SELECT count(*) FROM human_escalations WHERE description LIKE %s",
                                   (f"%{conv}%",))).fetchone()
        assert n[0] == 0  # keyword text in a turn no longer creates an escalation
        status = await (await c.execute("SELECT status, urgency FROM conversations WHERE conversation_id=%s",
                                        (conv,))).fetchone()
        assert status == ("AI Resolved", "Normal")
        # clean up the rows this test created
        await c.execute("DELETE FROM escalation_audit_logs WHERE escalation_id IN (%s, %s)", (esc_id, guest_id))
        await c.execute("DELETE FROM human_escalations WHERE escalation_id IN (%s, %s)", (esc_id, guest_id))
        await c.execute("DELETE FROM conversation_messages WHERE conversation_id=%s", (conv,))
        await c.execute("DELETE FROM conversations WHERE conversation_id=%s", (conv,))
        await c.commit()


@pytest.mark.asyncio
async def test_turn_result_reports_emergency_for_voice_transfer(monkeypatch):
    """P7-3: handle_request_detailed tells the channel the turn was an emergency."""
    import app.pipeline as pipeline
    esc = make_escalation(EMERGENCY, "Emergency reported: gas", department="maintenance")

    async def fake_invoke(*_a, **_k):
        return {"final_response": "Emergency", "escalation": esc, "intent": "maintenance"}, {}

    async def fake_raise(*a, **k):
        return 7

    class Repo:
        async def record_turn_and_update_state(self, **kw):
            pass

    import database.conversation_repository as cr
    monkeypatch.setattr(pipeline, "invoke_pipeline", fake_invoke)
    monkeypatch.setattr(pipeline, "raise_escalation", fake_raise)
    monkeypatch.setattr(cr, "conversation_repository", Repo())
    t = await pipeline.handle_request_detailed("vapi", "+923710151072", "I smell gas")
    assert t.emergency is True and t.escalation_reason == EMERGENCY and t.escalation_id == 7

    async def plain(*_a, **_k):
        return {"final_response": "Ticket created", "escalation": None}, {}
    monkeypatch.setattr(pipeline, "invoke_pipeline", plain)
    t = await pipeline.handle_request_detailed("vapi", "+923710151072", "sink drips")
    assert t.emergency is False and t.escalation_reason is None
