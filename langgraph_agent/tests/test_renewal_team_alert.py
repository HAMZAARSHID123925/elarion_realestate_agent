"""P4-4: every new renewal intent (YES / NEGOTIATION) alerts the team; one open
request per lease (a repeat updates it and alerts again); the tenant's channel
is stored for the reply. Repository and webhook are faked: nothing is written
or sent."""
import importlib

import pytest

from app.jobs import alerts

notif = importlib.import_module("app.core_workflows.rent_renewal.renewal_intent.notifications")


class FakeRepo:
    def __init__(self):
        self.rows = {}
        self.next_id = 41

    async def get_open_manager_notification(self, lease_id):
        for r in self.rows.values():
            if r["lease_id"] == lease_id and r["status"] in ("PENDING", "INFO_REQUESTED"):
                return r
        return None

    async def create_manager_notification(self, **kw):
        self.next_id += 1
        self.rows[self.next_id] = {**kw, "notification_id": self.next_id, "status": "PENDING"}
        return self.next_id

    async def merge_manager_notification(self, nid, details, status=None, notification_type=None, title=None):
        row = self.rows[nid]
        row["details"] = {**(row.get("details") or {}), **details}
        if notification_type:
            row["notification_type"] = notification_type
        return True


@pytest.fixture
def env(monkeypatch):
    repo = FakeRepo()
    posted = []
    monkeypatch.setattr(notif, "repository", repo)
    monkeypatch.setattr(alerts.AlertService, "_post_team_webhook",
                        staticmethod(lambda msg, meta: posted.append((msg, meta)) or "DISPATCHED"))
    return repo, posted


async def _notify(intent, text, **kw):
    return await notif.notify_manager_of_renewal_intent(
        lease_id="L-TEST-01", tenant_id="T-TEST-01", tenant_name="Test Tenant One", property_id="P-TEST-01",
        property_address="1 Test Street, Lahore", intent=intent, tenant_response=text, current_rent=55000.0,
        lease_end_date="2027-01-31", channel="whatsapp", contact="923710151072", **kw)


@pytest.mark.asyncio
async def test_yes_creates_a_request_and_alerts_the_team(env):
    repo, posted = env
    res = await _notify("YES", "yes I want to renew")
    assert res["updated"] is False and res["alert_status"] == "DISPATCHED"
    row = repo.rows[res["notification_id"]]
    assert row["notification_type"] == "RENEWAL_INTENT_YES"
    assert row["details"]["reply_channel"] == "whatsapp" and row["details"]["reply_contact"] == "923710151072"
    assert row["details"]["alert_status"] == "DISPATCHED"
    assert len(posted) == 1
    msg, meta = posted[0]
    assert f"Renewal request #{res['notification_id']}" in msg and "wants to renew" in msg
    assert "L-TEST-01" in msg and "2027-01-31" in msg and "yes I want to renew" in msg
    assert meta["lease_id"] == "L-TEST-01"


@pytest.mark.asyncio
async def test_negotiation_alert_names_what_was_asked(env):
    repo, posted = env
    await _notify("NEGOTIATION", "can you lower the rent to 50000?", proposed_rent=50000.0)
    msg, _ = posted[0]
    assert "wants to discuss the renewal terms" in msg and "proposed rent PKR 50,000" in msg


@pytest.mark.asyncio
async def test_a_second_intent_updates_the_open_request_and_alerts_again(env):
    repo, posted = env
    first = await _notify("YES", "yes")
    second = await _notify("NEGOTIATION", "actually, can the rent be lower?")
    assert second["notification_id"] == first["notification_id"] and second["updated"] is True
    assert len(repo.rows) == 1
    row = repo.rows[first["notification_id"]]
    assert row["notification_type"] == "RENEWAL_NEGOTIATION"
    assert [m["intent"] for m in row["details"]["messages"]] == ["YES", "NEGOTIATION"]
    assert len(posted) == 2 and posted[1][0].startswith("Update on renewal request")


@pytest.mark.asyncio
async def test_a_decided_request_is_not_reused(env):
    repo, posted = env
    first = await _notify("YES", "yes")
    repo.rows[first["notification_id"]]["status"] = "APPROVED"
    second = await _notify("YES", "yes again")
    assert second["notification_id"] != first["notification_id"] and second["updated"] is False


@pytest.mark.asyncio
async def test_alert_failure_still_keeps_the_request(env, monkeypatch):
    repo, posted = env
    monkeypatch.setattr(alerts.AlertService, "_post_team_webhook", staticmethod(lambda m, meta: "FAILED"))
    res = await _notify("YES", "yes")
    assert res["notification_id"] in repo.rows and res["alert_status"] == "FAILED"
