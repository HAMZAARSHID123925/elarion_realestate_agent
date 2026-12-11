"""
Alert & Notification Dispatcher — Phase 5 Scheduling & Alerting.

Handles multi-domain alerting for:
  1. Chronic Rent Arrears Manager Escalations (Day 35+ non-responsive)
  2. Unassigned Emergency Maintenance Tickets (SLA breaches)
  3. Background Job Dead-Letter & Failure Alerts
  4. Every human escalation raised from a conversation or workflow (C3)

Alerts for people (1, 2, 4) are posted to TEAM_ALERT_WEBHOOK_URL
(Slack-compatible {"text": ...}); without it they are only logged.
"""
import logging
import os
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

logger = logging.getLogger(__name__)

# Every entry point (core API, WhatsApp/VAPI servers, scheduler) imports this
# module before posting an alert: keep the webhook URL out of the HTTP client's logs.
from app.logging_config import quiet_http_client_logs  # noqa: E402

quiet_http_client_logs()


class AlertService:
    """Dispatches and tracks high-priority operational alerts across all platform domains."""

    def __init__(self):
        self._alert_history: List[Dict[str, Any]] = []

    def _record_alert(self, alert_type: str, severity: str, message: str, metadata: Dict[str, Any]) -> Dict[str, Any]:
        alert_record = {
            "alert_id": f"ALT-{len(self._alert_history) + 1:04d}",
            "alert_type": alert_type,
            "severity": severity,
            "message": message,
            "metadata": metadata,
            "dispatched_at": datetime.now(timezone.utc).isoformat(),
            "status": "DISPATCHED"
        }
        self._alert_history.append(alert_record)
        # In production, dispatch via Email / SMS / Webhook / Slack
        logger.warning(
            f"[ALERT DISPATCHED] [{severity}] {alert_type}: {message} | Metadata: {metadata}"
        )
        return alert_record

    def send_rent_escalation_alert(
        self,
        tenant_id: str,
        tenant_name: str,
        property_address: str,
        rent_amount: float,
        days_overdue: int,
        reason: str,
        payload: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Dispatches escalation dossier when a tenant reaches chronic overdue status (Day 35+).
        The alert is recorded/logged and posted to TEAM_ALERT_WEBHOOK_URL when configured.
        `payload` (optional) is the full escalation dossier from the workflow node.
        """
        dossier = {
            "tenant_id": tenant_id,
            "tenant_name": tenant_name,
            "property_address": property_address,
            "rent_amount": rent_amount,
            "days_overdue": days_overdue,
            "escalation_reason": reason
        }
        if payload:
            dossier = {**payload, **{k: v for k, v in dossier.items() if v is not None}}
        msg = f"Tenant {tenant_name} ({tenant_id}) is {days_overdue} days overdue (PKR {rent_amount:,.2f}). Human manager intervention required."
        record = self._record_alert(
            alert_type="RENT_ARREARS_ESCALATION",
            severity="HIGH",
            message=msg,
            metadata=dossier
        )
        record["status"] = self._post_team_webhook(msg, dossier)
        return record

    @staticmethod
    def _post_team_webhook(message: str, metadata: Dict[str, Any]) -> str:
        """Posts an alert to the manager/team webhook (Slack-compatible {"text": ...}).

        Returns DISPATCHED | LOGGED_ONLY (no webhook configured) | FAILED.
        """
        url = os.getenv("TEAM_ALERT_WEBHOOK_URL")
        if not url:
            logger.critical(f"[TEAM ALERT -- no TEAM_ALERT_WEBHOOK_URL configured] {message}")
            return "LOGGED_ONLY"
        try:
            import httpx
            resp = httpx.post(url, json={"text": message, "metadata": metadata}, timeout=5.0)
            resp.raise_for_status()
            return "DISPATCHED"
        except Exception as e:
            logger.error(f"Failed to post team alert to TEAM_ALERT_WEBHOOK_URL: {e}")
            return "FAILED"

    def send_escalation_alert(
        self,
        escalation_id: Optional[int],
        reason: str,
        priority: str,
        description: str,
        tenant_id: Optional[str] = None,
        tenant_name: Optional[str] = None,
        property_id: Optional[str] = None,
        lease_id: Optional[str] = None,
        channel: Optional[str] = None,
        contact: Optional[str] = None,
        department: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Alerts the property team about a new escalation (C3). Returns the
        alert record; record["status"] is DISPATCHED | LOGGED_ONLY | FAILED."""
        critical = str(priority).upper() in ("CRITICAL", "URGENT")
        who = f"{tenant_name} ({tenant_id})" if tenant_id else f"unknown sender {contact or ''}".strip()
        ref = f"#{escalation_id}" if escalation_id is not None else "(not saved)"
        lines = [
            f"{'EMERGENCY' if critical else 'Escalation'} {ref}: {reason.replace('_', ' ').title()}",
            f"From: {who}" + (f" via {channel}" if channel else ""),
        ]
        if property_id:
            lines.append(f"Property: {property_id}" + (f", lease {lease_id}" if lease_id else ""))
        lines.append(description)
        lines.append("Open the Approvals page to act on it.")
        msg = "\n".join(lines)
        meta = {
            "escalation_id": escalation_id, "reason": reason, "priority": priority,
            "tenant_id": tenant_id, "property_id": property_id, "lease_id": lease_id,
            "channel": channel, "contact": contact, "department": department,
        }
        record = self._record_alert(
            alert_type="HUMAN_ESCALATION",
            severity="CRITICAL" if critical else "HIGH",
            message=msg,
            metadata=meta,
        )
        record["status"] = self._post_team_webhook(msg, meta)
        return record

    def send_renewal_intent_alert(
        self,
        notification_id: Optional[int],
        intent: str,
        tenant_name: str,
        tenant_id: str,
        property_address: str,
        lease_id: str,
        lease_end_date: str,
        current_rent: float = 0.0,
        tenant_text: str = "",
        channel: Optional[str] = None,
        proposed_rent: Optional[float] = None,
        requested_term: Optional[int] = None,
        update: bool = False,
    ) -> Dict[str, Any]:
        """Tells the team a tenant answered about renewing (P4-4): YES or
        NEGOTIATION. record["status"] is DISPATCHED | LOGGED_ONLY | FAILED."""
        what = "wants to discuss the renewal terms" if intent == "NEGOTIATION" else "wants to renew"
        ref = f"#{notification_id}" if notification_id is not None else "(not saved)"
        head = "Update on renewal request" if update else "Renewal request"
        lines = [
            f"{head} {ref}: {tenant_name} ({tenant_id}) {what}",
            f"Lease {lease_id}, {property_address}, ends {lease_end_date}"
            + (f", rent PKR {current_rent:,.0f}/month" if current_rent else ""),
        ]
        asks = []
        if proposed_rent:
            asks.append(f"proposed rent PKR {proposed_rent:,.0f}")
        if requested_term:
            asks.append(f"{requested_term}-month term")
        if asks:
            lines.append("Asked for: " + ", ".join(asks))
        if tenant_text:
            lines.append(f'Tenant said{f" on {channel}" if channel else ""}: "{tenant_text[:300]}"')
        lines.append("Open the Approvals page to approve, ask for more information or decline.")
        msg = "\n".join(lines)
        meta = {"notification_id": notification_id, "intent": intent, "tenant_id": tenant_id,
                "lease_id": lease_id, "channel": channel, "update": update}
        record = self._record_alert(alert_type="RENEWAL_INTENT", severity="HIGH", message=msg, metadata=meta)
        record["status"] = self._post_team_webhook(msg, meta)
        return record

    def send_payment_claim_alert(
        self,
        payment_id: Optional[int],
        tenant_name: Optional[str],
        tenant_id: str,
        lease_id: str,
        property_address: Optional[str],
        amount_text: str,
        reference: Optional[str] = None,
        method: Optional[str] = None,
        due_text: str = "",
        tenant_text: str = "",
        channel: Optional[str] = None,
        update: bool = False,
    ) -> Dict[str, Any]:
        """Tells the team a tenant says they paid (P5-5): staff confirm or reject it
        on the Rent page. record["status"] is DISPATCHED | LOGGED_ONLY | FAILED."""
        head = "Update on payment claim" if update else "Payment claim"
        lines = [
            f"{head} #{payment_id}: {tenant_name or tenant_id} ({tenant_id}) says they paid {amount_text}"
            + (f" by {method}" if method else "") + (f", reference {reference}" if reference else ""),
            f"Lease {lease_id}, {property_address or ''}: {due_text}".rstrip(", :"),
        ]
        if tenant_text:
            lines.append(f'Tenant said{f" on {channel}" if channel else ""}: "{tenant_text[:300]}"')
        lines.append("Not confirmed yet: open the Rent page to confirm or reject it.")
        msg = "\n".join(lines)
        meta = {"payment_id": payment_id, "tenant_id": tenant_id, "lease_id": lease_id, "channel": channel,
                "update": update}
        record = self._record_alert(alert_type="RENT_PAYMENT_CLAIM", severity="MEDIUM", message=msg, metadata=meta)
        record["status"] = self._post_team_webhook(msg, meta)
        return record

    def send_maintenance_emergency_alert(
        self,
        ticket_id: str,
        category: str,
        description: str,
        urgency: str,
        unassigned_hours: float
    ) -> Dict[str, Any]:
        """
        Dispatches immediate alert when an emergency maintenance ticket breaches SLA.
        """
        meta = {
            "ticket_id": ticket_id,
            "category": category,
            "description": description,
            "urgency": urgency,
            "unassigned_hours": unassigned_hours
        }
        urgent = str(urgency).lower() in ("emergency", "high")
        label = f"{str(urgency).upper()} ticket" if urgent else "Ticket"
        sla = "1-hour" if urgent else "24-hour"
        msg = (f"SLA breach: {label} {ticket_id} ({category}) has had no technician assigned for "
               f"{unassigned_hours:.1f} hours ({sla} target). Description: {description}\n"
               "Assign a vendor from the Maintenance board.")
        record = self._record_alert(
            alert_type="MAINTENANCE_EMERGENCY_SLA_BREACH" if urgent else "MAINTENANCE_STANDARD_SLA_BREACH",
            severity="CRITICAL" if urgent else "HIGH",
            message=msg,
            metadata=meta
        )
        record["status"] = self._post_team_webhook(msg, meta)
        return record

    def send_dead_letter_alert(
        self,
        job_name: str,
        error_message: str,
        attempts: int,
        context: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Dispatches system alert when a background job fails all retry attempts.
        """
        meta = {
            "job_name": job_name,
            "error": error_message,
            "attempts": attempts,
            "context": context or {}
        }
        msg = f"Background job '{job_name}' permanently failed after {attempts} retries. Error: {error_message}"
        return self._record_alert(
            alert_type="JOB_DEAD_LETTER_FAILURE",
            severity="ERROR",
            message=msg,
            metadata=meta
        )

    def get_recent_alerts(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Returns recent alert history."""
        return list(reversed(self._alert_history[-limit:]))

    def clear_history(self) -> None:
        """Clears history (for testing)."""
        self._alert_history.clear()


# Shared singleton alert service
alert_service = AlertService()
