"""C3 regression: every escalation posts a human alert to TEAM_ALERT_WEBHOOK_URL
through app/jobs/alerts.py. httpx.post is replaced, so nothing is sent."""
import asyncio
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
        return 77
    monkeypatch.setattr(service.repository, "create_escalation", create)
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
