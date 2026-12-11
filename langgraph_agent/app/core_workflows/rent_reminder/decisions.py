"""
Staff decisions on rent (P5-6), from the dashboard Rent page:

  * confirm a tenant's payment claim  -> CONFIRMED, applied to the charge(s);
  * reject a claim                    -> REJECTED, nothing applied, reminders resume;
  * mark a charge as paid             -> a staff payment (or the open claim, confirmed);
  * put a charge on hold / release it -> no reminders or escalation while held.

The tenant is told the outcome of confirm / reject / mark-paid on their own
channel (WhatsApp: free text in the 24 h window, else the approved
rent_update template; email otherwise). Every decision is audited
(RENT_PAYMENT_DECISION / RENT_HOLD) and noted on the conversation transcript.
A charge that becomes fully paid closes its open RENT_OVERDUE escalation.
"""
from __future__ import annotations

import json
import logging
from datetime import date
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

from app.core_workflows.rent_reminder import ledger
from app.core_workflows.rent_reminder.messages import first_name
from app.money import format_money
from app.utils.conversation import conversation_id_for
from app.utils.phone import is_email, normalize_contact, normalize_phone

logger = logging.getLogger(__name__)

PAYMENT_DECISIONS = ("confirm", "reject")


class RentDecisionError(Exception):
    """Bad request from the dashboard (shown to staff as is)."""


class NotPending(RentDecisionError):
    pass


class NotFound(RentDecisionError):
    pass


# ── Applying money to charges ───────────────────────────────────────────────

async def _apply(cur, lease_id: str, first_charge_id: Optional[int], amount: float) -> List[Dict[str, Any]]:
    """Applies `amount` to the given charge first, then the lease's other open
    charges, oldest first. Returns [{charge_id, applied, status, balance}].
    Any amount left over (an overpayment) is reported as charge_id None."""
    await cur.execute(
        "SELECT charge_id, amount, amount_paid FROM rent_charges WHERE lease_id = %s "
        "AND status IN ('DUE','PARTIALLY_PAID') ORDER BY (charge_id = %s) DESC, due_date FOR UPDATE",
        (lease_id, first_charge_id or -1))
    rows = await cur.fetchall()
    left, out = round(float(amount), 2), []
    for r in rows:
        if left <= 0:
            break
        owed = float(r["amount"]) - float(r["amount_paid"])
        if owed <= 0:
            continue
        take = min(owed, left)
        paid = float(r["amount_paid"]) + take
        status = "PAID" if paid >= float(r["amount"]) - 0.005 else "PARTIALLY_PAID"
        await cur.execute(
            "UPDATE rent_charges SET amount_paid = %s, status = %s, paid_at = CASE WHEN %s = 'PAID' THEN now() END, "
            "updated_at = now() WHERE charge_id = %s", (paid, status, status, r["charge_id"]))
        out.append({"charge_id": r["charge_id"], "applied": round(take, 2), "status": status,
                    "balance": round(float(r["amount"]) - paid, 2)})
        left = round(left - take, 2)
    if left > 0:
        out.append({"charge_id": None, "applied": left, "status": "UNAPPLIED", "balance": 0})
    return out


async def _close_paid_escalations(applied: List[Dict[str, Any]], actor: str) -> List[int]:
    paid = [a["charge_id"] for a in applied if a["status"] == "PAID" and a["charge_id"]]
    if not paid:
        return []
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        cur = await conn.execute(
            "SELECT c.escalation_id FROM rent_charges c JOIN human_escalations e ON e.escalation_id = c.escalation_id "
            "WHERE c.charge_id = ANY(%s) AND e.status NOT IN ('RESOLVED','CLOSED','REJECTED')", (paid,))
        ids = [r[0] for r in await cur.fetchall()]
    from database.escalation_repository import escalation_repository
    for eid in ids:
        await escalation_repository.update_escalation(
            eid, {"status": "RESOLVED", "manager_action": "rent_paid",
                  "manager_notes": "Rent recorded as paid on the Rent page."}, actor=actor)
    return ids


# ── Telling the tenant ──────────────────────────────────────────────────────

def outcome_texts(kind: str, ctx: Dict[str, Any], note: Optional[str]) -> Dict[str, str]:
    """{'update': one sentence for the rent_update template, 'text': the full free-text message}."""
    cur = ctx["currency"]
    amount = format_money(ctx["amount"], cur) if ctx.get("amount") is not None else "your payment"
    balance = format_money(ctx["balance"], cur)
    reason = f" Note from our team: {note.strip()}" if (note or "").strip() else ""
    if kind == "confirm":
        update = (f"we have confirmed your payment of {amount}. "
                  + ("You have no rent outstanding." if ctx["balance"] <= 0 else f"Your remaining balance is {balance}."))
    elif kind == "reject":
        update = (f"we could not confirm the payment of {amount} you told us about, so your balance is still {balance}."
                  f"{reason or ' Please send the payment reference or receipt so we can check again.'}")
        reason = ""
    else:
        raise ValueError(kind)
    first = ctx.get("first_name") or "there"
    text = f"Hi {first}, {update}{reason} Thank you!" if kind == "confirm" else f"Hi {first}, {update}"
    return {"update": (update + reason).strip(), "text": text.strip()}


