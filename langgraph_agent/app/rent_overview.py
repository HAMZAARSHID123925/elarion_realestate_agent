"""
Rent page data (P5-9): GET /api/v1/rent/overview.

  owing        open charges: tenant, property, due date, days overdue, balance in
               its currency, hold, reminders so far, escalation, pending claim,
               and what the daily scan will do next (rules.decide)
  claims       "I paid" messages waiting for staff to confirm or reject
  reminders    rent reminders logged in the last 30 days (sent or not)
  escalations  open RENT_OVERDUE escalations
  decisions    the latest confirmed / rejected payments
  companies    currency, reminder rules and payment methods
  counts       the tiles at the top; outstanding is per currency
"""
from __future__ import annotations

from typing import Any, Dict, List

import psycopg
from psycopg.rows import dict_row

from app.core_workflows.rent_reminder import ledger, rules

NEXT_STEP = {
    rules.PRE_DUE: "Pre-due reminder at the next scan",
    rules.DUE: "Due-date reminder at the next scan",
    rules.FOLLOWUP: "Follow-up at the next scan",
    rules.ESCALATE: "Escalates at the next scan",
    rules.DUE_AND_ESCALATE: "Reminder and escalation at the next scan",
}


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else v


def _f(v):
    return float(v) if v is not None else None


def next_step(charge: Dict[str, Any], today) -> Dict[str, str]:
    d = rules.decide(charge, today)
    return {"action": d.action, "text": NEXT_STEP.get(d.action) or d.reason[:1].upper() + d.reason[1:]}


async def overview(limit: int = 100) -> Dict[str, Any]:
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(
                "SELECT x.*, e.status AS escalation_status FROM (" + ledger.CHARGE_SQL +
                " WHERE c.status IN ('DUE','PARTIALLY_PAID')) x "
                "LEFT JOIN human_escalations e ON e.escalation_id = x.escalation_id "
                "ORDER BY x.due_date, x.charge_id LIMIT %s", (limit,))
            charges = [ledger._charge_row(r) for r in await cur.fetchall()]
            await cur.execute(
                """SELECT p.payment_id, p.charge_id, p.lease_id, p.tenant_id, t.name AS tenant_name, p.amount, p.currency,
                          p.method, p.reference, p.paid_on, p.claim_text, p.channel, p.created_at, p.updated_at,
                          jsonb_array_length(COALESCE(p.details->'messages', '[]'::jsonb)) AS messages,
                          c.due_date, (c.amount - c.amount_paid) AS charge_balance, COALESCE(pr.address, pr.title) AS property_address
                   FROM rent_payments p JOIN tenants t ON t.tenant_id = p.tenant_id
                   LEFT JOIN rent_charges c ON c.charge_id = p.charge_id
                   LEFT JOIN leases l ON l.lease_id = p.lease_id
                   LEFT JOIN properties pr ON pr.property_id = l.property_id
                   WHERE p.status = 'CLAIMED' ORDER BY p.created_at""")
            claims = await cur.fetchall()
            await cur.execute(
                """SELECT r.reminder_id, r.charge_id, r.lease_id, r.tenant_id, t.name AS tenant_name, r.kind, r.channel,
                          r.status, r.mode, r.template, r.error_message, r.sent_at, c.due_date, c.currency, c.amount
                   FROM rent_reminders r JOIN tenants t ON t.tenant_id = r.tenant_id
                   LEFT JOIN rent_charges c ON c.charge_id = r.charge_id
                   WHERE r.sent_at >= now() - interval '30 days' ORDER BY r.sent_at DESC LIMIT 50""")
            reminders = await cur.fetchall()
            await cur.execute(
                """SELECT e.escalation_id, e.lease_id, e.tenant_id, t.name AS tenant_name, e.description, e.status,
                          e.escalation_priority, e.created_at
                   FROM human_escalations e LEFT JOIN tenants t ON t.tenant_id = e.tenant_id
                   WHERE e.escalation_reason = 'RENT_OVERDUE' AND e.status NOT IN ('RESOLVED','CLOSED','REJECTED')
                   ORDER BY e.created_at DESC LIMIT 50""")
            escalations = await cur.fetchall()
            await cur.execute(
                """SELECT p.payment_id, p.lease_id, t.name AS tenant_name, p.amount, p.currency, p.status, p.source,
                          p.decided_by, p.decided_at, p.decision_note
                   FROM rent_payments p JOIN tenants t ON t.tenant_id = p.tenant_id
                   WHERE p.status IN ('CONFIRMED','REJECTED') ORDER BY p.decided_at DESC NULLS LAST LIMIT 15""")
            decisions = await cur.fetchall()
            await cur.execute("SELECT company_id, name, currency, timezone, rent_settings, payment_methods FROM companies "
                              "ORDER BY company_id")
            companies = await cur.fetchall()

    owing: List[Dict[str, Any]] = []
    outstanding: Dict[str, float] = {}
    for c in charges:
        today = ledger.local_today(c.get("company_timezone"))
        due = ledger._to_date(c["due_date"])
        outstanding[c["currency"]] = round(outstanding.get(c["currency"], 0) + c["balance"], 2)
        owing.append({
            "charge_id": c["charge_id"], "lease_id": c["lease_id"], "tenant_id": c["tenant_id"],
            "tenant_name": c.get("tenant_name"), "property_address": c.get("property_address"), "unit_id": c.get("unit_id"),
            "due_date": due.isoformat(), "days_overdue": (today - due).days, "amount": c["amount"],
            "amount_paid": c["amount_paid"], "balance": c["balance"], "currency": c["currency"], "status": c["status"],
            "on_hold": bool(c["on_hold"]), "hold_reason": c.get("hold_reason"), "tenant_hold": bool(c["tenant_hold"]),
            "claim_pending": bool(c["claim_pending"]), "pre_due_reminder_at": _iso(c.get("pre_due_reminder_at")),
            "due_reminder_at": _iso(c.get("due_reminder_at")), "last_followup_at": _iso(c.get("last_followup_at")),
            "followup_count": c.get("followup_count") or 0, "escalation_id": c.get("escalation_id"),
            "escalation_status": c.get("escalation_status"), "next_step": next_step(c, today),
        })
    for rows in (claims, reminders, escalations, decisions):
        for r in rows:
            for k, v in list(r.items()):
                if k in ("amount", "charge_balance"):
                    r[k] = _f(v)
                elif hasattr(v, "isoformat"):
                    r[k] = v.isoformat()
    for co in companies:
        co["rent_settings"] = ledger._jsonish(co["rent_settings"], {})
        co["rules"] = ledger.rules_for(co["rent_settings"])
        co["payment_methods"] = ledger._jsonish(co["payment_methods"], [])
    return {
        "owing": owing, "claims": claims, "reminders": reminders, "escalations": escalations,
        "decisions": decisions, "companies": companies,
        "counts": {
            "tenants_owing": len({o["tenant_id"] for o in owing}),
            "overdue": sum(1 for o in owing if o["days_overdue"] > 0),
            "outstanding_by_currency": outstanding,
            "reminders_sent_30d": sum(1 for r in reminders if r["status"] == "SENT"),
            "reminders_not_sent_30d": sum(1 for r in reminders if r["status"] != "SENT"),
            "claims_pending": len(claims),
            "escalations_open": len(escalations),
            "on_hold": sum(1 for o in owing if o["on_hold"] or o["tenant_hold"]),
        },
    }
