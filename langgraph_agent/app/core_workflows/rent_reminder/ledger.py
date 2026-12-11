"""
Rent ledger on Neon (P5-2, H2): rent_charges, rent_payments, rent_reminders,
companies. Replaces the old local-file rent store.

A charge is one month's rent for one lease (UNIQUE lease_id + due_date). Its
balance is amount - amount_paid; amount_paid only grows when staff record or
confirm a payment -- a tenant's "I paid" is a CLAIMED payment until then.
"""
from __future__ import annotations

import calendar
import json
import os
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

from app.money import resolve_currency

OPEN_STATUSES = ("DUE", "PARTIALLY_PAID")

# Code defaults for the per-company rules (companies.rent_settings overrides any key).
DEFAULT_RULES: Dict[str, Any] = {
    "reminder_days_before": 3,      # reminder N days before the due date (0 = none)
    "remind_on_due_date": True,     # reminder on the due date
    "grace_period_days": 0,         # days after the due date before rent counts as overdue
    "followup_every_days": 2,       # overdue follow-up interval
    "max_followups": 3,             # follow-ups before only the escalation is left
    "escalate_after_days": 5,       # escalate when overdue (after grace) this many days
    "due_day": None,                # day of month rent is due; None = the lease start day
    "ledger_start_date": None,      # no charges generated before this date (default: company created)
}


def _url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


