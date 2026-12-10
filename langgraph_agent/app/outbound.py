"""
Outbound messages to tenants (H9) and vendors (on assignment).

One place that sends a message to a person after the conversation turn is
over: approval decisions, vendor assignment and ticket status changes. Used by
the approvals router and the ticket PATCH endpoint.

Where a tenant is reached:
  1. the channel + contact they used for the request (the paused approval
     knows it), else
  2. the ticket's source_channel + the tenant's stored contact.
VAPI calls are over by the time an update exists, so a voice caller gets the
update on WhatsApp at the number they called from. A request made from the
dashboard/API ("api") is sent to the tenant's stored phone or email.

Sending goes through renewal_reminder.channels.dispatch_reminder (WhatsApp
Cloud API / Resend; keys read at send time; MOCKED when not configured).
Every attempt is written to audit_logs and, when the conversation exists, to
the tenant's transcript as a system line.
"""
from __future__ import annotations

import logging
import os
from typing import Any, Dict, Optional, Tuple

import psycopg
from psycopg.rows import dict_row

from app.utils.conversation import conversation_id_for
from app.utils.phone import is_email, normalize_contact, normalize_phone

logger = logging.getLogger(__name__)

# Tenant events
TICKET_ASSIGNED = "ticket_assigned"          # vendor approved + committed
VENDOR_REJECTED = "vendor_rejected"          # manager rejected the proposed vendor
NEEDS_MANUAL = "needs_manual_assignment"     # approved, but the assignment could not be committed
STATUS_CHANGED = "status_changed"            # staff changed the ticket status
TENANT_EVENTS = {TICKET_ASSIGNED, VENDOR_REJECTED, NEEDS_MANUAL, STATUS_CHANGED}

SENT_OK = {"SENT", "DELIVERED"}


# ── Data ─────────────────────────────────────────────────────────────────────

async def load_ticket_context(ticket_id: str) -> Optional[Dict[str, Any]]:
    """Ticket + tenant + vendor + property details needed for a message."""
    url = os.getenv("DATABASE_URL")
    if not url:
        return None
    async with await psycopg.AsyncConnection.connect(url) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(
                """
                SELECT t.ticket_id, t.tenant_id, t.unit_id, t.property_id, t.category,
                       t.description, t.urgency, t.status, t.assignment_status,
                       t.source_channel, t.permission_to_enter, t.pets_present, t.vendor_id,
                       tn.name AS tenant_name, tn.phone_or_email AS tenant_contact,
                       v.name AS vendor_name, v.phone AS vendor_phone,
                       p.address AS property_address, p.city AS property_city
                FROM   maintenance_tickets t
                LEFT JOIN tenants    tn ON tn.tenant_id  = t.tenant_id
                LEFT JOIN vendors    v  ON v.vendor_id   = t.vendor_id
                LEFT JOIN properties p  ON p.property_id = t.property_id
                WHERE  t.ticket_id = %s
                """,
                (ticket_id,),
            )
            return await cur.fetchone()


# ── Routing ──────────────────────────────────────────────────────────────────

def resolve_tenant_target(ctx: Dict[str, Any], channel: Optional[str] = None,
                          contact: Optional[str] = None) -> Tuple[Optional[str], Optional[str]]:
    """(send_channel, address) for a tenant update, or (None, None) if unreachable."""
    channel = (channel or ctx.get("source_channel") or "").strip().lower()
    contact = contact or ctx.get("tenant_contact")
    if not contact:
        return None, None
    if is_email(contact):
        return "email", normalize_contact(contact)
    phone = normalize_phone(contact)
    if not phone:
        return None, None
    # WhatsApp for whatsapp requests, finished voice calls and dashboard-made tickets
    return "whatsapp", phone