async def notify_tenant(kind: str, ctx: Dict[str, Any], note: Optional[str]) -> Dict[str, Any]:
    """Never raises. status: SENT | BLOCKED | FAILED | NO_TEMPLATE | SKIPPED."""
    t = outcome_texts(kind, ctx, note)
    contact = (ctx.get("contact") or "").strip()
    out = {"status": "SKIPPED", "channel": None, "to": None, "text": t["text"]}
    if not contact:
        out["error"] = "no tenant contact on file"
        return out
    try:
        if is_email(contact):
            from app.outbound import send_message
            to = normalize_contact(contact)
            res = await send_message("email", to, t["text"], subject="Update on your rent payment")
            res = {**res, "mode": "email"}
            out.update(channel="email", to=to)
        else:
            from app.whatsapp_send import send_whatsapp
            to = normalize_phone(contact) or contact
            res = await send_whatsapp(to, t["text"], template_key="rent_update",
                                      params=[ctx.get("first_name") or "there", ctx.get("place") or "your home",
                                              t["update"]])
            out.update(channel="whatsapp", to=to)
        out.update(status="SENT" if res.get("success") else str(res.get("status") or "FAILED").upper(),
                   mode=res.get("mode"), error=res.get("error"), text=res.get("text") or t["text"])
    except Exception as e:
        logger.error("[rent] outcome message failed: %s", e)
        out.update(status="FAILED", error=str(e))
    if out["status"] == "SENT":
        try:
            from database.conversation_repository import conversation_repository
            await conversation_repository.append_system_event(
                conversation_id_for(out["channel"], out["to"]),
                f"Rent payment {'confirmed' if kind == 'confirm' else 'not confirmed'} by staff; tenant told: {out['text']}",
                "rent_payment_decision")
        except Exception as e:
            logger.debug("[rent] transcript note skipped: %s", e)
    return out


async def _audit(action: str, actor: str, details: str, after: Dict[str, Any], request_id: Optional[str]) -> None:
    try:
        from database.audit_repository import audit_repository
        await audit_repository.create_audit_log(action=action, actor=actor, details=details,
                                                after_state=json.loads(json.dumps(after, default=str)),
                                                request_id=request_id)
    except Exception as e:
        logger.error("[rent] audit %s failed: %s", action, e)


async def _context(cur, lease_id: str, contact_hint: Optional[str] = None) -> Dict[str, Any]:
    await cur.execute(
        """SELECT l.lease_id, l.tenant_id, t.name AS tenant_name, t.phone_or_email AS contact,
                  COALESCE(p.address, p.title) AS place,
                  COALESCE(p.currency, co.currency) AS currency,
                  (SELECT COALESCE(SUM(amount - amount_paid), 0) FROM rent_charges
                    WHERE lease_id = l.lease_id AND status IN ('DUE','PARTIALLY_PAID')) AS balance
           FROM leases l JOIN tenants t ON t.tenant_id = l.tenant_id
           LEFT JOIN properties p ON p.property_id = l.property_id
           LEFT JOIN companies co ON co.company_id = COALESCE(p.company_id, 'C-DEFAULT')
           WHERE l.lease_id = %s""", (lease_id,))
    r = await cur.fetchone() or {}
    return {"lease_id": lease_id, "tenant_id": r.get("tenant_id"), "first_name": first_name(r.get("tenant_name")),
            "contact": contact_hint or r.get("contact"), "place": r.get("place"), "currency": r.get("currency"),
            "balance": float(r.get("balance") or 0)}


# ── Decisions ───────────────────────────────────────────────────────────────

