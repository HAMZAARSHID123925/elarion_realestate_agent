"""
Step 9: the maintenance SLA monitor checks every OPEN ticket without a
committed vendor (including NEEDS_MANUAL_ASSIGNMENT), alerts once per SLA
level (migration 006 columns), and runs as a job on the dev branch.
"""
import asyncio
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import app.jobs.maintenance_monitor as mm  # noqa: E402


def _t(tid, urgency, hours, assignment="NEEDS_MANUAL_ASSIGNMENT", level=None):
    return {"ticket_id": tid, "urgency": urgency, "assignment_status": assignment, "status": "OPEN",
            "created_at": datetime.now(timezone.utc) - timedelta(hours=hours), "category": "plumbing",
            "description": "leak", "escalation_level": level}


@pytest.fixture
def run(monkeypatch):
    alerts, escalations = [], []

    def go(tickets):
        class Repo:
            async def list_unassigned_open_tickets(self, *a, **k):
                return tickets

            async def record_ticket_escalation(self, tid, level):
                escalations.append((tid, level))
        monkeypatch.setattr(mm, "maintenance_repository", Repo())
        monkeypatch.setattr(mm.alert_service, "send_maintenance_emergency_alert",
                            lambda **kw: alerts.append(kw["ticket_id"]) or {"status": "DISPATCHED"})
        return asyncio.get_event_loop().run_until_complete(mm.check_stale_maintenance_tickets())
    return go, alerts, escalations


def test_manual_assignment_tickets_are_checked(run):
    go, alerts, escalations = run
    summary = go([_t("E1", "emergency", 2), _t("S1", "medium", 30), _t("S2", "medium", 3),
                  _t("U1", "low", 30, assignment=None)])
    assert alerts == ["E1", "S1", "U1"]
    assert escalations == [("E1", "EMERGENCY_SLA"), ("S1", "STANDARD_SLA"), ("U1", "STANDARD_SLA")]
    assert summary["healthy"] == 1


def test_already_escalated_is_not_alerted_again(run):
    go, alerts, _ = run
    summary = go([_t("E1", "emergency", 5, level="EMERGENCY_SLA"), _t("S1", "medium", 48, level="STANDARD_SLA")])
    assert alerts == [] and summary["deduplicated_skips"] == 2


def test_assigned_ticket_is_healthy(run):
    go, alerts, _ = run
    go([_t("A1", "emergency", 10, assignment="ASSIGNED")])
    assert alerts == []


def test_standard_alert_wording(monkeypatch):
    from app.jobs.alerts import AlertService
    posted = []
    monkeypatch.setattr(AlertService, "_post_team_webhook", lambda self, msg, meta: posted.append(msg) or "LOGGED_ONLY")
    rec = AlertService().send_maintenance_emergency_alert("TKT-1", "plumbing", "leak", "medium", 30.0)
    assert posted[0].startswith("SLA breach: Ticket TKT-1") and "24-hour" in posted[0]
    assert rec["severity"] == "HIGH"
    AlertService().send_maintenance_emergency_alert("TKT-2", "gas", "gas", "emergency", 2.0)
    assert posted[1].startswith("SLA breach: EMERGENCY ticket TKT-2") and "1-hour" in posted[1]


# ── Integration: the registered job on the dev branch ────────────────────────

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_sla_job_runs_on_dev_branch(monkeypatch):
    import psycopg
    from app.jobs.registry import run_registered_job

    url = os.environ["DATABASE_URL"]
    posted = []
    monkeypatch.setattr(mm.alert_service, "_post_team_webhook", lambda msg, meta: posted.append(meta) or "LOGGED_ONLY")
    tid = f"TKT-pyt{uuid.uuid4().hex[:6]}"
    with psycopg.connect(url) as c:
        c.execute("""INSERT INTO maintenance_tickets (ticket_id, tenant_id, property_id, unit_id, category,
                     description, urgency, status, source_channel, created_by, idempotency_key,
                     assignment_status, created_at) VALUES (%s,'T-TEST-01','P-TEST-01','U-TEST-01','pytest-sla',
                     'pytest SLA','emergency','OPEN','api','pytest',%s,'NEEDS_MANUAL_ASSIGNMENT',
                     now() - interval '3 hours')""", (tid, tid))
        c.commit()
    try:
        first = await run_registered_job("maintenance_sla_monitor")
        assert first.get("status") not in ("FAILED", "DEAD_LETTER"), first
        assert tid in [m["ticket_id"] for m in posted]
        with psycopg.connect(url) as c:
            level = c.execute("SELECT escalation_level, last_escalated_at IS NOT NULL FROM maintenance_tickets "
                              "WHERE ticket_id=%s", (tid,)).fetchone()
        assert level == ("EMERGENCY_SLA", True)
        posted.clear()
        await run_registered_job("maintenance_sla_monitor")          # second run: no duplicate alert
        assert tid not in [m["ticket_id"] for m in posted]
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM ticket_status_log WHERE ticket_id=%s", (tid,))
            c.execute("DELETE FROM maintenance_tickets WHERE ticket_id=%s", (tid,))
            c.commit()
