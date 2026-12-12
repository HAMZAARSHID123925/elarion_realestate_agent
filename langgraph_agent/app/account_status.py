"""Status intent (P6-7): "what's the status of my requests?" answered in one
reply from the tenant's own records on Neon: open maintenance tickets, rent
balance, and the lease renewal request. Each part is looked up on its own, so
one failing lookup is reported as such and never hides the others.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

from app.money import format_money

logger = logging.getLogger(__name__)

_STATUS_CUE = re.compile(r"\b(status|statuses|update|updates|progress|pending|where (?:do )?(?:i|things) stand|news)\b")
_GENERAL = re.compile(r"\b(requests|my account|everything|all (?:of )?my|anything (?:open|pending)|overall|"
                      r"open items|my things|stuff)\b")

FINISHED = ("CLOSED", "RESOLVED", "COMPLETED", "CANCELLED")
RENEWAL_STATES = {
    "PENDING": "is with your property manager for review",
    "INFO_REQUESTED": "is waiting on more information: your property manager asked for details",
    "APPROVED": "was approved by your property manager",
    "DECLINED": "was declined by your property manager",
}


def wants_overall_status(text: Optional[str]) -> bool:
    """True for a general status question ("status of my requests", "any updates on everything?"),
    not one about a single ticket, the rent or the lease."""
    t = (text or "").lower()
    if re.search(r"\btkt-", t):
        return False
    return bool(_STATUS_CUE.search(t) and _GENERAL.search(t))


def _url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


async def open_tickets(tenant_id: str) -> List[Dict[str, Any]]:
    async with await psycopg.AsyncConnection.connect(_url(), row_factory=dict_row) as conn:
        rows = await (await conn.execute(
            "SELECT t.ticket_id, t.status, t.assignment_status, t.urgency, t.category, t.created_at, "
            "v.name AS vendor_name FROM maintenance_tickets t LEFT JOIN vendors v ON v.vendor_id = t.vendor_id "
            "WHERE t.tenant_id = %s AND UPPER(COALESCE(t.status, 'OPEN')) <> ALL(%s) ORDER BY t.created_at DESC",
            (tenant_id, list(FINISHED)))).fetchall()
    return [dict(r) for r in rows]


async def renewal(tenant_id: str) -> Optional[Dict[str, Any]]:
    """The latest renewal request on the tenant's active lease and its review state."""
    async with await psycopg.AsyncConnection.connect(_url(), row_factory=dict_row) as conn:
        return await (await conn.execute(
            "SELECT i.intent, i.renewal_status, i.created_at, l.lease_end_date, "
            "(SELECT n.status FROM manager_notifications n WHERE n.lease_id = i.lease_id "
            " ORDER BY n.created_at DESC LIMIT 1) AS review_status "
            "FROM renewal_intents i JOIN leases l ON l.lease_id = i.lease_id "
            "WHERE i.tenant_id = %s AND lower(l.status) = 'active' ORDER BY i.created_at DESC LIMIT 1",
            (tenant_id,))).fetchone()


def tickets_part(tickets: List[Dict[str, Any]]) -> str:
    from app.core_workflows.maintenance.replies import describe_ticket
    if not tickets:
        return "Maintenance: no open requests."
    if len(tickets) == 1:
        return f"Maintenance: {describe_ticket(tickets[0])}."
    lines = [f"Maintenance: {len(tickets)} open requests."]
    lines += [f"  - {describe_ticket(t)}" for t in tickets[:4]]
    if len(tickets) > 4:
        lines.append(f"  - and {len(tickets) - 4} more")
    return "\n".join(lines)


def rent_part(account: Optional[Dict[str, Any]]) -> str:
    from app.core_workflows.rent_renewal.lease_context import nice_date
    if not account:
        return "Rent: I couldn't find an active lease on your account."
    cur = account.get("currency")
    if account.get("balance", 0) > 0:
        text = f"Rent: you owe {format_money(account['balance'], cur)}"
        if account.get("overdue"):
            oldest = account["overdue"][0]
            text += f", of which {format_money(sum(c['balance'] for c in account['overdue']), cur)} is overdue " \
                    f"(since {nice_date(str(oldest['due_date']))})"
        text += "."
    else:
        text = "Rent: nothing is owed right now."
        nxt = account.get("next_charge")
        if nxt:
            text = f"Rent: nothing is owed right now. Next rent: {format_money(nxt['amount'], cur)} due {nice_date(str(nxt['due_date']))}."
    if account.get("pending_claims"):
        text += " A payment you reported is waiting to be confirmed by our team."
    return text


def renewal_part(r: Optional[Dict[str, Any]]) -> str:
    from app.core_workflows.rent_renewal.lease_context import nice_date
    if not r:
        return "Lease renewal: no renewal request on file."
    when = nice_date(str(r["created_at"])[:10])
    if r.get("intent") == "NO" or r.get("renewal_status") == "TENANT_DECLINED":
        return f"Lease renewal: you told us on {when} that you won't renew."
    state = RENEWAL_STATES.get(str(r.get("review_status") or "").upper(), "has been received")
    kind = "request to discuss the terms" if r.get("intent") == "NEGOTIATION" else "renewal request"
    return f"Lease renewal: your {kind} from {when} {state}."


async def overall_status_reply(tenant_id: str, name: Optional[str] = None) -> str:
    from app.core_workflows.rent_reminder import ledger
    parts = []
    for label, fetch, render in (
        ("Maintenance", lambda: open_tickets(tenant_id), tickets_part),
        ("Rent", lambda: ledger.tenant_account(tenant_id), rent_part),
        ("Lease renewal", lambda: renewal(tenant_id), renewal_part),
    ):
        try:
            parts.append(render(await fetch()))
        except Exception as e:
            logger.error("status lookup (%s) failed for %s: %s", label, tenant_id, e, exc_info=True)
            parts.append(f"{label}: I couldn't check this right now; please ask again shortly.")
    first = (name or "").split(" ")[0]
    head = f"Here's where things stand{', ' + first if first else ''}:"
    return "\n".join([head] + parts)


UNKNOWN_SENDER_REPLY = ("I couldn't match this number to a tenant account, so I can't look up your requests here. "
                        "Please message us from the phone number or email on your lease, or tell me your name and "
                        "unit and I'll pass it to our team.")
