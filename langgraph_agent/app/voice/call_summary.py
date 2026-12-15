"""
After a VAPI call: a short WhatsApp summary of what the call created or changed.

Triggered by VAPI's end-of-call-report. Only for calls where the caller's number
identifies a tenant. Looks in the database for what happened for that tenant
between the call's start and end:
  - maintenance tickets created, or whose status changed / were escalated;
  - rent payment claims the tenant made;
  - renewal requests (YES / negotiation / no).
Nothing changed -> nothing is sent. Sent with send_whatsapp (24-hour rule,
OUTBOUND_ALLOWLIST), once per call id.
"""
from __future__ import annotations

import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

from app.money import format_money
from app.utils.conversation import conversation_id_for
from app.utils.phone import normalize_phone

logger = logging.getLogger(__name__)

SLACK = timedelta(seconds=60)          # rows written just after the call still count
DEFAULT_WINDOW = timedelta(minutes=30)  # when VAPI sends no start time
_sent_calls: set = set()


def _parse_time(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        t = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return t if t.tzinfo else t.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def call_window(report: Dict[str, Any]) -> tuple[datetime, datetime]:
    """(start, end) of the call from the report, widened by SLACK."""
    end = _parse_time(report.get("endedAt")) or datetime.now(timezone.utc)
    start = _parse_time(report.get("startedAt")) or (end - DEFAULT_WINDOW)
    return start - SLACK, end + SLACK


def report_caller(report: Dict[str, Any]) -> Optional[str]:
    for holder in (report.get("customer"), (report.get("call") or {}).get("customer")):
        if isinstance(holder, dict) and holder.get("number"):
            number = normalize_phone(holder["number"])
            if number:
                return number
    return None


async def collect_changes(phone: str, start: datetime, end: datetime) -> Optional[Dict[str, Any]]:
    """The tenant with this phone and what changed for them in [start, end]; None if unknown."""
    url = os.getenv("DATABASE_URL")
    async with await psycopg.AsyncConnection.connect(url) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute("SELECT tenant_id, name FROM tenants WHERE phone_or_email = %s LIMIT 1", (phone,))
            tenant = await cur.fetchone()
            if not tenant:
                return None
            tid = tenant["tenant_id"]
            await cur.execute(
                """SELECT t.ticket_id, t.category, t.urgency, t.status, t.created_at,
                          (t.created_at BETWEEN %(s)s AND %(e)s) AS created,
                          (SELECT l.new_status FROM ticket_status_log l WHERE l.ticket_id = t.ticket_id
                             AND l.timestamp BETWEEN %(s)s AND %(e)s ORDER BY l.timestamp DESC LIMIT 1) AS new_status,
                          (t.last_escalated_at BETWEEN %(s)s AND %(e)s) AS escalated
                   FROM maintenance_tickets t
                   WHERE t.tenant_id = %(t)s AND (t.created_at BETWEEN %(s)s AND %(e)s
                         OR t.last_escalated_at BETWEEN %(s)s AND %(e)s
                         OR EXISTS (SELECT 1 FROM ticket_status_log l WHERE l.ticket_id = t.ticket_id
                                    AND l.timestamp BETWEEN %(s)s AND %(e)s))
                   ORDER BY t.created_at""", {"t": tid, "s": start, "e": end})
            tickets = await cur.fetchall()
            await cur.execute(
                """SELECT payment_id, amount, currency, method, reference, status FROM rent_payments
                   WHERE tenant_id = %s AND source = 'tenant_claim' AND created_at BETWEEN %s AND %s
                   ORDER BY created_at""", (tid, start, end))
            claims = await cur.fetchall()
            await cur.execute(
                """SELECT intent, renewal_status FROM renewal_intents
                   WHERE tenant_id = %s AND created_at BETWEEN %s AND %s ORDER BY created_at DESC LIMIT 1""",
                (tid, start, end))
            renewal = await cur.fetchone()
    return {"tenant_id": tid, "name": tenant["name"], "tickets": tickets, "claims": claims, "renewal": renewal}


def summary_text(changes: Dict[str, Any]) -> Optional[str]:
    """The WhatsApp summary, or None when the call changed nothing."""
    lines: List[str] = []
    for t in changes.get("tickets") or []:
        what = (t.get("category") or "maintenance").replace("_", " ").lower()
        urgent = " as an emergency" if str(t.get("urgency") or "").lower() == "emergency" else ""
        if t.get("created"):
            lines.append(f"- Maintenance: we logged your {what} request{urgent}, ticket #{t['ticket_id']}.")
        elif t.get("escalated"):
            lines.append(f"- Maintenance: ticket #{t['ticket_id']} ({what}) was escalated to our team.")
        else:
            status = str(t.get("new_status") or t.get("status") or "updated").replace("_", " ").lower()
            lines.append(f"- Maintenance: ticket #{t['ticket_id']} ({what}) is now {status}.")
    for c in changes.get("claims") or []:
        amount = format_money(c["amount"], c.get("currency")) if c.get("amount") is not None else "your payment"
        how = f" by {c['method']}" if c.get("method") else ""
        ref = f" (reference {c['reference']})" if c.get("reference") else ""
        lines.append(f"- Rent: we recorded that you paid {amount}{how}{ref}. Our team will confirm it.")
    r = changes.get("renewal")
    if r:
        intent = str(r.get("intent") or "").upper()
        if intent == "YES":
            lines.append("- Lease renewal: your renewal request has gone to your property manager for review.")
        elif intent == "NEGOTIATION":
            lines.append("- Lease renewal: your request to discuss the terms has gone to your property manager.")
        elif intent == "NO":
            lines.append("- Lease renewal: we noted that you don't plan to renew.")
    if not lines:
        return None
    first = (changes.get("name") or "").split(" ")[0] or "there"
    return (f"Hi {first}, thanks for your call just now. Here's what we did:\n" + "\n".join(lines)
            + "\nReply here if anything is wrong.")


async def send_call_summary(report: Dict[str, Any]) -> Dict[str, Any]:
    """Handles one end-of-call-report. Never raises. Result: status + details for the log."""
    call_id = (report.get("call") or {}).get("id")
    if call_id and call_id in _sent_calls:
        return {"status": "DUPLICATE", "call_id": call_id}
    phone = report_caller(report)
    if not phone:
        return {"status": "SKIPPED", "call_id": call_id, "reason": "no caller number (web call or withheld)"}
    try:
        start, end = call_window(report)
        changes = await collect_changes(phone, start, end)
        if not changes:
            return {"status": "SKIPPED", "call_id": call_id, "reason": "caller is not a known tenant"}
        text = summary_text(changes)
        if not text:
            return {"status": "SKIPPED", "call_id": call_id, "reason": "nothing was created or changed"}
        from app.whatsapp_send import send_whatsapp
        res = await send_whatsapp(phone, text)
        if call_id:
            _sent_calls.add(call_id)
        status = "SENT" if res.get("success") else str(res.get("status") or "FAILED").upper()
        if status == "SENT":
            try:
                from database.conversation_repository import conversation_repository
                await conversation_repository.append_system_event(
                    conversation_id_for("whatsapp", phone), f"After-call summary sent: {text}", "vapi_call_summary")
            except Exception as e:
                logger.debug("[vapi] summary transcript note skipped: %s", e)
        return {"status": status, "call_id": call_id, "to": phone, "mode": res.get("mode"),
                "message_id": res.get("message_id"), "error": res.get("error"), "text": text}
    except Exception as e:
        logger.error("[vapi] call summary for %s failed: %s", call_id, e, exc_info=True)
        return {"status": "FAILED", "call_id": call_id, "error": str(e)}
