"""
State Schema for Rent Reminder & Human Escalation Subgraph.
"""
from typing import TypedDict, Optional, List

class RentReminderState(TypedDict, total=False):
    """
    TypedDict representing the state passed through the Rent Reminder
    & Human Escalation workflow nodes.
    """
    tenant_id: str
    tenant_name: str
    tenant_phone: str
    tenant_email: Optional[str]
    joining_date: Optional[str]
    property_address: str
    rent_amount: float
    rent_due_date: str
    days_overdue: int
    reminder_30_sent_at: Optional[str]
    reminder_5_sent_at: Optional[str]
    response_received: bool
    human_escalated: bool
    escalation_reason: Optional[str]
    manual_hold: bool
    payment_status: str
    current_date: str
    action: str  # "SEND_REMINDER" | "SEND_FOLLOWUP" | "ESCALATE" | "SEND_REMINDER_AND_ESCALATE" | "SKIP"
    last_reminder_status: str
    notification_status: str
    escalation_alert_payload: Optional[dict]
    reply_in_chat: bool  # True when triggered by an inbound chat message
    logs: List[str]
