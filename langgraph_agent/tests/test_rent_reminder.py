"""
Comprehensive Test Suite for Rent Reminder & Human Escalation Workflows.
Tests state transitions, pure decision logic, joining date relative cycles, database updates, and background scheduler execution.
"""
import pytest
import sqlite3
import os
import sys
import asyncio
from datetime import date

# Ensure root directories are on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from database.rent_models import seed_sample_tenants, get_tenant_by_id, get_db_path
from app.core_workflows.rent_reminder.nodes import reminder_decision_node, payment_check_node
from app.core_workflows.rent_reminder.graph import rent_reminder_graph
from app.core_workflows.rent_reminder.scheduler import run_daily_rent_reminder_workflow, AutomatedRentScheduler

TEST_DB = os.path.join(os.path.dirname(__file__), "test_rent.db")

@pytest.fixture(autouse=True)
def setup_test_db():
    """Sets up a clean test database with 5 sample tenants before each test."""
    os.environ["DB_PATH"] = TEST_DB
    seed_sample_tenants(db_path=TEST_DB)
    yield
    if os.path.exists(TEST_DB):
        os.remove(TEST_DB)

@pytest.fixture(autouse=True)
def mock_outbound(monkeypatch):
    """Never send real WhatsApp/Email/webhook traffic from tests."""
    import app.core_workflows.rent_reminder.notifications as rr_notif
    from app.jobs.alerts import AlertService
    sent = {"tenant": [], "manager": []}

    async def fake_dispatch(recipient, subject, body, channel="email"):
        sent["tenant"].append({"recipient": recipient, "channel": channel, "subject": subject, "body": body})
        return {"success": True, "status": "SENT", "channel": channel, "recipient": recipient, "message_id": "test"}

    def fake_webhook(message, metadata):
        sent["manager"].append({"message": message, "metadata": metadata})
        return "DISPATCHED"

    monkeypatch.setattr(rr_notif, "dispatch_reminder", fake_dispatch)
    monkeypatch.setattr(AlertService, "_post_team_webhook", staticmethod(fake_webhook))
    return sent


def test_decision_node_unit_tests():
    """Tests all pure rule decisions in reminder_decision_node."""
    # Test Ali Ahmed (Joined 1st): Day 30 Billing Cycle Reminder #1
    state_1 = {
        "tenant_id": "T-101",
        "joining_date": "2026-07-01",
        "rent_due_date": "2026-07-31",
        "days_overdue": 5,
        "reminder_30_sent_at": None,
        "payment_status": "overdue",
        "manual_hold": False,
        "current_date": "2026-08-05",
        "logs": []
    }
    result_1 = reminder_decision_node(state_1)
    assert result_1["action"] == "SEND_REMINDER"

    # Test Furqan Khan (Joined 11th): Days 31-35 Unpaid Warning Notice #2
    state_2 = {
        "tenant_id": "T-102",
        "joining_date": "2026-07-11",
        "rent_due_date": "2026-08-10",
        "days_overdue": 0,
        "reminder_30_sent_at": "2026-08-01",
        "reminder_5_sent_at": None,
        "payment_status": "reminder_sent",
        "manual_hold": False,
        "current_date": "2026-08-05",
        "logs": []
    }
    result_2 = reminder_decision_node(state_2)
    assert result_2["action"] == "SEND_FOLLOWUP"

    # Test Day 36+ Direct Human Escalation
    state_3 = {
        "tenant_id": "T-103",
        "joining_date": "2026-06-20",
        "rent_due_date": "2026-07-20",
        "days_overdue": 16,
        "reminder_30_sent_at": "2026-07-20",
        "reminder_5_sent_at": "2026-07-26",
        "human_escalated": False,
        "response_received": False,
        "payment_status": "followup_sent",
        "manual_hold": False,
        "current_date": "2026-08-05",
        "logs": []
    }
    result_3 = reminder_decision_node(state_3)
    assert result_3["action"] == "ESCALATE"

    # Test Manual Hold Skip
    state_4 = {
        "tenant_id": "T-104",
        "joining_date": "2026-06-15",
        "rent_due_date": "2026-07-15",
        "days_overdue": 20,
        "manual_hold": True,
        "payment_status": "overdue",
        "current_date": "2026-08-05",
        "logs": []
    }
    result_4 = reminder_decision_node(state_4)
    assert result_4["action"] == "SKIP"

def test_daily_scheduler_batch_execution():
    """Runs full daily workflow scan and checks summary counts & DB state updates."""
    summary = run_daily_rent_reminder_workflow(current_date_str="2026-08-05")

    # Verify summary stats
    assert summary["records_scanned"] == 4  # T-105 is paid, so excluded from overdue query
    assert summary["reminders_sent"] == 1   # T-101 (Ali Ahmed)
    assert summary["followups_sent"] == 1   # T-102 (Furqan Khan - Days 31-35 Warning)
    assert summary["escalated"] == 1        # T-103 (Day 36 Direct Human Escalation)
    assert summary["skipped"] == 1          # T-104 (Manual hold)

    # Verify DB persistence for T-101 (Ali Ahmed: Reminder #1 sent)
    t101 = get_tenant_by_id("T-101", db_path=TEST_DB)
    assert t101["reminder_30_sent_at"] == "2026-08-05"
    assert t101["last_reminder_status"] == "reminder_sent"

    # Verify DB persistence for T-102 (Furqan Khan: Warning Notice #2 sent)
    t102 = get_tenant_by_id("T-102", db_path=TEST_DB)
    assert t102["reminder_5_sent_at"] == "2026-08-05"
    assert t102["last_reminder_status"] == "followup_sent"

    # Verify DB persistence for T-103 (Day 36 Direct Human Escalation)
    t103 = get_tenant_by_id("T-103", db_path=TEST_DB)
    assert t103["human_escalated"] == 1
    assert t103["last_reminder_status"] == "escalated"
    assert "Day 36 Threshold Reached" in t103["escalation_reason"]

