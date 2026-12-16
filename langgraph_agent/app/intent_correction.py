"""
The tenant corrects a misread (P11-13): "no, I have a maintenance issue".

If the previous message was misread and created an escalation (a FAQ / rent /
renewal hand-off) or a maintenance ticket, and the tenant now says "no, ..."
and the message goes to a different department, that escalation is closed and
that ticket cancelled, with a note and an audit entry, so staff don't act on it.

Narrow on purpose:
  * only what the IMMEDIATELY previous tenant message created;
  * never an emergency, never "asked for a person", never a ticket that already
    has a vendor;
  * only when this turn is handled by a different department.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

CORRECTION_RE = re.compile(
    r"^\s*(?:no+\b|nope\b|nah\b|not\s+(?:that|this|really)\b|actually\b|i\s+mean\b|i\s+meant\b|sorry,?\s+i\s+meant\b|"
    r"wait\b|that'?s\s+not\s+(?:it|what\s+i\s+(?:meant|asked))\b|wrong\b)", re.I)
# Hand-offs that come from reading the message; emergencies and "talk to a person" never are.
MISREAD_REASONS = ("FAQ_HANDOFF", "RENT_HANDOFF", "RENEWAL_HANDOFF")
ACTOR = "system:intent_correction"
TICKET_WINDOW_SECONDS = 180


def is_correction(text: str) -> bool:
    return bool(CORRECTION_RE.match((text or "").replace("’", "'")))


def _url() -> str:
    return os.environ["DATABASE_URL"]


async def _previous_tenant_turn(cur, conversation_id: str) -> Optional[Dict[str, Any]]:
    await cur.execute("SELECT content, timestamp FROM conversation_messages WHERE conversation_id = %s "
                      "AND sender_type = 'tenant' ORDER BY timestamp DESC LIMIT 1", (conversation_id,))
    return await cur.fetchone()


async def close_misread(*, conversation_id: str, current_department: Optional[str], tenant_text: str,
                        tenant_id: Optional[str] = None) -> Dict[str, List[Any]]:
    """Closes what the previous (misread) message created. Never raises.
    Returns {'escalations': [ids], 'tickets': [ids]}."""
    done: Dict[str, List[Any]] = {"escalations": [], "tickets": []}
    if not conversation_id or not is_correction(tenant_text):
        return done
    try:
        import psycopg
        from psycopg.rows import dict_row
        async with await psycopg.AsyncConnection.connect(_url(), row_factory=dict_row) as conn:
            async with conn.cursor() as cur:
                prev = await _previous_tenant_turn(cur, conversation_id)
                if not prev:
                    return done
                await cur.execute(
                    """SELECT escalation_id, metadata FROM human_escalations
                       WHERE status = 'OPEN' AND metadata->>'conversation_id' = %s
                         AND escalation_reason = ANY(%s) AND metadata->>'tenant_text' = %s
                         AND COALESCE(metadata->>'department', '') <> COALESCE(%s, '')
                       ORDER BY created_at DESC LIMIT 1""",
                    (conversation_id, list(MISREAD_REASONS), (prev["content"] or "")[:1000], current_department or ""))
                esc = await cur.fetchone()
                ticket = None
                if tenant_id and current_department != "maintenance":
                    await cur.execute(
                        """SELECT ticket_id FROM maintenance_tickets
                           WHERE tenant_id = %s AND UPPER(status) = 'OPEN' AND vendor_id IS NULL
                             AND LOWER(COALESCE(urgency, '')) NOT IN ('emergency', 'critical')
                             AND created_at BETWEEN %s::timestamp - make_interval(secs => %s) AND %s::timestamp
                           ORDER BY created_at DESC LIMIT 1""",
                        (tenant_id, prev["timestamp"].replace(tzinfo=None), TICKET_WINDOW_SECONDS,
                         prev["timestamp"].replace(tzinfo=None)))
                    ticket = await cur.fetchone()
    except Exception as e:
        logger.warning("[correction] could not look up the misread for %s: %s", conversation_id, e)
        return done

    note = (f'Closed automatically: the tenant corrected their request ("{tenant_text[:200]}"); '
            f"the new message was handled by {current_department or 'another workflow'}.")
    if esc:
        if await close_escalation(esc["escalation_id"], note):
            done["escalations"].append(esc["escalation_id"])
    if ticket:
        if await cancel_ticket(ticket["ticket_id"], note):
            done["tickets"].append(ticket["ticket_id"])
    return done


async def close_escalation(escalation_id: int, note: str, actor: str = ACTOR) -> bool:
    """Closes an escalation like the Approvals page's Dismiss, plus an audit entry."""
    try:
        from database.audit_repository import audit_repository
        from database.escalation_repository import escalation_repository
        ok = await escalation_repository.update_escalation(
            escalation_id=escalation_id,
            updates={"status": "CLOSED", "manager_action": "auto_closed_correction", "manager_notes": note},
            actor=actor)
        if ok:
            await audit_repository.create_audit_log(
                action="ESCALATION_AUTO_CLOSED", actor=actor, details=f"Escalation #{escalation_id} closed. {note}",
                after_state={"escalation_id": escalation_id, "status": "CLOSED"})
            logger.info("[correction] escalation #%s closed: %s", escalation_id, note)
        return bool(ok)
    except Exception as e:
        logger.warning("[correction] closing escalation #%s failed: %s", escalation_id, e)
        return False


async def cancel_ticket(ticket_id: str, note: str, actor: str = ACTOR) -> bool:
    try:
        import psycopg
        from database.audit_repository import audit_repository
        async with await psycopg.AsyncConnection.connect(_url()) as conn:
            cur = await conn.execute("UPDATE maintenance_tickets SET status = 'CANCELLED' "
                                     "WHERE ticket_id = %s AND UPPER(status) = 'OPEN' AND vendor_id IS NULL", (ticket_id,))
            changed = cur.rowcount
            await conn.commit()
        if changed:
            await audit_repository.create_audit_log(
                action="TICKET_AUTO_CANCELLED", actor=actor, details=f"Ticket {ticket_id} cancelled. {note}",
                after_state={"ticket_id": ticket_id, "status": "CANCELLED"})
            logger.info("[correction] ticket %s cancelled: %s", ticket_id, note)
        return bool(changed)
    except Exception as e:
        logger.warning("[correction] cancelling ticket %s failed: %s", ticket_id, e)
        return False


def acknowledgement(done: Dict[str, List[Any]]) -> str:
    """One short line for the reply, or '' if nothing was closed."""
    if done.get("tickets"):
        return "No problem, I've cancelled that request."
    if done.get("escalations"):
        return "No problem, I've told the team they can ignore that question."
    return ""