def rules_for(company_settings: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    out = dict(DEFAULT_RULES)
    for k, v in (company_settings or {}).items():
        if k in DEFAULT_RULES and v is not None:
            out[k] = v
    return out


def _to_date(v: Any) -> Optional[date]:
    if v is None:
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    return date.fromisoformat(str(v)[:10])


def due_date_in_month(year: int, month: int, due_day: int) -> date:
    """The due day in that month, clamped to the month's last day (31 -> 28/29/30)."""
    return date(year, month, min(int(due_day), calendar.monthrange(year, month)[1]))


def candidate_due_dates(today: date, lease_start: date, lease_end: Optional[date], due_day: Optional[int],
                        lookahead_days: int, ledger_start: Optional[date]) -> List[date]:
    """Due dates that should have a charge by `today`: last month's, this month's
    and next month's, kept when the lease has started, the date is not after the
    lease end (a lease still active after its end date is a holdover and keeps
    paying), not before the ledger start, and not further ahead than the lookahead."""
    day = int(due_day or lease_start.day)
    out = []
    for dm in (-1, 0, 1):
        y, m = today.year, today.month + dm
        if m == 0:
            y, m = y - 1, 12
        elif m == 13:
            y, m = y + 1, 1
        d = due_date_in_month(y, m, day)
        if d < lease_start or (ledger_start and d < ledger_start):
            continue
        if (d - today).days > lookahead_days:
            continue
        out.append(d)
    return out


ACCOUNT_SQL = """
SELECT l.lease_id, l.tenant_id, l.property_id, l.unit_id, l.lease_start_date, l.lease_end_date,
       l.monthly_rent, l.status AS lease_status,
       t.name AS tenant_name, t.phone_or_email AS tenant_contact, COALESCE(t.manual_hold, FALSE) AS tenant_hold,
       COALESCE(p.address, p.title) AS property_address,
       co.company_id, co.currency AS company_currency, p.currency AS property_currency,
       co.rent_settings, co.payment_methods, co.created_at AS company_created_at, co.timezone AS company_timezone
FROM   leases l
JOIN   tenants t ON t.tenant_id = l.tenant_id
LEFT JOIN properties p ON p.property_id = l.property_id
LEFT JOIN companies co ON co.company_id = COALESCE(p.company_id, 'C-DEFAULT')
"""


def _jsonish(v, default):
    if v is None:
        return default
    return json.loads(v) if isinstance(v, str) else v


def _lease_row(r: Dict[str, Any]) -> Dict[str, Any]:
    r = dict(r)
    r["rent_settings"] = _jsonish(r.get("rent_settings"), {})
    r["payment_methods"] = _jsonish(r.get("payment_methods"), [])
    r["currency"] = resolve_currency(r.get("property_currency"), r.get("company_currency"))
    r["rules"] = rules_for(r["rent_settings"])
    return r


async def active_leases(conn, lease_ids: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    async with conn.cursor(row_factory=dict_row) as cur:
        if lease_ids:
            await cur.execute(ACCOUNT_SQL + " WHERE lower(l.status) = 'active' AND l.lease_id = ANY(%s) "
                              "ORDER BY l.lease_id", (list(lease_ids),))
        else:
            await cur.execute(ACCOUNT_SQL + " WHERE lower(l.status) = 'active' ORDER BY l.lease_id")
        return [_lease_row(r) for r in await cur.fetchall()]


def local_today(tz_name: Optional[str]) -> date:
    """Today in the company's time zone (UTC if unknown)."""
    from zoneinfo import ZoneInfo
    try:
        return datetime.now(ZoneInfo(tz_name or "UTC")).date()
    except Exception:
        return datetime.now(timezone.utc).date()


async def ensure_charges(today: Optional[date] = None, conn=None,
                         lease_ids: Optional[List[str]] = None) -> Dict[str, Any]:
    """Creates the missing charges for every active lease, or only `lease_ids`
    (idempotent). `today` defaults to each company's local date."""
    own = conn is None
    conn = conn or await psycopg.AsyncConnection.connect(_url())
    created, skipped = [], []
    try:
        for lease in await active_leases(conn, lease_ids):
            rules = lease["rules"]
            lease_today = today or local_today(lease.get("company_timezone"))
            if not lease.get("currency") or lease.get("monthly_rent") is None or not lease.get("lease_start_date"):
                skipped.append({"lease_id": lease["lease_id"], "reason": "no currency, rent or start date"})
                continue
            ledger_start = _to_date(rules.get("ledger_start_date")) or _to_date(lease.get("company_created_at"))
            for due in candidate_due_dates(lease_today, _to_date(lease["lease_start_date"]), _to_date(lease.get("lease_end_date")),
                                           rules.get("due_day"), int(rules.get("reminder_days_before") or 0),
                                           ledger_start):
                cur = await conn.execute(
                    """INSERT INTO rent_charges (lease_id, tenant_id, property_id, company_id, due_date, amount, currency)
                       VALUES (%s, %s, %s, %s, %s, %s, %s)
                       ON CONFLICT (lease_id, due_date) DO NOTHING RETURNING charge_id""",
                    (lease["lease_id"], lease["tenant_id"], lease.get("property_id"), lease.get("company_id"),
                     due, lease["monthly_rent"], lease["currency"]))
                row = await cur.fetchone()
                if row:
                    created.append({"charge_id": row[0], "lease_id": lease["lease_id"], "due_date": due.isoformat()})
        await conn.commit()
    finally:
        if own:
            await conn.close()
    return {"created": created, "skipped": skipped}


CHARGE_SQL = """
SELECT c.*, (c.amount - c.amount_paid) AS balance,
       t.name AS tenant_name, t.phone_or_email AS tenant_contact, COALESCE(t.manual_hold, FALSE) AS tenant_hold,
       l.unit_id, l.monthly_rent, COALESCE(p.address, p.title) AS property_address,
       co.rent_settings, co.payment_methods, co.timezone AS company_timezone,
       EXISTS (SELECT 1 FROM rent_payments rp WHERE rp.charge_id = c.charge_id AND rp.status = 'CLAIMED') AS claim_pending
FROM   rent_charges c
JOIN   tenants t ON t.tenant_id = c.tenant_id
JOIN   leases l ON l.lease_id = c.lease_id
LEFT JOIN properties p ON p.property_id = c.property_id
LEFT JOIN companies co ON co.company_id = COALESCE(c.company_id, 'C-DEFAULT')
"""


def _charge_row(r: Dict[str, Any]) -> Dict[str, Any]:
    r = dict(r)
    for k in ("amount", "amount_paid", "balance", "monthly_rent"):
        if r.get(k) is not None:
            r[k] = float(r[k])
    r["rent_settings"] = _jsonish(r.get("rent_settings"), {})
    r["payment_methods"] = _jsonish(r.get("payment_methods"), [])
    r["notes"] = _jsonish(r.get("notes"), [])
    r["rules"] = rules_for(r["rent_settings"])
    return r


async def open_charges(conn=None) -> List[Dict[str, Any]]:
    own = conn is None
    conn = conn or await psycopg.AsyncConnection.connect(_url())
    try:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(CHARGE_SQL + " WHERE c.status IN ('DUE', 'PARTIALLY_PAID') ORDER BY c.due_date, c.charge_id")
            return [_charge_row(r) for r in await cur.fetchall()]
    finally:
        if own:
            await conn.close()


async def get_charge(charge_id: int, conn=None) -> Optional[Dict[str, Any]]:
    own = conn is None
    conn = conn or await psycopg.AsyncConnection.connect(_url())
    try:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(CHARGE_SQL + " WHERE c.charge_id = %s", (charge_id,))
            r = await cur.fetchone()
            return _charge_row(r) if r else None
    finally:
        if own:
            await conn.close()


REMINDER_STAMP = {"PRE_DUE": "pre_due_reminder_at = now()", "DUE": "due_reminder_at = now()",
                  "FOLLOWUP": "last_followup_at = now(), followup_count = followup_count + 1"}


async def record_reminder(charge: Dict[str, Any], kind: str, *, channel: Optional[str], recipient: Optional[str],
                          status: str, mode: Optional[str], template: Optional[str], message: Optional[str],
                          error: Optional[str]) -> int:
    """Logs the reminder; stamps the charge only when it was really sent (else the next scan retries)."""
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        cur = await conn.execute(
            """INSERT INTO rent_reminders (charge_id, lease_id, tenant_id, kind, channel, recipient, status, mode,
                                           template, message, error_message)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING reminder_id""",
            (charge["charge_id"], charge["lease_id"], charge["tenant_id"], kind, channel, recipient, status, mode,
             template, message, error))
        reminder_id = (await cur.fetchone())[0]
        if status == "SENT":
            await conn.execute(f"UPDATE rent_charges SET {REMINDER_STAMP[kind]}, updated_at = now() WHERE charge_id = %s",
                               (charge["charge_id"],))
        await conn.commit()
        return reminder_id


async def mark_escalated(charge_id: int, escalation_id: Optional[int]) -> None:
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        await conn.execute("UPDATE rent_charges SET escalated_at = now(), escalation_id = %s, updated_at = now() "
                           "WHERE charge_id = %s", (escalation_id, charge_id))
        await conn.commit()


async def add_note(charge_id: int, note: Dict[str, Any]) -> None:
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        await conn.execute("UPDATE rent_charges SET notes = notes || %s::jsonb, updated_at = now() WHERE charge_id = %s",
                           (json.dumps([note], default=str), charge_id))
        await conn.commit()


async def set_hold(charge_id: int, on_hold: bool, reason: Optional[str]) -> bool:
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        cur = await conn.execute("UPDATE rent_charges SET on_hold = %s, hold_reason = %s, updated_at = now() "
                                 "WHERE charge_id = %s RETURNING charge_id", (on_hold, reason if on_hold else None, charge_id))
        ok = await cur.fetchone() is not None
        await conn.commit()
        return ok


async def tenant_account(tenant_id: str) -> Optional[Dict[str, Any]]:
    """What the tenant owes: active lease, open charges (oldest first), the next
    charge, pending claims, and the company's payment methods. None if no active lease."""
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(ACCOUNT_SQL + " WHERE l.tenant_id = %s AND lower(l.status) = 'active' "
                              "ORDER BY l.lease_end_date ASC NULLS LAST LIMIT 1", (tenant_id,))
            lease = await cur.fetchone()
            if not lease:
                return None
            lease = _lease_row(lease)
            await cur.execute(CHARGE_SQL + " WHERE c.lease_id = %s ORDER BY c.due_date", (lease["lease_id"],))
            charges = [_charge_row(r) for r in await cur.fetchall()]
            await cur.execute("SELECT * FROM rent_payments WHERE lease_id = %s ORDER BY created_at DESC LIMIT 10",
                              (lease["lease_id"],))
            payments = await cur.fetchall()
    for p in payments:
        if p.get("amount") is not None:
            p["amount"] = float(p["amount"])
    open_ = [c for c in charges if c["status"] in OPEN_STATUSES and c["balance"] > 0]
    today = date.today()
    upcoming = [c for c in charges if c["status"] in OPEN_STATUSES and _to_date(c["due_date"]) >= today]
    return {
        "lease": lease, "currency": lease["currency"], "charges": charges, "open_charges": open_,
        "balance": round(sum(c["balance"] for c in open_), 2),
        "overdue": [c for c in open_ if _to_date(c["due_date"]) < today],
        "next_charge": upcoming[0] if upcoming else None,
        "pending_claims": [p for p in payments if p["status"] == "CLAIMED"],
        "payments": payments, "payment_methods": lease["payment_methods"],
    }


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


SUMMARY_SQL = """
SELECT t.tenant_id, t.name AS tenant_name, COALESCE(t.manual_hold, FALSE) AS manual_hold,
       COALESCE(SUM(c.amount - c.amount_paid) FILTER (WHERE c.status IN ('DUE','PARTIALLY_PAID')), 0) AS balance,
       MIN(c.due_date) FILTER (WHERE c.status IN ('DUE','PARTIALLY_PAID')) AS oldest_due,
       BOOL_OR(c.status = 'PARTIALLY_PAID') AS partly_paid,
       MAX(c.currency) AS currency,
       BOOL_OR(c.on_hold AND c.status IN ('DUE','PARTIALLY_PAID')) AS charge_hold,
       BOOL_OR(c.escalated_at IS NOT NULL AND c.status IN ('DUE','PARTIALLY_PAID')) AS escalated,
       (SELECT lower(r.kind) || ' ' || lower(r.status) FROM rent_reminders r WHERE r.tenant_id = t.tenant_id
         ORDER BY r.sent_at DESC NULLS LAST, r.reminder_id DESC LIMIT 1) AS last_reminder,
       (SELECT MAX(r.sent_at) FROM rent_reminders r WHERE r.tenant_id = t.tenant_id AND r.status = 'SENT') AS last_reminder_at,
       (SELECT MAX(COALESCE(p.paid_on::timestamptz, p.decided_at)) FROM rent_payments p
         WHERE p.tenant_id = t.tenant_id AND p.status = 'CONFIRMED') AS last_payment_at,
       EXISTS (SELECT 1 FROM rent_payments p WHERE p.tenant_id = t.tenant_id AND p.status = 'CLAIMED') AS claim_pending
FROM tenants t
LEFT JOIN rent_charges c ON c.tenant_id = t.tenant_id
"""


async def rent_summaries(tenant_ids: Optional[List[str]] = None, overdue_before: Optional[date] = None
                         ) -> Dict[str, Dict[str, Any]]:
    """Per tenant, from the ledger: balance, currency, oldest unpaid due date,
    status (paid | due | overdue | partially_paid | no_charges), hold, last
    reminder and last confirmed payment. overdue_before keeps only tenants with
    an open charge due before that date."""
    where, params = [], []
    if tenant_ids is not None:
        where.append("t.tenant_id = ANY(%s)")
        params.append(list(tenant_ids))
    sql = SUMMARY_SQL + (" WHERE " + " AND ".join(where) if where else "") + " GROUP BY t.tenant_id, t.name, t.manual_hold"
    if overdue_before is not None:
        sql += " HAVING MIN(c.due_date) FILTER (WHERE c.status IN ('DUE','PARTIALLY_PAID')) < %s"
        params.append(overdue_before)
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(sql + " ORDER BY 5 NULLS LAST", params)
            rows = await cur.fetchall()
    today = date.today()
    out = {}
    for r in rows:
        r["balance"] = float(r["balance"] or 0)
        oldest = r["oldest_due"]
        if oldest is None:
            r["payment_status"] = "paid" if r["last_payment_at"] else "no_charges"
        elif r["partly_paid"]:
            r["payment_status"] = "partially_paid"
        else:
            r["payment_status"] = "overdue" if oldest < today else "due"
        r["hold"] = bool(r["manual_hold"] or r["charge_hold"])
        out[r["tenant_id"]] = r
    return out