async def decide_claim(payment_id: int, decision: str, actor: str, note: Optional[str] = None,
                       amount: Optional[float] = None, request_id: Optional[str] = None) -> Dict[str, Any]:
    """Confirm or reject a CLAIMED payment, once. On confirm, `amount` (or the
    claimed amount, or the charge's balance when the tenant gave none) is applied."""
    if decision not in PAYMENT_DECISIONS:
        raise RentDecisionError(f"unknown decision {decision!r}")
    if decision == "reject" and not (note or "").strip():
        raise RentDecisionError("Write a short reason for the tenant.")
    if amount is not None and amount <= 0:
        raise RentDecisionError("The amount must be more than zero.")
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute("SELECT * FROM rent_payments WHERE payment_id = %s FOR UPDATE", (payment_id,))
            p = await cur.fetchone()
            if not p:
                raise NotFound(f"Payment #{payment_id} not found.")
            if p["status"] != "CLAIMED":
                raise NotPending(f"Payment #{payment_id} was already {p['status'].lower()}.")
            applied: List[Dict[str, Any]] = []
            final_amount = None
            if decision == "confirm":
                final_amount = amount if amount is not None else (float(p["amount"]) if p["amount"] is not None else None)
                if final_amount is None:
                    await cur.execute("SELECT amount - amount_paid AS b FROM rent_charges WHERE charge_id = %s",
                                      (p["charge_id"],))
                    row = await cur.fetchone()
                    final_amount = float(row["b"]) if row else None
                if not final_amount or final_amount <= 0:
                    raise RentDecisionError("Enter the amount received.")
                applied = await _apply(cur, p["lease_id"], p["charge_id"], final_amount)
            await cur.execute(
                "UPDATE rent_payments SET status = %s, amount = COALESCE(%s, amount), decided_by = %s, decided_at = now(), "
                "decision_note = %s, details = details || %s::jsonb, updated_at = now() WHERE payment_id = %s",
                ("CONFIRMED" if decision == "confirm" else "REJECTED", final_amount, actor, (note or "").strip() or None,
                 json.dumps({"applied": applied}), payment_id))
            ctx = await _context(cur, p["lease_id"], p.get("contact"))
        await conn.commit()
    ctx["amount"] = final_amount if decision == "confirm" else (float(p["amount"]) if p["amount"] is not None else None)
    if not ctx.get("currency"):
        ctx["currency"] = p.get("currency")
    closed = await _close_paid_escalations(applied, actor)
    notice = await notify_tenant(decision, ctx, note)
    result = {"payment_id": payment_id, "decision": decision, "status": "CONFIRMED" if decision == "confirm" else "REJECTED",
              "amount": ctx["amount"], "currency": ctx["currency"], "applied": applied, "balance": ctx["balance"],
              "escalations_closed": closed, "tenant_notice": notice}
    await _audit("RENT_PAYMENT_DECISION", actor,
                 f"Payment #{payment_id} {result['status'].lower()} for lease {p['lease_id']}; tenant told: {notice['status']}",
                 result, request_id)
    return result


async def mark_paid(charge_id: int, actor: str, amount: Optional[float] = None, method: Optional[str] = None,
                    reference: Optional[str] = None, paid_on: Optional[date] = None, note: Optional[str] = None,
                    request_id: Optional[str] = None) -> Dict[str, Any]:
    """Staff record a payment on a charge (default: its whole balance). An open
    tenant claim on the charge is confirmed instead of adding a second payment."""
    if amount is not None and amount <= 0:
        raise RentDecisionError("The amount must be more than zero.")
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute("SELECT * FROM rent_charges WHERE charge_id = %s FOR UPDATE", (charge_id,))
            c = await cur.fetchone()
            if not c:
                raise NotFound(f"Charge #{charge_id} not found.")
            if c["status"] not in ("DUE", "PARTIALLY_PAID"):
                raise NotPending(f"Charge #{charge_id} is already {c['status'].lower().replace('_', ' ')}.")
            await cur.execute("SELECT payment_id FROM rent_payments WHERE charge_id = %s AND status = 'CLAIMED' "
                              "ORDER BY created_at LIMIT 1", (charge_id,))
            claim = await cur.fetchone()
    if claim:
        return await decide_claim(claim["payment_id"], "confirm", actor, note=note,
                                  amount=amount if amount is not None else float(c["amount"]) - float(c["amount_paid"]),
                                  request_id=request_id)
    value = amount if amount is not None else float(c["amount"]) - float(c["amount_paid"])
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            applied = await _apply(cur, c["lease_id"], charge_id, value)
            await cur.execute(
                """INSERT INTO rent_payments (charge_id, lease_id, tenant_id, amount, currency, method, reference, paid_on,
                                              status, source, decided_by, decided_at, decision_note, details)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'CONFIRMED', 'staff', %s, now(), %s, %s) RETURNING payment_id""",
                (charge_id, c["lease_id"], c["tenant_id"], value, c["currency"], method, reference, paid_on, actor,
                 (note or "").strip() or None, json.dumps({"applied": applied})))
            payment_id = (await cur.fetchone())["payment_id"]
            ctx = await _context(cur, c["lease_id"])
        await conn.commit()
    ctx["amount"] = value
    ctx["currency"] = ctx.get("currency") or c["currency"]
    closed = await _close_paid_escalations(applied, actor)
    notice = await notify_tenant("confirm", ctx, note)
    result = {"payment_id": payment_id, "decision": "mark_paid", "status": "CONFIRMED", "amount": value,
              "currency": ctx["currency"], "applied": applied, "balance": ctx["balance"],
              "escalations_closed": closed, "tenant_notice": notice}
    await _audit("RENT_PAYMENT_DECISION", actor,
                 f"Charge #{charge_id} marked paid ({format_money(value, ctx['currency'])}); tenant told: {notice['status']}",
                 result, request_id)
    return result


async def set_hold(charge_id: int, on_hold: bool, actor: str, reason: Optional[str] = None,
                   request_id: Optional[str] = None) -> Dict[str, Any]:
    if on_hold and not (reason or "").strip():
        raise RentDecisionError("Write why the reminders are on hold.")
    if not await ledger.set_hold(charge_id, on_hold, (reason or "").strip() or None):
        raise NotFound(f"Charge #{charge_id} not found.")
    result = {"charge_id": charge_id, "on_hold": on_hold, "reason": (reason or "").strip() or None}
    await _audit("RENT_HOLD", actor, f"Charge #{charge_id} {'put on hold' if on_hold else 'released from hold'}",
                 result, request_id)
    return result
