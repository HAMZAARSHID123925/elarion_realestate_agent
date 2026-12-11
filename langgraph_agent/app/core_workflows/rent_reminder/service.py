"""
Daily rent scan (P5-3, P5-4): job `rent_reminder_scan`.

1. ensure_charges: this month's (and, inside the reminder lookahead, next
   month's) charge exists for every active lease;
2. for every open charge, rules.decide() picks PRE_DUE / DUE / FOLLOWUP /
   ESCALATE / DUE_AND_ESCALATE / nothing;
3. reminders go to the tenant's own channel -- WhatsApp through
   app.whatsapp_send (free text inside the 24-hour window, else the approved
   template, else nothing and status NO_TEMPLATE), email otherwise -- and are
   logged in rent_reminders; the charge is stamped only when really sent;
4. escalations become a human_escalations row for the tenant and lease
   (Approvals queue) plus a team alert.
Idempotent: a second run on the same day sends nothing new.
"""
from __future__ import annotations

import logging
from datetime import date
from typing import Any, Dict, List, Optional

from app.core_workflows.rent_reminder import ledger, messages, rules
from app.core_workflows.rent_renewal.lease_context import nice_date
from app.money import format_money
from app.utils.conversation import conversation_id_for
from app.utils.phone import is_email, normalize_contact, normalize_phone

logger = logging.getLogger(__name__)


async def send_to_tenant(contact: Optional[str], subject: str, text: str, template_key: Optional[str],
                         params: Optional[List[str]]) -> Dict[str, Any]:
    """Sends on the tenant's own channel. Result: status (SENT | BLOCKED | FAILED |
    NO_TEMPLATE | NO_CONTACT), channel, recipient, mode, template, text, error."""
    from app.core_workflows.rent_renewal.renewal_reminder.channels import dispatch_reminder
    from app.whatsapp_send import send_whatsapp

    raw = (contact or "").strip()
    if not raw:
        return {"status": "NO_CONTACT", "channel": None, "recipient": None, "mode": None, "text": text,
                "error": "tenant has no phone or email on file"}
    try:
        if is_email(raw):
            recipient = normalize_contact(raw)
            res = await dispatch_reminder(recipient=recipient, subject=subject, body=text, channel="email")
            res = {**res, "mode": "email", "text": text}
            channel = "email"
        else:
            recipient = normalize_phone(raw) or raw
            res = await send_whatsapp(recipient, text, template_key=template_key, params=params)
            channel = "whatsapp"
    except Exception as e:
        logger.error("[rent] send to %s failed: %s", raw, e)
        return {"status": "FAILED", "channel": None, "recipient": raw, "mode": None, "text": text, "error": str(e)}
    status = "SENT" if res.get("success") else str(res.get("status") or "FAILED").upper()
    return {"status": status, "channel": channel, "recipient": recipient, "mode": res.get("mode"),
            "template": res.get("template"), "text": res.get("text") or text, "error": res.get("error")}


async def _remind(charge: Dict[str, Any], kind: str, days_from_due: int) -> Dict[str, Any]:
    subject, text, key, params = messages.reminder(kind, charge, days_from_due)
    res = await send_to_tenant(charge.get("tenant_contact"), subject, text, key, params)
    await ledger.record_reminder(charge, kind, channel=res["channel"], recipient=res["recipient"], status=res["status"],
                                 mode=res["mode"], template=res.get("template"), message=res["text"], error=res.get("error"))
    if res["status"] == "SENT" and res["channel"]:
        await _transcript(res["channel"], res["recipient"], f"Rent reminder sent ({kind.lower().replace('_', '-')}, "
                                                           f"{res['mode']}): {res['text']}", "rent_reminder")
    return res


async def _transcript(channel: str, contact: str, line: str, event: str) -> None:
    try:
        from database.conversation_repository import conversation_repository
        await conversation_repository.append_system_event(conversation_id_for(channel, contact), line, event)
    except Exception as e:
        logger.debug("[rent] transcript note skipped: %s", e)


