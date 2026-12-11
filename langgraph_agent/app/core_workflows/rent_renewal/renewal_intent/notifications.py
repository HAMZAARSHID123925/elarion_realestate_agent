"""
Manager Notification Service — Phase 3, Workflow #4.

Alerts property managers when a tenant states renewal intent (YES) or requests negotiation.
Enforces the strict Human-in-the-Loop boundary:
    Tenant Intent != Renewal Approval.
All positive intents require human authorization before renewal is approved.
"""
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Optional

from app.core_workflows.rent_renewal.renewal_intent import repository

logger = logging.getLogger(__name__)


async def notify_manager_of_renewal_intent(
    lease_id: str,
    tenant_id: str,
    tenant_name: str,
    property_id: str,
    property_address: str,
    intent: str,
    tenant_response: str,
    current_rent: float = 0.0,
    lease_end_date: str = "",
    requested_term: Optional[int] = None,
    proposed_rent: Optional[float] = None,
    channel: Optional[str] = None,
    contact: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Records the manager's review task in manager_notifications and alerts the
    team (P4-4). One open request per lease: a further YES / NEGOTIATION while
    one is still PENDING (or INFO_REQUESTED) updates that request instead of
    adding a duplicate card, and alerts again with the update.

    channel / contact: where the tenant wrote from, so the manager's decision
    is sent back on the same channel (P4-6).

    Returns notification_id, notification_type, title, status, details,
    updated (bool) and alert_status (DISPATCHED | LOGGED_ONLY | FAILED).
    Raises if the row can't be written (the caller escalates).
    """
    if intent == "NEGOTIATION":
        notif_type = "RENEWAL_NEGOTIATION"
        title = f"Renewal negotiation: {tenant_name} ({property_address})"
        action_required = "Review the tenant's requested terms and reply with a renewal offer."
    else:
        notif_type = "RENEWAL_INTENT_YES"
        title = f"Tenant wants to renew: {tenant_name} ({property_address})"
        action_required = "Review the tenant and approve the renewal, ask for more information, or decline."

    message = {
        "intent": intent,
        "text": tenant_response,
        "proposed_rent": proposed_rent,
        "requested_term_months": requested_term,
        "channel": channel,
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    from app.money import currency_for_property
    currency = await currency_for_property(property_id)
    details = {
        "currency": currency,
        "tenant_name": tenant_name,
        "property_address": property_address,
        "current_monthly_rent": current_rent,
        "lease_end_date": lease_end_date,
        "tenant_verbatim_response": tenant_response,
        "intent_classified": intent,
        "requested_term_months": requested_term,
        "proposed_rent": proposed_rent,
        "action_required": action_required,
        "human_decision_pending": True,
        "reply_channel": channel,
        "reply_contact": contact,
    }

    existing = await repository.get_open_manager_notification(lease_id)
    if existing:
        notification_id = existing["notification_id"]
        history = list((existing.get("details") or {}).get("messages") or [])
        details["messages"] = history + [message]
        # A negotiation outranks a plain yes: keep the card a negotiation once asked.
        keep_type = existing["notification_type"] if existing["notification_type"] == "RENEWAL_NEGOTIATION" else notif_type
        await repository.merge_manager_notification(
            notification_id, details, notification_type=keep_type,
            title=title if keep_type == notif_type else None)
        notif_type, updated = keep_type, True
    else:
        details["messages"] = [message]
        notification_id = await repository.create_manager_notification(
            notification_type=notif_type,
            lease_id=lease_id,
            tenant_id=tenant_id,
            property_id=property_id,
            title=title,
            details=details,
        )
        updated = False

    logger.info("[HITL] Renewal request #%s for lease %s (%s, %s).",
                notification_id, lease_id, intent, "updated" if updated else "new")

    alert_status = await _alert_team(notification_id, intent, tenant_name, tenant_id, property_address,
                                     lease_id, lease_end_date, current_rent, tenant_response, channel,
                                     proposed_rent, requested_term, updated, currency)
    try:
        await repository.merge_manager_notification(
            notification_id, {"alert_status": alert_status,
                              "alerted_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    except Exception as e:  # the request exists; a missing alert stamp is not fatal
        logger.warning("Could not stamp the alert on renewal request #%s: %s", notification_id, e)

    return {
        "notification_id": notification_id,
        "notification_type": notif_type,
        "title": title,
        "status": "PENDING",
        "details": details,
        "updated": updated,
        "alert_status": alert_status,
    }


async def _alert_team(notification_id, intent, tenant_name, tenant_id, property_address, lease_id,
                      lease_end_date, current_rent, tenant_text, channel, proposed_rent, requested_term,
                      updated, currency=None) -> str:
    import asyncio
    from app.jobs.alerts import alert_service
    try:
        record = await asyncio.to_thread(
            alert_service.send_renewal_intent_alert, notification_id, intent, tenant_name, tenant_id,
            property_address, lease_id, lease_end_date, current_rent, tenant_text, channel,
            proposed_rent, requested_term, updated, currency)
        return record.get("status", "FAILED")
    except Exception as e:
        logger.error("Renewal alert for request #%s failed: %s", notification_id, e)
        return "FAILED"
