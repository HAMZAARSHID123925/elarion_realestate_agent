"""M4 / M5 / M6 regression: conversations carry the tenant, ids are full
length, and /api/v1/pipeline/message returns the real intent and department."""
import asyncio
import os
import random
import sys
import uuid

import pytest

from app.utils.conversation import conversation_id_for

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


# ── M6 ───────────────────────────────────────────────────────────────────────

def test_conversation_id_is_full_length_and_stable_across_formats():
    a = conversation_id_for("whatsapp", "923710151072")
    assert a == conversation_id_for("whatsapp", "+92 371 0151072") == conversation_id_for("WhatsApp", "03710151072")
    assert a.startswith("TF-") and len(a) == 35
    assert a != conversation_id_for("vapi", "923710151072")
    assert a != conversation_id_for("whatsapp", "923119051194")


def test_no_collisions_across_many_contacts():
    rnd = random.Random(7)
    numbers = {f"92300{rnd.randrange(10**7):07d}" for _ in range(20000)}
    ids = {conversation_id_for("whatsapp", n) for n in numbers}
    assert len(ids) == len(numbers)  # the old 5-digit hash collided here


# ── M4 + M5 through handle_request_detailed ─────────────────────────────────

@pytest.fixture
def logged(monkeypatch):
    import app.pipeline as pipeline
    import database.conversation_repository as cr
    rows = []

    class Repo:
        async def record_turn_and_update_state(self, **kw):
            rows.append(kw)

    async def no_raise(*a, **k):
        return None

    monkeypatch.setattr(cr, "conversation_repository", Repo())
    monkeypatch.setattr(pipeline, "raise_escalation", no_raise)
    return rows


@pytest.mark.asyncio
async def test_known_tenant_is_written_on_the_conversation(monkeypatch, logged):
    import app.pipeline as pipeline

    async def fake_invoke(*_a, **_k):
        return {"final_response": "Ticket created", "intent": "maintenance", "handled_by": "maintenance",
                "active_department": None,
                "user_profile": {"status": "known", "user_id": "T-TEST-01", "name": "Test Tenant One",
                                 "property_id": "P-TEST-01", "unit_id": "U-TEST-01"}}, {}
    monkeypatch.setattr(pipeline, "invoke_pipeline", fake_invoke)
    turn = await pipeline.handle_request_detailed("whatsapp", "923710151072", "sink leaks",
                                                  {"profile_name": "WA display name"})
    row = logged[0]
    assert row["tenant_id"] == "T-TEST-01"
    assert row["contact_name"] == "Test Tenant One"
    assert row["property_id"] == "P-TEST-01" and row["unit_id"] == "U-TEST-01"
    assert row["conversation_id"] == conversation_id_for("whatsapp", "923710151072")
    assert turn.intent == "maintenance" and turn.department == "maintenance"
    assert turn.tenant_id == "T-TEST-01"


@pytest.mark.asyncio
async def test_unknown_sender_keeps_display_name(monkeypatch, logged):
    import app.pipeline as pipeline

    async def fake_invoke(*_a, **_k):
        return {"final_response": "Which city?", "intent": "leasing", "handled_by": "faq",
                "user_profile": {"status": "unknown", "user_id": "923000000099"}}, {}
    monkeypatch.setattr(pipeline, "invoke_pipeline", fake_invoke)
    turn = await pipeline.handle_request_detailed("whatsapp", "923000000099", "any flats?",
                                                  {"profile_name": "Ali"})
    assert logged[0]["tenant_id"] is None and logged[0]["contact_name"] == "Ali"
    assert turn.department == "faq"


@pytest.mark.asyncio
async def test_pipeline_api_returns_real_intent_and_department(monkeypatch):
    import app.pipeline as pipeline
    from app.api.routers.pipeline import process_pipeline_message
    from app.api.schemas import PipelineMessageRequest

    async def fake_detailed(**kw):
        return pipeline.TurnResult(final_response="ok", intent="rent_renewal", department="rent_renewal",
                                   active_department=None, conversation_id="TF-x", tenant_id="T-TEST-02",
                                   escalation_id=None, awaiting_approval=False)
    monkeypatch.setattr(pipeline, "handle_request_detailed", fake_detailed)
    resp = await process_pipeline_message(PipelineMessageRequest(user_id="+923119051194", text="renew"))
    assert resp.intent == "rent_renewal" and resp.active_department == "rent_renewal"
    assert resp.intent != "Processed" and resp.tenant_id == "T-TEST-02"


@pytest.mark.asyncio
async def test_pending_approval_names_caller_not_call_id():
    """VAPI threads are keyed by call id; the approval must name the caller."""
    import app.approvals as ap
    from app.orchestrator.schemas import UnifiedRequest

    class Intr:
        id = "i1"
        value = {"ticket_id": "TKT-1", "proposed_vendor": {"vendor_id": "V1"}, "message": "Approve?"}

    class State:
        interrupts = (Intr(),)
        values = {"request": UnifiedRequest(channel="vapi", user_id="+923119051194", raw_text="x",
                                            channel_metadata={})}
        created_at = None

    class Graph:
        async def aget_state(self, config):
            return State()

    svc = ap.MaintenanceApprovalService(graph_getter=None, thread_lister=None)
    items = await svc._pending_for(Graph(), "vapi:call-123")
    assert items[0]["requester"] == "+923119051194"
    assert items[0]["channel"] == "vapi"
    assert items[0]["thread_id"] == "vapi:call-123"


# ── Integration on the dev branch ───────────────────────────────────────────

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_conversation_row_on_dev_branch():
    import psycopg
    from database.conversation_repository import conversation_repository

    conv = f"TF-pytest-{uuid.uuid4().hex[:12]}"
    try:
        await conversation_repository.record_turn_and_update_state(
            conversation_id=conv, contact_name="Test Tenant One", channel="whatsapp",
            tenant_text="sink leaks", ai_response="ok", intent="maintenance",
            tenant_id="T-TEST-01", property_id="P-TEST-01", unit_id="U-TEST-01")
        await conversation_repository.record_turn_and_update_state(
            conversation_id=conv, contact_name="Test Tenant One", channel="whatsapp",
            tenant_text="thanks", ai_response="ok", intent=None)
        async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as c:
            row = await (await c.execute("SELECT tenant_id, property_id, unit_id, intent, contact_name "
                                         "FROM conversations WHERE conversation_id=%s", (conv,))).fetchone()
        assert row == ("T-TEST-01", "P-TEST-01", "U-TEST-01", "maintenance", "Test Tenant One")
    finally:
        async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as c:
            await c.execute("DELETE FROM conversation_messages WHERE conversation_id=%s", (conv,))
            await c.execute("DELETE FROM conversations WHERE conversation_id=%s", (conv,))
            await c.commit()
