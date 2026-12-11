"""C3 regression: every escalation posts a human alert to TEAM_ALERT_WEBHOOK_URL
through app/jobs/alerts.py. httpx.post is replaced, so nothing is sent."""
import asyncio
import os
import sys

import pytest

from app.escalations import EMERGENCY, TENANT_REQUESTED_HUMAN, make_escalation

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

HOOK = "https://team-alerts.test.invalid/hook"


class _Resp:
    def raise_for_status(self):
        return None


@pytest.fixture
def webhook(monkeypatch):
    import httpx
    posts = []

    def fake_post(url, json=None, timeout=None, **_k):
        posts.append({"url": url, "json": json})
        return _Resp()

    monkeypatch.setattr(httpx, "post", fake_post)
    monkeypatch.setenv("TEAM_ALERT_WEBHOOK_URL", HOOK)
    return posts


@pytest.fixture
def no_db(monkeypatch):
    """Escalation writes succeed without a database."""
    import database.escalation_repository as er
    notified = []

    async def create(**kw):
        return 4242

    async def mark(eid, status):
        notified.append((eid, status))

    monkeypatch.setattr(er.escalation_repository, "create_escalation", create)
    monkeypatch.setattr(er.escalation_repository, "mark_notified", mark)
    return notified


@pytest.mark.asyncio
async def test_emergency_escalation_posts_alert(webhook, no_db):
    from app.escalations import raise_escalation
    profile = {"status": "known", "user_id": "T-TEST-01", "property_id": "P-TEST-01", "name": "Test Tenant One"}
    await raise_escalation(make_escalation(EMERGENCY, "Emergency reported: gas smell in hallway",
                                           department="maintenance"),
                           user_profile=profile, channel="whatsapp", contact="+923710151072",
                           conversation_id="TF-1", tenant_text="I smell gas")
    assert len(webhook) == 1
    text = webhook[0]["json"]["text"]
    assert webhook[0]["url"] == HOOK
    assert text.startswith("EMERGENCY #4242")
    assert "Test Tenant One (T-TEST-01)" in text and "P-TEST-01" in text and "gas smell" in text
    assert webhook[0]["json"]["metadata"]["priority"] == "CRITICAL"
    assert no_db == [(4242, "DISPATCHED")]


@pytest.mark.asyncio
async def test_unknown_sender_handoff_posts_alert(webhook, no_db):
    from app.escalations import raise_escalation
    await raise_escalation(make_escalation(TENANT_REQUESTED_HUMAN, "Asked to speak to a person"),
                           user_profile={"status": "unknown"}, channel="vapi", contact="+923000000099",
                           conversation_id=None, tenant_text="talk to a person")
    assert len(webhook) == 1
    assert "unknown sender +923000000099 via vapi" in webhook[0]["json"]["text"]


@pytest.mark.asyncio
async def test_alert_still_sent_when_db_write_fails(webhook, monkeypatch):
    import database.escalation_repository as er
    from app.escalations import raise_escalation

    async def broken(**kw):
        raise RuntimeError("db down")
    monkeypatch.setattr(er.escalation_repository, "create_escalation", broken)
    result = await raise_escalation(make_escalation(EMERGENCY, "fire"), user_profile={}, channel="whatsapp",
                                    contact="+923000000099", conversation_id=None, tenant_text="fire")
    assert result is None
    assert len(webhook) == 1 and "(not saved)" in webhook[0]["json"]["text"]


def test_no_webhook_configured_is_logged_only(monkeypatch):
    from app.jobs.alerts import AlertService
    monkeypatch.delenv("TEAM_ALERT_WEBHOOK_URL", raising=False)
    rec = AlertService().send_escalation_alert(1, "EMERGENCY", "CRITICAL", "fire")
    assert rec["status"] == "LOGGED_ONLY"


@pytest.mark.asyncio
async def test_renewal_escalation_posts_alert(webhook, monkeypatch):
    from app.core_workflows.rent_renewal.human_escalation import service

    async def create(**kw):
        return 77, True
    monkeypatch.setattr(service.repository, "create_escalation_once", create)
    import database.escalation_repository as er

    async def mark(eid, status):
        return None
    monkeypatch.setattr(er.escalation_repository, "mark_notified", mark)
    out = await service.trigger_human_escalation(
        {"lease_id": "L-TEST-01", "tenant_id": "T-TEST-01", "property_id": "P-TEST-01",
         "tenant_name": "Test Tenant One"},
        override_reason="TENANT_REQUESTED_HUMAN", override_priority="HIGH")
    assert out["escalation_id"] == 77
    assert len(webhook) == 1 and "Test Tenant One (T-TEST-01)" in webhook[0]["json"]["text"]


