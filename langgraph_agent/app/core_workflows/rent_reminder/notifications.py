"""
Outbound notification helpers for the Rent Reminder workflow.

The rent reminder graph is synchronous (it is invoked via .invoke(), often
inside asyncio.to_thread), while the channel dispatcher is async. These helpers
bridge the two safely and give the nodes a single place to send tenant notices
and manager escalation alerts.
"""
import asyncio
import concurrent.futures
import logging
from typing import Any, Dict, Optional

from app.core_workflows.rent_renewal.renewal_reminder.channels import dispatch_reminder
from app.jobs.alerts import alert_service

logger = logging.getLogger(__name__)


def _run_coro_sync(coro):
    """Runs a coroutine to completion from sync code, whether or not an event
    loop is already running in this thread."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, coro).result()


def send_tenant_notice(
    phone: Optional[str],
    email: Optional[str],
    subject: str,
    body: str,
) -> Dict[str, Any]:
    """Sends a rent notice to the tenant. WhatsApp is preferred when a phone
    number is on file, email otherwise.

    Returns the dispatcher result dict (success, status, channel, recipient, ...).
    status is one of SENT | MOCKED | FAILED | NO_CONTACT.
    """
    if phone:
        recipient, channel = phone, "whatsapp"
    elif email:
        recipient, channel = email, "email"
    else:
        return {"success": False, "status": "NO_CONTACT", "channel": None,
                "recipient": None, "error": "Tenant has no phone or email on file"}

    try:
        # Looked up at call time so tests / --dry-run can patch it.
        return _run_coro_sync(dispatch_reminder(recipient, subject, body, channel=channel))
    except Exception as e:  # never let a channel failure crash the graph
        logger.error("Rent notice dispatch to %s failed: %s", recipient, e, exc_info=True)
        return {"success": False, "status": "FAILED", "channel": channel,
                "recipient": recipient, "error": str(e)}


def send_manager_escalation(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Sends the escalation dossier to the property manager via the shared
    AlertService (logged + posted to TEAM_ALERT_WEBHOOK_URL when configured)."""
    try:
        return alert_service.send_rent_escalation_alert(
            tenant_id=payload.get("tenant_id"),
            tenant_name=payload.get("tenant_name"),
            property_address=payload.get("property_address"),
            rent_amount=payload.get("rent_amount") or 0.0,
            days_overdue=payload.get("days_overdue") or 0,
            reason=payload.get("escalation_reason", ""),
            payload=payload,
        )
    except Exception as e:
        logger.error("Manager escalation alert failed: %s", e, exc_info=True)
        return {"status": "FAILED", "error": str(e)}