def resolve_vendor_target(ctx: Dict[str, Any]) -> Tuple[Optional[str], Optional[str]]:
    """Vendors have one contact column (phone): WhatsApp, or email if an address is stored."""
    contact = ctx.get("vendor_phone")
    if not contact:
        return None, None
    if is_email(contact):
        return "email", normalize_contact(contact)
    phone = normalize_phone(contact)
    return ("whatsapp", phone) if phone else (None, None)


# ── Wording ──────────────────────────────────────────────────────────────────

_STATUS_TEXT = {
    "OPEN": "has been reopened and is waiting for a technician",
    "ASSIGNED": "has a technician assigned",
    "IN_PROGRESS": "is now in progress",
    "ON_HOLD": "is on hold for the moment; we'll update you when work resumes",
    "RESOLVED": ("has been marked as completed. If the problem isn't fixed, just reply to this "
                 "message and tell us"),
    "COMPLETED": ("has been marked as completed. If the problem isn't fixed, just reply to this "
                  "message and tell us"),
    "CLOSED": "has been closed",
    "CANCELLED": "has been cancelled",
}


def tenant_message(event: str, ctx: Dict[str, Any], new_status: Optional[str] = None) -> str:
    name = (ctx.get("tenant_name") or "").strip()
    hello = f"Hi {name}, " if name else "Hi, "
    ref = f"maintenance request #{ctx.get('ticket_id')}"
    vendor = ctx.get("vendor_name") or "a technician"
    if event == TICKET_ASSIGNED:
        return (f"{hello}an update on your {ref}: {vendor} has been assigned and will contact you "
                "to arrange a visit.")
    if event in (VENDOR_REJECTED, NEEDS_MANUAL):
        return (f"{hello}an update on your {ref}: our coordinator is arranging a technician for it. "
                "We'll message you as soon as one is assigned.")
    if event == STATUS_CHANGED:
        status = str(new_status or ctx.get("status") or "").upper()
        text = _STATUS_TEXT.get(status, f"status is now {status.replace('_', ' ').lower()}")
        return f"{hello}an update on your {ref}: it {text}."
    raise ValueError(f"unknown tenant event {event!r}")


def vendor_message(ctx: Dict[str, Any]) -> str:
    """Job sheet sent to the vendor when a ticket is assigned to them."""
    where = ", ".join(x.strip() for x in (ctx.get("property_address"), ctx.get("property_city")) if x)
    tenant_phone = normalize_phone(ctx.get("tenant_contact")) if ctx.get("tenant_contact") else None
    return "\n".join([
        f"New job assigned to {ctx.get('vendor_name') or 'you'}: maintenance ticket #{ctx.get('ticket_id')}.",
        f"Issue: {(ctx.get('category') or 'general').title()}: {ctx.get('description') or 'see ticket'}",
        f"Urgency: {(ctx.get('urgency') or 'medium').upper()}",
        f"Location: unit {ctx.get('unit_id')}" + (f", {where}" if where else ""),
        f"Tenant: {ctx.get('tenant_name') or 'tenant'}" + (f", {tenant_phone}" if tenant_phone else ""),
        f"Permission to enter: {ctx.get('permission_to_enter') or 'unconfirmed'}. "
        f"Pets: {ctx.get('pets_present') or 'unconfirmed'}.",
        "Please contact the tenant to arrange a visit. Reply ACCEPT or DECLINE.",
    ])


# ── Sending + record keeping ─────────────────────────────────────────────────

async def send_message(channel: str, to: str, text: str, subject: str = "Maintenance update") -> Dict[str, Any]:
    from app.core_workflows.rent_renewal.renewal_reminder.channels import dispatch_reminder
    try:
        return await dispatch_reminder(recipient=to, subject=subject, body=text, channel=channel)
    except Exception as e:  # never let a send failure break the caller
        logger.error("[outbound] send to %s via %s failed: %s", to, channel, e)
        return {"success": False, "status": "FAILED", "channel": channel, "recipient": to, "error": str(e)}


