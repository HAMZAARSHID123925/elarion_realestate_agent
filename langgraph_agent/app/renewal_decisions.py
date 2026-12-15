"""
Renewal requests in the manager's Approvals queue (P4-6).

A tenant's YES / NEGOTIATION creates a manager_notifications row (P4-4). The
manager decides from the dashboard:

  approve       -> status APPROVED       tenant told the renewal is approved,
                                         with the document checklist
  request_info  -> status INFO_REQUESTED tenant asked the manager's question
                                         (the request stays open; the tenant's
                                         answer is added to it and re-alerts)
  decline       -> status DECLINED       tenant told the lease won't be renewed

The tenant is messaged on the channel they wrote from (stored on the request);
a voice caller gets WhatsApp at the number they called from. WhatsApp outside
the 24-hour window uses the approved "renewal_update" template (P4-5).
Every decision is written to the request, audit_logs and the tenant's transcript.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import psycopg
from psycopg.rows import dict_row

from app.core_workflows.rent_renewal.lease_context import nice_date
from app.utils.conversation import conversation_id_for
from app.utils.phone import is_email, normalize_contact, normalize_phone

logger = logging.getLogger(__name__)

RENEWAL_TYPES = ("RENEWAL_INTENT_YES", "RENEWAL_NEGOTIATION")
OPEN_STATUSES = ("PENDING", "INFO_REQUESTED")
DECISIONS = {"approve": "APPROVED", "request_info": "INFO_REQUESTED", "decline": "DECLINED"}


class RenewalNotPending(Exception):
    """The request doesn't exist or was already decided."""


class NoteRequired(ValueError):
    """request_info needs the manager's question."""


def _url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


_SELECT = """
    SELECT n.notification_id, n.notification_type, n.lease_id, n.tenant_id, n.property_id,
           n.title, n.status, n.details, n.created_at, n.updated_at,
           t.name AS tenant_name, t.phone_or_email AS tenant_contact,
           l.lease_end_date, l.monthly_rent, l.unit_id,
           COALESCE(p.address, p.title) AS property_address, p.country AS property_country,
           COALESCE(p.currency, (SELECT co.currency FROM companies co
                     WHERE co.company_id = COALESCE(p.company_id, 'C-DEFAULT'))) AS currency
    FROM   manager_notifications n
    LEFT JOIN tenants    t ON t.tenant_id   = n.tenant_id
    LEFT JOIN leases     l ON l.lease_id    = n.lease_id
    LEFT JOIN properties p ON p.property_id = n.property_id
"""


def _item(row: Dict[str, Any]) -> Dict[str, Any]:
    d = row.get("details") or {}
    if isinstance(d, str):
        d = json.loads(d)
    end = row.get("lease_end_date")
    rent = row.get("monthly_rent")
    return {
        "notification_id": row["notification_id"],
        "notification_type": row["notification_type"],
        "intent": "NEGOTIATION" if row["notification_type"] == "RENEWAL_NEGOTIATION" else "YES",
        "status": row["status"],
        "title": row.get("title"),
        "lease_id": row["lease_id"],
        "tenant_id": row["tenant_id"],
        "tenant_name": row.get("tenant_name") or d.get("tenant_name"),
        "property_id": row.get("property_id"),
        "property_address": row.get("property_address") or d.get("property_address"),
        "property_country": row.get("property_country"),
        "unit_id": row.get("unit_id"),
        "lease_end_date": end.isoformat() if hasattr(end, "isoformat") else (end or d.get("lease_end_date")),
        "monthly_rent": float(rent) if rent is not None else d.get("current_monthly_rent"),
        "currency": row.get("currency") or d.get("currency"),
        "tenant_message": d.get("tenant_verbatim_response"),
        "messages": d.get("messages") or [],
        "proposed_rent": d.get("proposed_rent"),
        "requested_term_months": d.get("requested_term_months"),
        "channel": d.get("reply_channel"),
        "contact": d.get("reply_contact"),
        "alert_status": d.get("alert_status"),
        "decision": d.get("decision"),
        "manager_note": d.get("manager_note"),
        "decided_by": d.get("decided_by"),
        "decided_at": d.get("decided_at"),
        "tenant_notice_status": d.get("tenant_notice_status"),
        "tenant_notice_mode": d.get("tenant_notice_mode"),
        "decision_history": d.get("decision_history") or [],
        "created_at": row["created_at"].isoformat() if hasattr(row.get("created_at"), "isoformat") else row.get("created_at"),
        "updated_at": row["updated_at"].isoformat() if hasattr(row.get("updated_at"), "isoformat") else row.get("updated_at"),
    }