def escalation_summary(charge: Dict[str, Any], d: rules.Decision) -> str:
    amount = format_money(charge.get("balance"), charge.get("currency"))
    sent = []
    if charge.get("pre_due_reminder_at"):
        sent.append("pre-due")
    if charge.get("due_reminder_at"):
        sent.append("due date")
    if charge.get("followup_count"):
        sent.append(f"{charge['followup_count']} follow-up(s)")
    return (f"Rent of {amount} for {charge.get('property_address') or charge.get('lease_id')} was due on "
            f"{nice_date(str(charge['due_date']))} and is {d.days_overdue} days overdue (lease {charge['lease_id']}). "
            f"Reminders sent: {', '.join(sent) or 'none'}. No payment claim.")


async def escalate(charge: Dict[str, Any], d: rules.Decision) -> Optional[int]:
    """human_escalations row for the tenant and lease (Approvals queue) + team alert."""
    from app.escalations import RENT_OVERDUE, make_escalation, raise_escalation

    contact = charge.get("tenant_contact") or ""
    channel = "email" if is_email(contact) else "whatsapp"
    recipient = normalize_contact(contact) if channel == "email" else (normalize_phone(contact) or contact)
    summary = escalation_summary(charge, d)
    escalation_id = await raise_escalation(
        make_escalation(RENT_OVERDUE, summary, department="rent_reminder",
                        details={"lease_id": charge["lease_id"], "property_id": charge.get("property_id"),
                                 "charge_id": charge["charge_id"], "amount": charge.get("balance"),
                                 "currency": charge.get("currency"), "due_date": str(charge["due_date"]),
                                 "days_overdue": d.days_overdue}),
        user_profile={"status": "known", "user_id": charge["tenant_id"], "name": charge.get("tenant_name"),
                      "property_id": charge.get("property_id")},
        channel=channel, contact=recipient, conversation_id=conversation_id_for(channel, recipient),
        tenant_text=summary,
    )
    await ledger.mark_escalated(charge["charge_id"], escalation_id)
    return escalation_id


async def run_rent_scan(today: Optional[date] = None, lease_ids: Optional[List[str]] = None) -> Dict[str, Any]:
    generated = await ledger.ensure_charges(today, lease_ids=lease_ids)
    charges = await ledger.open_charges()
    if lease_ids:
        charges = [c for c in charges if c["lease_id"] in lease_ids]
    summary: Dict[str, Any] = {"status": "COMPLETED", "charges_created": len(generated["created"]),
                               "charges_skipped": generated["skipped"], "open_charges": len(charges),
                               "pre_due": 0, "due": 0, "followups": 0, "escalated": 0, "not_sent": 0,
                               "nothing_to_do": 0, "errors": 0, "details": []}
    for c in charges:
        c_today = today or ledger.local_today(c.get("company_timezone"))
        d = rules.decide(c, c_today)
        row = {"charge_id": c["charge_id"], "lease_id": c["lease_id"], "due_date": str(c["due_date"]),
               "action": d.action, "reason": d.reason}
        try:
            if d.action in (rules.PRE_DUE, rules.DUE, rules.FOLLOWUP, rules.DUE_AND_ESCALATE):
                kind = rules.DUE if d.action == rules.DUE_AND_ESCALATE else d.action
                res = await _remind(c, kind, d.days_from_due)
                row["reminder"] = {k: res.get(k) for k in ("status", "channel", "mode", "template", "error")}
                if res["status"] == "SENT":
                    summary[{"PRE_DUE": "pre_due", "DUE": "due", "FOLLOWUP": "followups"}[kind]] += 1
                else:
                    summary["not_sent"] += 1
            if d.action in (rules.ESCALATE, rules.DUE_AND_ESCALATE):
                row["escalation_id"] = await escalate(c, d)
                summary["escalated"] += 1
            if d.action == rules.NONE:
                summary["nothing_to_do"] += 1
        except Exception as e:
            logger.error("[rent] charge %s failed: %s", c["charge_id"], e, exc_info=True)
            row["error"] = str(e)
            summary["errors"] += 1
        summary["details"].append(row)
    logger.info("[rent] scan: created=%s open=%s pre_due=%s due=%s followups=%s escalated=%s not_sent=%s errors=%s",
                summary["charges_created"], summary["open_charges"], summary["pre_due"], summary["due"],
                summary["followups"], summary["escalated"], summary["not_sent"], summary["errors"])
    return summary
