"""P5-3: rent reminder rules (pure). Defaults: 3 days before, on the due date,
grace 0, follow-up every 2 days (max 3), escalate after 5 overdue days."""
from datetime import date, timedelta

import pytest

from app.core_workflows.rent_reminder import ledger, rules

DUE = date(2026, 12, 1)


def charge(**kw):
    c = {"charge_id": 1, "status": "DUE", "balance": 55000.0, "due_date": DUE, "rules": ledger.rules_for({}),
         "on_hold": False, "tenant_hold": False, "claim_pending": False, "pre_due_reminder_at": None,
         "due_reminder_at": None, "last_followup_at": None, "followup_count": 0, "escalated_at": None}
    c.update(kw)
    return c


def at(days):  # a date relative to the due date
    return DUE + timedelta(days=days)


@pytest.mark.parametrize("day,kw,action", [
    (-5, {}, rules.NONE),
    (-3, {}, rules.PRE_DUE),
    (-1, {}, rules.PRE_DUE),
    (-1, {"pre_due_reminder_at": at(-3)}, rules.NONE),
    (0, {"pre_due_reminder_at": at(-3)}, rules.DUE),
    (0, {"due_reminder_at": at(0)}, rules.NONE),
    (1, {"due_reminder_at": at(0)}, rules.NONE),                  # follow-up every 2 days
    (2, {"due_reminder_at": at(0)}, rules.FOLLOWUP),
    (3, {"due_reminder_at": at(0), "last_followup_at": at(2), "followup_count": 1}, rules.NONE),
    (4, {"due_reminder_at": at(0), "last_followup_at": at(2), "followup_count": 1}, rules.FOLLOWUP),
    (5, {"due_reminder_at": at(0), "last_followup_at": at(4), "followup_count": 2}, rules.ESCALATE),
    (8, {"due_reminder_at": at(0), "escalated_at": at(5), "followup_count": 2}, rules.NONE),
    (3, {}, rules.DUE),                                           # due notice missed: send it now
    (6, {}, rules.DUE_AND_ESCALATE),
])
def test_default_rules(day, kw, action):
    assert rules.decide(charge(**kw), at(day)).action == action


@pytest.mark.parametrize("kw,reason", [
    ({"status": "PAID", "balance": 0}, "paid"),
    ({"balance": 0}, "paid"),
    ({"on_hold": True}, "charge on hold"),
    ({"tenant_hold": True}, "tenant on hold"),
    ({"claim_pending": True}, "payment claim waiting for staff"),
])
def test_nothing_is_sent(kw, reason):
    d = rules.decide(charge(**kw), at(7))
    assert d.action == rules.NONE and d.reason == reason


def test_grace_period_delays_followups_and_escalation():
    r = ledger.rules_for({"grace_period_days": 3})
    c = charge(rules=r, due_reminder_at=at(0))
    assert rules.decide(c, at(3)).action == rules.NONE           # still within grace
    assert rules.decide(c, at(4)).action == rules.FOLLOWUP       # 1 day overdue
    assert rules.decide(charge(rules=r, due_reminder_at=at(0), followup_count=1, last_followup_at=at(6)), at(8)).action == rules.ESCALATE


def test_company_rules_are_used():
    r = ledger.rules_for({"reminder_days_before": 0, "escalate_after_days": 10, "max_followups": 1})
    assert rules.decide(charge(rules=r), at(-1)).action == rules.NONE
    c = charge(rules=r, due_reminder_at=at(0), followup_count=1, last_followup_at=at(2))
    assert rules.decide(c, at(6)).action == rules.NONE           # max follow-ups reached, not yet 10 days
    assert rules.decide(c, at(10)).action == rules.ESCALATE


def test_partially_paid_still_reminds():
    assert rules.decide(charge(status="PARTIALLY_PAID", balance=5000.0, due_reminder_at=at(0)), at(2)).action == rules.FOLLOWUP
