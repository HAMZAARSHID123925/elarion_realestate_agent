"""
Renewal Reminder Service — Phase 2, Workflow #4.

Batch orchestration service that consumes PENDING lease_expiry_events,
renders message templates, dispatches notifications via configured channels,
records persistent reminder history, and updates event statuses.

P4-7 (Phase 4):
  * one reminder per lease per run: the most urgent pending window is sent,
    older pending windows of the same lease become SUPERSEDED (a lease 51 days
    from its end has crossed both the 90- and 60-day windows);
  * no reminder when the tenant already answered (YES / NEGOTIATION / NO, or a
    renewal request is open or decided): the event becomes SKIPPED_ANSWERED;
  * WhatsApp goes through app.whatsapp_send: free text inside the 24-hour
    window, the approved "renewal_reminder" template outside it, nothing (and
    status NO_TEMPLATE) when no template is configured;
  * recipients are normalized (E.164 / lower-case email);
  * after a WhatsApp reminder the tenant's conversation is primed for renewal,
    so a bare "YES" reaches the renewal workflow.

Event statuses: SENT | FAILED | SUPERSEDED | SKIPPED_ANSWERED | NO_TEMPLATE.
"""
import logging
from typing import Any, Dict, List

from app.core_workflows.rent_renewal.lease_context import nice_date
from app.core_workflows.rent_renewal.renewal_reminder.templates import render_renewal_reminder_message
from app.core_workflows.rent_renewal.renewal_reminder.channels import dispatch_reminder
from app.core_workflows.rent_renewal.renewal_reminder.config import get_default_channel
from app.core_workflows.rent_renewal.renewal_reminder import repository
from app.utils.phone import is_email, normalize_contact, normalize_phone

logger = logging.getLogger(__name__)

SENT_STATUSES = {"SENT", "DELIVERED", "MOCKED"}


def _infer_channel(contact: str, default_channel: str) -> str:
    """Infers communication channel based on recipient format."""
    if "@" in contact:
        return "email"
    elif any(ch.isdigit() for ch in contact):
        return "whatsapp"
    return default_channel


def most_urgent_per_lease(events: List[Dict[str, Any]]):
    """(to_send, superseded): one event per lease -- the smallest window."""
    best: Dict[str, Dict[str, Any]] = {}
    for e in events:
        cur = best.get(e["lease_id"])
        if cur is None or e["window_days"] < cur["window_days"]:
            best[e["lease_id"]] = e
    keep = {id(e) for e in best.values()}
    return list(best.values()), [e for e in events if id(e) not in keep]


def _template_params(event: Dict[str, Any]):
    """(template_key, params) for the WhatsApp template version of a reminder."""
    first = (event.get("tenant_name") or "").split(" ")[0] or "there"
    where = event.get("property_address") or "your home"
    ends = nice_date(str(event.get("expiry_date")))
    days = int(event.get("days_remaining") or 0)
    if days <= 0:
        update = (f"your lease ended on {ends} and no renewal has been agreed yet. Please reply YES to renew, "
                  "or tell us if you are moving out.")
        return "renewal_update", [first, where, update]
    return "renewal_reminder", [first, where, ends, str(days)]