async def list_requests(open_only: bool = True, limit: int = 100) -> List[Dict[str, Any]]:
    where = "WHERE n.notification_type = ANY(%s)" + (" AND n.status = ANY(%s)" if open_only else "")
    params: list = [list(RENEWAL_TYPES)] + ([list(OPEN_STATUSES)] if open_only else [])
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(f"{_SELECT} {where} ORDER BY n.created_at DESC LIMIT %s", params + [limit])
            return [_item(r) for r in await cur.fetchall()]


async def get_request(notification_id: int) -> Optional[Dict[str, Any]]:
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(f"{_SELECT} WHERE n.notification_id = %s", (notification_id,))
            row = await cur.fetchone()
    return _item(row) if row else None


# ── Wording ──────────────────────────────────────────────────────────────────

def _checklist(country: Optional[str] = None) -> str:
    from app.core_workflows.rent_renewal.document_tracking.config import (
        get_document_label, get_required_document_types,
    )
    return ", ".join(get_document_label(d, country) for d in get_required_document_types())


def decision_update(decision: str, req: Dict[str, Any], note: Optional[str]) -> str:
    """The update itself, one paragraph (also the template's {{3}})."""
    note = (note or "").strip()
    ends = nice_date(req.get("lease_end_date"))
    if decision == "approve":
        text = (f"your property manager has approved the renewal of your lease (the current lease ends on {ends}). "
                f"We'll send you the new lease agreement to sign. Please have these documents ready: {_checklist(req.get('property_country'))}. "
                "We'll tell you how to send them; documents can't be received in this chat yet.")
        return text + (f" Note from your property manager: {note}" if note else "")
    if decision == "request_info":
        return (f"your property manager needs a little more information before deciding: {note} "
                "Please reply to this message with your answer.")
    if decision == "decline":
        text = f"your property manager has decided not to renew your lease, which ends on {ends}."
        return text + (f" Their note: {note}" if note else "")
    raise ValueError(decision)


def tenant_text(decision: str, req: Dict[str, Any], note: Optional[str]) -> str:
    first = (req.get("tenant_name") or "").split(" ")[0]
    hello = f"Hi {first}, " if first else "Hi, "
    where = req.get("property_address") or "your home"
    update = decision_update(decision, req, note)
    return (f"{hello}an update on your lease renewal for {where}: {update[0].upper()}{update[1:]}"
            " If you have any questions, just reply here.")


# ── Sending ──────────────────────────────────────────────────────────────────

def resolve_target(req: Dict[str, Any]) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """(send_channel, address, original_channel). The channel the tenant wrote
    from; WhatsApp for voice calls and dashboard-made requests with a phone."""
    channel = (req.get("channel") or "").lower()
    contact = req.get("contact") or req.get("tenant_contact")
    if not contact:
        return None, None, channel or None
    if channel == "email" or is_email(contact):
        return "email", normalize_contact(contact), channel or "email"
    phone = normalize_phone(contact)
    return ("whatsapp", phone, channel or "whatsapp") if phone else (None, None, channel or None)


async def send_to_tenant(decision: str, req: Dict[str, Any], note: Optional[str]) -> Dict[str, Any]:
    """Never raises. status: SENT | MOCKED | FAILED | NO_TEMPLATE | BLOCKED | SKIPPED."""
    text = tenant_text(decision, req, note)
    send_channel, to, orig = resolve_target(req)
    out: Dict[str, Any] = {"status": "SKIPPED", "channel": send_channel, "to": to, "text": text,
                           "original_channel": orig}
    if not send_channel:
        out["error"] = "no tenant contact on file"
        return out
    try:
        if send_channel == "whatsapp":
            from app.whatsapp_send import send_whatsapp
            first = (req.get("tenant_name") or "").split(" ")[0] or "there"
            res = await send_whatsapp(to, text, template_key="renewal_update",
                                      params=[first, req.get("property_address") or "your home",
                                              decision_update(decision, req, note)])
        else:
            from app.outbound import send_message
            res = await send_message("email", to, text, subject="Update on your lease renewal")
            res["mode"] = "email"
        out.update({"status": res.get("status"), "error": res.get("error"), "mode": res.get("mode"),
                    "message_id": res.get("message_id"), "text": res.get("text") or text})
    except Exception as e:
        logger.error("[renewal] tenant message for request #%s failed: %s", req.get("notification_id"), e)
        out.update({"status": "FAILED", "error": str(e)})
    return out