async def _record(action: str, ticket_id: str, actor: str, result: Dict[str, Any],
                  transcript: Optional[Tuple[str, str]] = None) -> None:
    try:
        from database.audit_repository import audit_repository
        await audit_repository.create_audit_log(
            action=action, actor=actor,
            details=f"{action} for ticket {ticket_id}: {result.get('status')} via {result.get('channel')}",
            after_state={k: result.get(k) for k in ("event", "status", "channel", "error")} | {"ticket_id": ticket_id},
        )
    except Exception as e:
        logger.warning("[outbound] audit log failed: %s", e)
    if transcript and result.get("text"):
        try:
            from database.conversation_repository import conversation_repository
            await conversation_repository.append_system_event(
                conversation_id_for(*transcript),
                f"Sent to tenant ({result.get('channel')}, {result.get('status')}): {result['text']}",
                result.get("event") or "tenant_notified",
            )
        except Exception as e:
            logger.warning("[outbound] transcript note failed: %s", e)


async def notify_tenant(event: str, ticket_id: str, *, channel: Optional[str] = None,
                        contact: Optional[str] = None, new_status: Optional[str] = None,
                        actor: str = "system", ctx: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Message the tenant about their ticket. Returns {event, status, channel, text, ...};
    status is SENT | MOCKED | FAILED | SKIPPED. Never raises."""
    out: Dict[str, Any] = {"event": event, "ticket_id": ticket_id, "status": "SKIPPED", "channel": None}
    try:
        ctx = ctx or await load_ticket_context(ticket_id)
        if not ctx:
            out["error"] = "ticket not found"
            return out
        send_channel, to = resolve_tenant_target(ctx, channel, contact)
        text = tenant_message(event, ctx, new_status)
        out.update({"text": text, "channel": send_channel})
        if not send_channel:
            out["error"] = "no tenant contact on file"
        else:
            sent = await send_message(send_channel, to, text,
                                      subject=f"Update on maintenance request #{ticket_id}")
            out.update({"status": sent.get("status"), "error": sent.get("error")})
        orig_channel = (channel or ctx.get("source_channel") or "").lower()
        orig_contact = contact or ctx.get("tenant_contact")
        transcript = (orig_channel, orig_contact) if orig_channel and orig_contact else None
        await _record("TENANT_NOTIFIED", ticket_id, actor, out, transcript)
    except Exception as e:
        logger.error("[outbound] notify_tenant(%s, %s) failed: %s", event, ticket_id, e)
        out.update({"status": "FAILED", "error": str(e)})
    return out


async def notify_vendor(ticket_id: str, *, actor: str = "system",
                        ctx: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Send the job details to the ticket's assigned vendor. Same result shape and
    guarantees as notify_tenant (records VENDOR_NOTIFIED, never raises)."""
    out: Dict[str, Any] = {"event": "vendor_assigned", "ticket_id": ticket_id, "status": "SKIPPED", "channel": None}
    try:
        ctx = ctx or await load_ticket_context(ticket_id)
        if not ctx or not ctx.get("vendor_id"):
            out["error"] = "ticket has no assigned vendor"
            return out
        out["vendor_id"] = ctx["vendor_id"]
        send_channel, to = resolve_vendor_target(ctx)
        text = vendor_message(ctx)
        out.update({"text": text, "channel": send_channel})
        if not send_channel:
            out["error"] = "no vendor contact on file"
        else:
            sent = await send_message(send_channel, to, text, subject=f"New job: ticket #{ticket_id}")
            out.update({"status": sent.get("status"), "error": sent.get("error")})
        await _record("VENDOR_NOTIFIED", ticket_id, actor, out)
    except Exception as e:
        logger.error("[outbound] notify_vendor(%s) failed: %s", ticket_id, e)
        out.update({"status": "FAILED", "error": str(e)})
    return out


def delivered(result: Optional[Dict[str, Any]]) -> bool:
    return bool(result) and str(result.get("status")).upper() in SENT_OK
