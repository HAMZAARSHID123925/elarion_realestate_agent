"""
Renewal Reminder Channel Dispatcher — Phase 2, Workflow #4.

Dispatches messages across Email, WhatsApp, and Mock channels.
Handles authentication, API payload assembly, and graceful fallbacks.
"""
import os
import logging
import httpx
from typing import Any, Dict, List, Optional

from app.core_workflows.rent_renewal.renewal_reminder.config import get_from_email_address

logger = logging.getLogger(__name__)

# Credentials are read at call time (not at import), so a changed or removed
# environment variable takes effect immediately and tests can unset them.
def _env(name: str, default: Optional[str] = None) -> Optional[str]:
    return os.getenv(name, default)


async def dispatch_reminder(
    recipient: str,
    subject: str,
    body: str,
    channel: str = "email",
) -> Dict[str, Any]:
    """
    Dispatches a reminder message to the recipient over the chosen channel.

    Args:
        recipient: Email address or phone number.
        subject: Message subject.
        body: Plaintext body content.
        channel: 'email' | 'whatsapp' | 'mock'

    Returns:
        Dict with keys:
            success (bool),
            status (str: SENT | DELIVERED | MOCKED | FAILED),
            channel (str),
            recipient (str),
            message_id (str, optional),
            error (str, optional)
    """
    channel_norm = channel.strip().lower()

    if channel_norm in ("email", "whatsapp"):
        from app.utils.send_allowlist import blocked_result, send_allowed
        if not send_allowed(recipient):
            return blocked_result(channel_norm, recipient)

    if channel_norm == "email":
        return await _dispatch_email(recipient, subject, body)
    elif channel_norm == "whatsapp":
        return await _dispatch_whatsapp(recipient, body)
    else:
        return _dispatch_mock(recipient, subject, body, channel=channel_norm)


async def _dispatch_email(recipient: str, subject: str, body: str) -> Dict[str, Any]:
    """Dispatches via Resend API or logs locally if unconfigured."""
    from_address = get_from_email_address()
    RESEND_API_KEY = _env("RESEND_API_KEY")

    if not RESEND_API_KEY:
        logger.info(
            "[Mock Email Outbound] RESEND_API_KEY not set. Sent renewal reminder to %s. Subject: %s",
            recipient,
            subject,
        )
        return {
            "success": True,
            "status": "MOCKED",
            "channel": "email",
            "recipient": recipient,
            "message_id": f"mock-email-{os.urandom(4).hex()}",
        }

    try:
        url = "https://api.resend.com/emails"
        headers = {
            "Authorization": f"Bearer {RESEND_API_KEY}",
            "Content-Type": "application/json",
        }
        payload = {
            "from": from_address,
            "to": [recipient],
            "subject": subject,
            "text": body,
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(url, json=payload, headers=headers)
            if response.status_code in (200, 201):
                data = response.json()
                msg_id = data.get("id", "")
                logger.info("Resend email sent successfully to %s: id=%s", recipient, msg_id)
                return {
                    "success": True,
                    "status": "SENT",
                    "channel": "email",
                    "recipient": recipient,
                    "message_id": msg_id,
                }
            else:
                err_msg = f"Resend API error HTTP {response.status_code}: {response.text}"
                logger.error(err_msg)
                return {
                    "success": False,
                    "status": "FAILED",
                    "channel": "email",
                    "recipient": recipient,
                    "error": err_msg,
                }
    except Exception as e:
        logger.error("Exception sending email via Resend: %s", e, exc_info=True)
        return {
            "success": False,
            "status": "FAILED",
            "channel": "email",
            "recipient": recipient,
            "error": str(e),
        }


async def _dispatch_whatsapp(recipient: str, body: str) -> Dict[str, Any]:
    """Free-text WhatsApp message (only delivered inside the 24-hour window)."""
    return await _post_whatsapp(recipient, {"type": "text", "text": {"body": body}}, kind="text")


async def dispatch_whatsapp_template(
    recipient: str,
    template_name: str,
    language: str = "en",
    body_params: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Approved Meta template message (P4-5): the only kind Meta delivers outside
    the 24-hour window. body_params fill {{1}}, {{2}}, ... in order.
    Same result shape as dispatch_reminder; the allowlist applies."""
    from app.utils.send_allowlist import blocked_result, send_allowed
    if not send_allowed(recipient):
        return blocked_result("whatsapp", recipient)
    template: Dict[str, Any] = {"name": template_name, "language": {"code": language}}
    if body_params:
        template["components"] = [{
            "type": "body",
            "parameters": [{"type": "text", "text": str(p)} for p in body_params],
        }]
    return await _post_whatsapp(recipient, {"type": "template", "template": template},
                                kind=f"template {template_name}")


async def _post_whatsapp(recipient: str, message: Dict[str, Any], kind: str) -> Dict[str, Any]:
    """Posts one message to the Meta WhatsApp Cloud API, or logs it (MOCKED)
    when the credentials are not configured."""
    WHATSAPP_ACCESS_TOKEN = _env("WHATSAPP_ACCESS_TOKEN")
    WHATSAPP_PHONE_NUMBER_ID = _env("WHATSAPP_PHONE_NUMBER_ID")
    WHATSAPP_API_VERSION = _env("WHATSAPP_API_VERSION", "v25.0")
    if not WHATSAPP_ACCESS_TOKEN or not WHATSAPP_PHONE_NUMBER_ID:
        logger.info("[Mock WhatsApp Outbound] credentials not set. %s to %s.", kind, recipient)
        return {
            "success": True,
            "status": "MOCKED",
            "channel": "whatsapp",
            "recipient": recipient,
            "message_id": f"mock-wa-{os.urandom(4).hex()}",
        }

    try:
        url = f"https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages"
        headers = {
            "Authorization": f"Bearer {WHATSAPP_ACCESS_TOKEN}",
            "Content-Type": "application/json",
        }
        # Format phone number: digits only, no leading +
        clean_number = "".join(ch for ch in recipient if ch.isdigit())

        payload = {"messaging_product": "whatsapp", "to": clean_number, **message}

        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(url, json=payload, headers=headers)
            if response.status_code in (200, 201):
                data = response.json()
                messages = data.get("messages", [])
                msg_id = messages[0].get("id") if messages else "wa-sent"
                logger.info("WhatsApp %s sent to %s: id=%s", kind, recipient, msg_id)
                return {
                    "success": True,
                    "status": "SENT",
                    "channel": "whatsapp",
                    "recipient": recipient,
                    "message_id": msg_id,
                }
            err_msg = f"Meta WhatsApp API error HTTP {response.status_code}: {response.text}"
            logger.error(err_msg)
            return {
                "success": False,
                "status": "FAILED",
                "channel": "whatsapp",
                "recipient": recipient,
                "error": err_msg,
            }
    except Exception as e:
        logger.error("Exception sending WhatsApp %s: %s", kind, e, exc_info=True)
        return {
            "success": False,
            "status": "FAILED",
            "channel": "whatsapp",
            "recipient": recipient,
            "error": str(e),
        }


def _dispatch_mock(recipient: str, subject: str, body: str, channel: str = "mock") -> Dict[str, Any]:
    """Logs mock message dispatch locally."""
    logger.info("[Mock Channel %s] Sent to: %s | Subject: %s", channel, recipient, subject)
    return {
        "success": True,
        "status": "MOCKED",
        "channel": channel,
        "recipient": recipient,
        "message_id": f"mock-{channel}-{os.urandom(4).hex()}",
    }