# ── Decision ─────────────────────────────────────────────────────────────────

async def decide(notification_id: int, decision: str, note: Optional[str], actor: str,
                 request_id: Optional[str] = None) -> Dict[str, Any]:
    if decision not in DECISIONS:
        raise ValueError(f"unknown decision {decision!r}")
    if decision == "request_info" and not (note or "").strip():
        raise NoteRequired("Write the question for the tenant.")
    new_status = DECISIONS[decision]
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    stamp = {"decision": decision, "manager_note": (note or "").strip() or None, "decided_by": actor,
             "decided_at": now, "human_decision_pending": decision == "request_info"}

    # Claim the request atomically: only an open one can be decided, once.
    async with await psycopg.AsyncConnection.connect(_url()) as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE manager_notifications
                SET status = %s, details = COALESCE(details, '{}'::jsonb) || %s::jsonb,
                    updated_at = CURRENT_TIMESTAMP
                WHERE notification_id = %s AND status = ANY(%s) AND notification_type = ANY(%s)
                RETURNING notification_id
                """,
                (new_status, json.dumps(stamp), notification_id, list(OPEN_STATUSES), list(RENEWAL_TYPES)),
            )
            claimed = await cur.fetchone()
        await conn.commit()
    if not claimed:
        raise RenewalNotPending(notification_id)

    req = await get_request(notification_id) or {"notification_id": notification_id}
    notice = await send_to_tenant(decision, req, note)

    from app.core_workflows.rent_renewal.renewal_intent.repository import merge_manager_notification
    try:
        await merge_manager_notification(notification_id, {
            "tenant_notice_status": notice.get("status"), "tenant_notice_mode": notice.get("mode"),
            "tenant_notice_channel": notice.get("channel"), "tenant_notice_error": notice.get("error"),
            "tenant_notice_text": notice.get("text"), "decision_history": (req.get("decision_history") or []) + [stamp],
        })
    except Exception as e:
        logger.warning("[renewal] could not store the tenant notice on #%s: %s", notification_id, e)

    await _record(notification_id, decision, new_status, note, actor, req, notice, request_id)
    return {"notification_id": notification_id, "decision": decision, "new_status": new_status,
            "tenant_notified": str(notice.get("status")).upper() in ("SENT", "DELIVERED"),
            "tenant_notification_status": notice.get("status"),
            "tenant_notification_mode": notice.get("mode"),
            "tenant_notification_error": notice.get("error"),
            "tenant_message": notice.get("text")}


async def _record(notification_id, decision, new_status, note, actor, req, notice, request_id) -> None:
    verb = {"approve": "approved", "request_info": "asked for more information on",
            "decline": "declined"}[decision]
    who = req.get("tenant_name") or req.get("tenant_id")
    try:
        from database.audit_repository import audit_repository
        await audit_repository.create_audit_log(
            action="RENEWAL_DECISION", actor=actor,
            details=f"Manager {verb} renewal request #{notification_id} ({who}, lease {req.get('lease_id')})"
                    + (f". Note: {note}" if note else "")
                    + f". Tenant message: {notice.get('status')}"
                    + (f" ({notice.get('mode')})" if notice.get("mode") else ""),
            after_state={"notification_id": notification_id, "lease_id": req.get("lease_id"),
                         "tenant_id": req.get("tenant_id"), "decision": decision, "status": new_status,
                         "note": note, "tenant_notice": {k: notice.get(k) for k in ("status", "mode", "channel", "error")}},
            request_id=request_id,
        )
    except Exception as e:
        logger.warning("[renewal] audit log failed for #%s: %s", notification_id, e)

    orig, contact = req.get("channel"), req.get("contact")
    if orig and contact:
        try:
            from database.conversation_repository import conversation_repository
            await conversation_repository.append_system_event(
                conversation_id_for(orig, contact),
                f"Manager {verb} the renewal request. Sent to tenant ({notice.get('channel')}, "
                f"{notice.get('status')}): {notice.get('text')}",
                f"renewal_{decision}",
            )
        except Exception as e:
            logger.warning("[renewal] transcript note failed for #%s: %s", notification_id, e)