def test_reminder_actually_dispatched_to_tenant(mock_outbound):
    """reminder_send_node must hand the message to the channel dispatcher and
    report the dispatcher's real status."""
    out = rent_reminder_graph.invoke({
        "tenant_id": "T-101", "tenant_name": "Ali Ahmed", "tenant_phone": "+923001112233",
        "property_address": "Unit 1", "rent_amount": 45000.0, "rent_due_date": "2026-08-05",
        "current_date": "2026-08-05", "payment_status": "overdue", "logs": [],
    })
    assert out["action"] == "SEND_REMINDER"
    assert out["notification_status"] == "sent"
    assert len(mock_outbound["tenant"]) == 1
    msg = mock_outbound["tenant"][0]
    assert msg["recipient"] == "+923001112233" and msg["channel"] == "whatsapp"
    assert "Ali Ahmed" in msg["body"]


def test_reminder_falls_back_to_email_and_reports_failure(mock_outbound, monkeypatch):
    import app.core_workflows.rent_reminder.notifications as rr_notif

    async def failing(recipient, subject, body, channel="email"):
        return {"success": False, "status": "FAILED", "channel": channel, "recipient": recipient, "error": "boom"}

    monkeypatch.setattr(rr_notif, "dispatch_reminder", failing)
    out = rent_reminder_graph.invoke({
        "tenant_id": "T-101", "tenant_name": "Ali", "tenant_email": "ali@example.com",
        "property_address": "Unit 1", "rent_amount": 45000.0, "rent_due_date": "2026-08-05",
        "current_date": "2026-08-05", "payment_status": "overdue", "logs": [],
    })
    assert out["notification_status"] == "failed"
    assert out["last_reminder_status"] == "send_failed"
    t101 = get_tenant_by_id("T-101", db_path=TEST_DB)
    assert t101["reminder_30_sent_at"] is None  # not stamped -> retried next scan


def test_escalation_alerts_manager(mock_outbound):
    out = rent_reminder_graph.invoke({
        "tenant_id": "T-103", "tenant_name": "Late Tenant", "tenant_phone": "+923000000000",
        "property_address": "Unit 3", "rent_amount": 50000.0, "rent_due_date": "2026-07-29",
        "reminder_30_sent_at": "2026-07-29", "current_date": "2026-08-05",
        "payment_status": "reminder_sent", "logs": [],
    })
    assert out["action"] == "ESCALATE"
    assert out["notification_status"] == "manager_notified"
    assert len(mock_outbound["manager"]) == 1
    assert mock_outbound["manager"][0]["metadata"]["alert_type"] == "HUMAN_TRANSFER_OVERDUE_RENT_DAY36"


def test_far_overdue_without_reminder_sends_notice_and_flags_manager(mock_outbound):
    """Gap fix: 8 days overdue but Reminder #1 never sent -> reminder + manager flag."""
    state = {
        "tenant_id": "T-101", "tenant_name": "Ali", "tenant_phone": "+923001112233",
        "property_address": "Unit 1", "rent_amount": 45000.0, "rent_due_date": "2026-07-28",
        "current_date": "2026-08-05", "payment_status": "overdue", "logs": [],
    }
    assert reminder_decision_node({**state, "days_overdue": 8})["action"] == "SEND_REMINDER_AND_ESCALATE"
    assert reminder_decision_node({**state, "days_overdue": 5})["action"] == "SEND_REMINDER"
    assert reminder_decision_node({**state, "days_overdue": 8, "human_escalated": True})["action"] == "SEND_REMINDER"

    out = rent_reminder_graph.invoke(state)
    assert out["action"] == "SEND_REMINDER_AND_ESCALATE"
    assert len(mock_outbound["tenant"]) == 1
    assert len(mock_outbound["manager"]) == 1
    assert mock_outbound["manager"][0]["metadata"]["alert_type"] == "OVERDUE_RENT_NO_PRIOR_REMINDER"
    assert out["human_escalated"] is True
    t101 = get_tenant_by_id("T-101", db_path=TEST_DB)
    assert t101["reminder_30_sent_at"] == "2026-08-05"
    assert t101["human_escalated"] == 1


def test_automated_rent_scheduler_service():
    """Tests starting and stopping the AutomatedRentScheduler background task."""
    async def run_test():
        scheduler = AutomatedRentScheduler(interval_seconds=1)
        scheduler.start()
        assert scheduler._running is True
        await asyncio.sleep(0.1)
        await scheduler.stop()
        assert scheduler._running is False

    asyncio.run(run_test())

if __name__ == "__main__":
    pytest.main(["-v", __file__])