# ── N2: an escalation that is already open must not alert again ─────────────

@pytest.mark.asyncio
async def test_renewal_escalation_alerts_only_when_new(webhook, monkeypatch):
    from app.core_workflows.rent_renewal.human_escalation import service
    import database.escalation_repository as er

    calls = []

    async def create(**kw):
        calls.append(kw)
        return 77, len(calls) == 1   # first call creates, later calls find it open
    monkeypatch.setattr(service.repository, "create_escalation_once", create)

    async def mark(eid, status):
        return None
    monkeypatch.setattr(er.escalation_repository, "mark_notified", mark)
    state = {"lease_id": "L-TEST-01", "tenant_id": "T-TEST-01", "property_id": "P-TEST-01",
             "tenant_name": "Test Tenant One"}
    for _ in range(3):
        out = await service.trigger_human_escalation(
            state, override_reason="TENANT_REQUESTED_HUMAN", override_priority="HIGH")
        assert out["escalation_id"] == 77
    assert len(calls) == 3
    assert len(webhook) == 1


def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_repository_reports_created_then_existing_on_dev_branch():
    import psycopg
    from app.core_workflows.rent_renewal.human_escalation import repository

    kw = dict(lease_id="L-TEST-02", tenant_id="T-TEST-02", property_id="P-TEST-02",
              escalation_reason="N2_PYTEST", escalation_priority="LOW", description="pytest N2")
    ids = []
    try:
        first = await repository.create_escalation_once(**kw)
        ids.append(first[0])
        second = await repository.create_escalation_once(**kw)
        assert first[1] is True and second == (first[0], False)
        assert await repository.create_escalation(**kw) == first[0]
    finally:
        async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as c:
            await c.execute("DELETE FROM escalation_audit_logs WHERE escalation_id = ANY(%s)", (ids,))
            await c.execute("DELETE FROM human_escalations WHERE escalation_id = ANY(%s)", (ids,))
            await c.commit()


@pytest.mark.asyncio
async def test_escalation_uses_the_lease_the_department_named(webhook, monkeypatch):
    """P4-10 regression: T-100 has several leases; a renewal handoff about L-003
    must be recorded and alerted against L-003, not the tenant's latest lease."""
    import database.escalation_repository as er
    from app.escalations import RENEWAL_HANDOFF, raise_escalation
    created = []

    async def create(**kw):
        created.append(kw)
        return 77

    async def mark(eid, status):
        pass
    monkeypatch.setattr(er.escalation_repository, "create_escalation", create)
    monkeypatch.setattr(er.escalation_repository, "mark_notified", mark)
    profile = {"status": "known", "user_id": "T-100", "property_id": "P-OTHER", "name": "Hamza Arshid"}
    await raise_escalation(
        make_escalation(RENEWAL_HANDOFF, "still unclear", department="rent_renewal",
                        details={"lease_id": "L-003", "property_id": "P-100"}),
        user_profile=profile, channel="whatsapp", contact="923001234567", conversation_id="c", tenant_text="hmm")
    assert created[0]["lease_id"] == "L-003" and created[0]["property_id"] == "P-100"
    assert "Property: P-100, lease L-003" in webhook[0]["json"]["text"]

    # An unknown sender never gets a lease, whatever the details say.
    created.clear()
    await raise_escalation(make_escalation(RENEWAL_HANDOFF, "x", details={"lease_id": "L-003"}),
                           user_profile={"status": "unknown"}, channel="whatsapp", contact="1", conversation_id=None,
                           tenant_text="x")
    assert created[0]["lease_id"] is None and created[0]["tenant_id"] is None


def test_renewal_handoff_carries_lease_and_property():
    from types import SimpleNamespace
    from app.department_nodes import _renewal_handoff
    out = _renewal_handoff("still_unclear", SimpleNamespace(raw_text="hmm"),
                           {"lease_id": "L-003", "property_id": "P-100"})
    assert out["escalation"]["details"]["lease_id"] == "L-003"
    assert out["escalation"]["details"]["property_id"] == "P-100"
