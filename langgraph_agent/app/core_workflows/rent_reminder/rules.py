"""
Rent reminder rules (P5-3), configurable per company (companies.rent_settings,
defaults in ledger.DEFAULT_RULES). Pure: decide() looks only at the charge.

For an open charge, in order:
  * nothing while paid, on hold (charge or tenant), or while a tenant's
    "I paid" claim waits for staff;
  * ESCALATE once rent is `escalate_after_days` overdue (counted after the
    grace period) -- DUE_AND_ESCALATE if the due notice never went out;
  * PRE_DUE `reminder_days_before` days before the due date;
  * DUE on the due date (or the first day it is found unpaid, if the due-date
    notice was missed);
  * FOLLOWUP while overdue (after grace), every `followup_every_days`, at most
    `max_followups` times; none after escalation (staff have it).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Dict, Optional
from zoneinfo import ZoneInfo

NONE, PRE_DUE, DUE, FOLLOWUP, ESCALATE, DUE_AND_ESCALATE = (
    "NONE", "PRE_DUE", "DUE", "FOLLOWUP", "ESCALATE", "DUE_AND_ESCALATE")


@dataclass
class Decision:
    action: str
    reason: str
    days_from_due: int = 0       # negative: before the due date
    days_overdue: int = 0        # after the grace period, never negative


def _d(v: Any, tz: Optional[str] = None) -> Optional[date]:
    """A date; a timezone-aware timestamp becomes the company's local date (a
    reminder sent 08:00 on 2 Jan in Auckland is stamped 1 Jan 19:00 UTC)."""
    if v is None:
        return None
    if isinstance(v, datetime):
        if v.tzinfo is not None and tz:
            try:
                return v.astimezone(ZoneInfo(tz)).date()
            except Exception:
                pass
        return v.date()
    if isinstance(v, date):
        return v
    return date.fromisoformat(str(v)[:10])


def decide(charge: Dict[str, Any], today: date) -> Decision:
    r = charge.get("rules") or {}
    due = _d(charge["due_date"])
    days = (today - due).days
    grace = int(r.get("grace_period_days") or 0)
    overdue = max(0, days - grace)

    def out(action, reason):
        return Decision(action, reason, days, overdue)

    if charge.get("status") not in ("DUE", "PARTIALLY_PAID") or float(charge.get("balance") or 0) <= 0:
        return out(NONE, "paid")
    if charge.get("on_hold"):
        return out(NONE, "charge on hold")
    if charge.get("tenant_hold"):
        return out(NONE, "tenant on hold")
    if charge.get("claim_pending"):
        return out(NONE, "payment claim waiting for staff")

    escalate_after = int(r.get("escalate_after_days") or 0)
    if escalate_after and overdue >= escalate_after and not charge.get("escalated_at"):
        if not charge.get("due_reminder_at"):
            return out(DUE_AND_ESCALATE, f"{overdue} days overdue and the due notice never went out")
        return out(ESCALATE, f"{overdue} days overdue (escalate after {escalate_after})")

    if days < 0:
        before = int(r.get("reminder_days_before") or 0)
        if before and -days <= before and not charge.get("pre_due_reminder_at") and not charge.get("due_reminder_at"):
            return out(PRE_DUE, f"due in {-days} days")
        return out(NONE, "not due yet")

    if not charge.get("due_reminder_at"):
        if r.get("remind_on_due_date", True) or overdue > 0:
            return out(DUE, "due today" if days == 0 else f"due {days} days ago, no due notice yet")
        return out(NONE, "within grace period, due-date reminder off")

    if overdue <= 0:
        return out(NONE, "within grace period")
    if charge.get("escalated_at"):
        return out(NONE, "escalated: with staff")
    if int(charge.get("followup_count") or 0) >= int(r.get("max_followups") or 0):
        return out(NONE, "maximum follow-ups sent")
    tz = charge.get("company_timezone")
    last = _d(charge.get("last_followup_at"), tz) or _d(charge.get("due_reminder_at"), tz)
    every = int(r.get("followup_every_days") or 1)
    if last is None or (today - last).days >= every:
        return out(FOLLOWUP, f"{overdue} days overdue")
    return out(NONE, f"next follow-up {every - (today - last).days} day(s) from now")