async def run_renewal_reminder_dispatch() -> Dict[str, Any]:
    """
    Executes a batch run to dispatch reminders for all PENDING expiry events.

    Returns:
        Summary dict containing counts of processed, sent, failed, and details.
    """
    default_channel = get_default_channel()
    logger.info("--- Starting Renewal Reminder Batch Dispatch ---")

    try:
        pending_events = await repository.get_pending_expiry_events()
    except Exception as e:
        logger.error("Failed to fetch pending expiry events: %s", e, exc_info=True)
        return {
            "status": "FAILED",
            "events_scanned": 0,
            "reminders_sent": 0,
            "errors_count": 1,
            "error": str(e),
        }

    summary: Dict[str, Any] = {
        "status": "COMPLETED",
        "events_scanned": len(pending_events),
        "reminders_sent": 0,
        "reminders_failed": 0,
        "superseded": 0,
        "skipped_answered": 0,
        "no_template": 0,
        "errors_count": 0,
        "details": [],
    }

    logger.info("Found %d pending expiry events to process.", len(pending_events))
    to_send, superseded = most_urgent_per_lease(pending_events)

    for event in superseded:
        await repository.mark_expiry_event_status(event["event_id"], "SUPERSEDED")
        summary["superseded"] += 1
        summary["details"].append({"event_id": event["event_id"], "lease_id": event["lease_id"],
                                   "window_days": event["window_days"], "status": "SUPERSEDED"})

    for event in to_send:
        event_id = event["event_id"]
        lease_id = event["lease_id"]
        tenant_id = event["tenant_id"]
        property_id = event["property_id"]
        window_days = event["window_days"]
        days_remaining = event["days_remaining"]
        expiry_date_str = str(event["expiry_date"])
        tenant_name = event["tenant_name"]
        raw_contact = event["tenant_contact"] or ""
        property_address = event["property_address"]
        monthly_rent = float(event.get("monthly_rent") or 0.0)
        reminder_type = event["event_name"]

        try:
            answered = await repository.tenant_already_answered(lease_id)
            if answered:
                await repository.mark_expiry_event_status(event_id, "SKIPPED_ANSWERED")
                summary["skipped_answered"] += 1
                summary["details"].append({"event_id": event_id, "lease_id": lease_id, "tenant_id": tenant_id,
                                           "window_days": window_days, "status": "SKIPPED_ANSWERED",
                                           "answered": f"{answered['source']}:{answered['what']}"})
                continue

            # 1. Render message
            msg = render_renewal_reminder_message(
                window_days=window_days,
                tenant_name=tenant_name,
                property_address=property_address,
                expiry_date_str=nice_date(expiry_date_str),
                monthly_rent=monthly_rent,
                days_remaining=days_remaining,
                currency=event.get("currency"),
            )

            # 2. Determine channel and normalize the recipient
            channel = _infer_channel(raw_contact, default_channel) if raw_contact else default_channel
            if channel == "whatsapp":
                recipient = normalize_phone(raw_contact) or raw_contact
            elif channel == "email" and is_email(raw_contact):
                recipient = normalize_contact(raw_contact)
            else:
                recipient = raw_contact or "unknown"

            # 3. Dispatch
            mode = channel
            sent_text = msg["body"]
            if not raw_contact:
                dispatch_result = {"success": False, "status": "FAILED", "error": "no tenant contact on file"}
            elif channel == "whatsapp":
                from app.whatsapp_send import send_whatsapp
                key, params = _template_params(event)
                dispatch_result = await send_whatsapp(recipient, msg["body"], template_key=key, params=params)
                mode = dispatch_result.get("mode") or "none"
                sent_text = dispatch_result.get("text") or msg["body"]
            else:
                dispatch_result = await dispatch_reminder(
                    recipient=recipient,
                    subject=msg["subject"],
                    body=msg["body"],
                    channel=channel,
                )

            dispatch_status = dispatch_result.get("status", "SENT")
            is_success = dispatch_status in SENT_STATUSES
            error_msg = dispatch_result.get("error")

            # 4. Prime the WhatsApp conversation so the reply reaches the renewal workflow
            primed = None
            if is_success and channel == "whatsapp":
                from app.core_workflows.rent_renewal.renewal_reminder.conversation import (
                    prime_renewal_conversation,
                )
                primed = await prime_renewal_conversation(recipient, event, sent_text)

            # 5. Record reminder history
            reminder_id = await repository.record_renewal_reminder(
                lease_id=lease_id,
                tenant_id=tenant_id,
                property_id=property_id,
                channel=channel,
                recipient=recipient,
                reminder_type=reminder_type,
                message_body=sent_text,
                status=dispatch_status,
                event_id=event_id,
                error_message=error_msg,
                metadata={
                    "subject": msg["subject"],
                    "window_days": window_days,
                    "days_remaining": days_remaining,
                    "message_id": dispatch_result.get("message_id"),
                    "mode": mode,
                    "template": dispatch_result.get("template"),
                    "conversation": primed,
                },
            )

            # 6. Update event status
            new_event_status = "SENT" if is_success else ("NO_TEMPLATE" if dispatch_status == "NO_TEMPLATE" else "FAILED")
            await repository.mark_expiry_event_status(event_id, new_event_status)

            if is_success:
                summary["reminders_sent"] += 1
                logger.info(
                    "Reminder #%d sent to tenant %s (%s) for lease %s [type=%s, channel=%s, mode=%s]",
                    reminder_id, tenant_name, recipient, lease_id, reminder_type, channel, mode
                )
            else:
                summary["reminders_failed"] += 1
                if dispatch_status == "NO_TEMPLATE":
                    summary["no_template"] += 1
                logger.warning("Reminder dispatch failed for lease %s: %s", lease_id, error_msg)

            summary["details"].append({
                "event_id": event_id,
                "lease_id": lease_id,
                "tenant_id": tenant_id,
                "window_days": window_days,
                "reminder_id": reminder_id,
                "status": dispatch_status,
                "channel": channel,
                "mode": mode,
                "conversation": primed,
                "error": error_msg,
            })

        except Exception as e:
            logger.error(
                "Error processing reminder for event %s (lease %s): %s",
                event_id, lease_id, e, exc_info=True
            )
            summary["errors_count"] += 1
            summary["reminders_failed"] += 1
            summary["details"].append({
                "event_id": event_id,
                "lease_id": lease_id,
                "status": "ERROR",
                "error": str(e),
            })
            # Attempt to mark event as FAILED
            try:
                await repository.mark_expiry_event_status(event_id, "FAILED")
            except Exception:
                pass

    logger.info(
        "--- Renewal Reminder Batch Complete: scanned=%d sent=%d failed=%d superseded=%d skipped=%d errors=%d ---",
        summary["events_scanned"],
        summary["reminders_sent"],
        summary["reminders_failed"],
        summary["superseded"],
        summary["skipped_answered"],
        summary["errors_count"],
    )

    return summary
