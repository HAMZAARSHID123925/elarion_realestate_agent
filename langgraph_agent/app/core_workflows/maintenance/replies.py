"""
Channel-aware tenant replies for the maintenance workflow (M3).

Voice calls are answered live; WhatsApp, email and the API are read later.
There is no live transfer on any channel, so no reply says "stay on the
line": voice gets "we'll call you back", text channels "we'll contact you".
Every reply states only what has actually happened (H4).
"""
from typing import Optional

VOICE_CHANNELS = {"vapi", "voice", "phone"}

EMERGENCY_SAFETY = (
    "If anyone is in danger, leave the area now and call emergency services on 1122."
)


def is_voice(channel: Optional[str]) -> bool:
    return (channel or "").strip().lower() in VOICE_CHANNELS


def emergency_reply(channel: Optional[str], ticket_id: Optional[str], existing: bool = False) -> str:
    if ticket_id and existing:
        logged = (f"It matches your open ticket #{ticket_id}, and I'm alerting our property team "
                  "to it as an emergency now.")
    elif ticket_id:
        logged = f"I've logged it as an emergency ticket, #{ticket_id}, and I'm alerting our property team now."
    else:
        logged = "I'm alerting our property team now."
    if is_voice(channel):
        return (f"This sounds like an emergency. {logged} A member of the team will call you back "
                f"right away. {EMERGENCY_SAFETY}")
    return (f"This sounds like an emergency. {logged} A member of the team will contact you "
            f"as soon as possible. {EMERGENCY_SAFETY}")


def describe_ticket(ticket: dict) -> str:
    """'ticket #TKT-1 is open and waiting for a technician', from the ticket row."""
    tid = ticket.get("ticket_id") or "?"
    status = str(ticket.get("status") or "OPEN").upper()
    assignment = str(ticket.get("assignment_status") or "").upper()
    vendor = ticket.get("vendor_name")
    if status in ("RESOLVED", "COMPLETED", "CLOSED"):
        state = "has been completed" if status != "CLOSED" else "is closed"
    elif status == "IN_PROGRESS":
        state = f"is in progress{f' with {vendor}' if vendor else ''}"
    elif assignment == "ASSIGNED" or status == "ASSIGNED":
        state = f"has been assigned to {vendor}" if vendor else "has been assigned to a technician"
    elif assignment == "NEEDS_MANUAL_ASSIGNMENT":
        state = "is open and waiting for our coordinator to assign a technician"
    elif assignment == "PENDING_APPROVAL":
        state = "is open and a technician assignment is waiting for approval"
    else:
        state = "is open and waiting for a technician to be assigned"
    if str(ticket.get("urgency") or "").lower() == "emergency":
        return f"emergency ticket #{tid} {state}"
    return f"ticket #{tid} {state}"


def duplicate_reply(ticket: dict) -> str:
    """H4: no new ticket was created -- say so, and give the existing one."""
    return (f"You already have a request open for this: {describe_ticket(ticket)}. "
            "I haven't created a second ticket. If anything has changed or got worse, "
            "tell me and I'll add it for the team.")
