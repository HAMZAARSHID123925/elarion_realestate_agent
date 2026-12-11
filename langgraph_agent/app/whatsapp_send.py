"""
WhatsApp messages the business starts (P4-5): free text only inside the
24-hour customer-service window, an approved Meta template outside it.

Meta delivers a free-text message only if the person messaged the business in
the last 24 hours; otherwise the send is accepted by the API and then fails
(error 131047). So every proactive WhatsApp message (renewal reminders, the
manager's renewal decision) goes through send_whatsapp():

  inside the window  -> the full free-text message
  outside the window -> the approved template named in the environment, with
                        its body parameters
  outside, no template configured -> not sent (status NO_TEMPLATE), so the
                        caller can record it and a person can follow up

The window is read from the tenant's WhatsApp transcript (last 'tenant'
message in conversation_messages). If it can't be read, the template is used.

Templates (create them in Meta, then set the environment variables):
  WHATSAPP_TEMPLATE_RENEWAL_REMINDER   e.g. lease_renewal_reminder
  WHATSAPP_TEMPLATE_RENEWAL_UPDATE     e.g. lease_renewal_update
  WHATSAPP_TEMPLATE_LANGUAGE           language code, default "en"
The exact bodies are in TEMPLATES below and in docs/reports/latest.md.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, List, Optional

import psycopg

from app.utils.conversation import conversation_id_for

logger = logging.getLogger(__name__)

# Stay a little inside Meta's 24 hours: a send takes time, clocks drift.
WINDOW_HOURS = 23.5

TEMPLATES: Dict[str, Dict[str, Any]] = {
    "renewal_reminder": {
        "env": "WHATSAPP_TEMPLATE_RENEWAL_REMINDER",
        "suggested_name": "lease_renewal_reminder",
        "category": "UTILITY",
        "params": ["tenant first name", "property", "lease end date", "days left"],
        "body": ("Hi {{1}}, your lease for {{2}} ends on {{3}}, which is {{4}} days from now. "
                 "Would you like to renew it? Reply YES to renew, NO if you plan to move out, "
                 "or tell us what you would like to discuss."),
    },
    "renewal_update": {
        "env": "WHATSAPP_TEMPLATE_RENEWAL_UPDATE",
        "suggested_name": "lease_renewal_update",
        "category": "UTILITY",
        "params": ["tenant first name", "property", "the update"],
        "body": ("Hi {{1}}, there is an update on your lease renewal for {{2}}: {{3}} "
                 "Reply to this message if you have any questions."),
    },
    # P5-3 / P5-6: rent
    "rent_due": {
        "env": "WHATSAPP_TEMPLATE_RENT_DUE",
        "suggested_name": "rent_due_reminder",
        "category": "UTILITY",
        "params": ["tenant first name", "amount with currency", "property", "due date"],
        "body": ("Hi {{1}}, a reminder that your rent of {{2}} for {{3}} is due on {{4}}. "
                 "Reply to this message if you have any questions or if you have already paid."),
    },
    "rent_overdue": {
        "env": "WHATSAPP_TEMPLATE_RENT_OVERDUE",
        "suggested_name": "rent_overdue_reminder",
        "category": "UTILITY",
        "params": ["tenant first name", "amount with currency", "property", "due date", "days overdue"],
        "body": ("Hi {{1}}, your rent of {{2}} for {{3}} was due on {{4}} and is now {{5}} days overdue. "
                 "Please pay as soon as possible, or reply to this message if you have already paid."),
    },
    "rent_update": {
        "env": "WHATSAPP_TEMPLATE_RENT_UPDATE",
        "suggested_name": "rent_payment_update",
        "category": "UTILITY",
        "params": ["tenant first name", "property", "the update"],
        "body": ("Hi {{1}}, there is an update on your rent payment for {{2}}: {{3}} "
                 "Reply to this message if you have any questions."),
    },
}


def template_name(key: str) -> Optional[str]:
    """The approved template's name from the environment, or None if not configured."""
    name = (os.getenv(TEMPLATES[key]["env"]) or "").strip()
    return name or None


def template_language() -> str:
    return (os.getenv("WHATSAPP_TEMPLATE_LANGUAGE") or "en").strip()


def clean_param(value: Any, limit: int = 900) -> str:
    """Meta rejects template parameters with new lines, tabs or more than 4
    consecutive spaces; keep each one on a single line."""
    text = re.sub(r"\s+", " ", str(value if value is not None else "")).strip()
    return (text[: limit - 1] + "…") if len(text) > limit else (text or "-")


def render_template(key: str, params: List[Any]) -> str:
    """The text the tenant will see, for logs and the transcript."""
    body = TEMPLATES[key]["body"]
    for i, value in enumerate(params, start=1):
        body = body.replace("{{%d}}" % i, clean_param(value))
    return body


async def within_window(contact: str) -> bool:
    """True if this WhatsApp number sent us a message in the last WINDOW_HOURS."""
    url = os.getenv("DATABASE_URL")
    if not url or not contact:
        return False
    try:
        async with await psycopg.AsyncConnection.connect(url) as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT EXISTS (
                        SELECT 1 FROM conversation_messages
                        WHERE  conversation_id = %s AND sender_type = 'tenant'
                          AND  timestamp >= CURRENT_TIMESTAMP::timestamp - make_interval(mins => %s)
                    )
                    """,
                    (conversation_id_for("whatsapp", contact), int(WINDOW_HOURS * 60)),
                )
                row = await cur.fetchone()
                return bool(row and row[0])
    except Exception as e:
        logger.warning("[whatsapp] could not read the 24-hour window for %s: %s", contact, e)
        return False


async def send_whatsapp(to: str, text: str, *, template_key: Optional[str] = None,
                        params: Optional[List[Any]] = None) -> Dict[str, Any]:
    """Sends `text` if the 24-hour window is open, otherwise the template.
    Result: dispatch result + mode ('text' | 'template' | 'none') and the
    'text' actually sent. Never raises."""
    from app.core_workflows.rent_renewal.renewal_reminder.channels import (
        dispatch_reminder, dispatch_whatsapp_template,
    )
    try:
        if await within_window(to):
            res = await dispatch_reminder(recipient=to, subject="", body=text, channel="whatsapp")
            return {**res, "mode": "text", "text": text}
        name = template_name(template_key) if template_key else None
        if not name:
            env = TEMPLATES[template_key]["env"] if template_key else "a template"
            logger.warning("[whatsapp] %s is outside the 24-hour window and %s is not set: not sent", to, env)
            return {"success": False, "status": "NO_TEMPLATE", "channel": "whatsapp", "recipient": to,
                    "mode": "none", "text": text,
                    "error": f"outside the 24-hour window and no approved template configured ({env})"}
        values = [clean_param(p) for p in (params or [])]
        res = await dispatch_whatsapp_template(to, name, template_language(), values)
        return {**res, "mode": "template", "template": name, "text": render_template(template_key, values)}
    except Exception as e:
        logger.error("[whatsapp] send to %s failed: %s", to, e)
        return {"success": False, "status": "FAILED", "channel": "whatsapp", "recipient": to,
                "mode": "none", "text": text, "error": str(e)}
