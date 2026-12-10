"""
Channel-aware tenant replies for the maintenance workflow (M3).

Voice calls are answered live; WhatsApp, email and the API are read later.
There is no live transfer on any channel, so no reply says "stay on the
line": voice gets "we'll call you back", text channels "we'll contact you".
Every reply states only what has actually happened (H4).
"""
from typing import Optional

from app.utils.emergency_numbers import emergency_safety_line

VOICE_CHANNELS = {"vapi", "voice", "phone"}


def is_voice(channel: Optional[str]) -> bool:
    return (channel or "").strip().lower() in VOICE_CHANNELS


def emergency_reply(channel: Optional[str], ticket_id: Optional[str], existing: bool = False,
                    country: Optional[str] = None) -> str:
    """country: the property's country; picks the emergency number (none -> 'local services')."""
    safety = emergency_safety_line(country)
    if ticket_id and existing:
        logged = (f"It matches your open ticket #{ticket_id}, and I'm alerting our property team "
                  "to it as an emergency now.")
    elif ticket_id:
        logged = f"I've logged it as an emergency ticket, #{ticket_id}, and I'm alerting our property team now."
    else:
        logged = "I'm alerting our property team now."
    if is_voice(channel):
        return (f"This sounds like an emergency. {logged} A member of the team will call you back "
                f"right away. {safety}")
    return (f"This sounds like an emergency. {logged} A member of the team will contact you "
            f"as soon as possible. {safety}")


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
        state = "needs manual assignment: our coordinator is arranging a technician"
    elif assignment == "PENDING_APPROVAL":
        state = "is awaiting approval: our coordinator is confirming the technician"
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


FINISHED = {"CLOSED", "RESOLVED", "COMPLETED", "CANCELLED"}


def ticket_status_reply(tickets: list, asked_for: Optional[str] = None, name: Optional[str] = None) -> str:
    """Step 8: reply to "any update on my request?" from get_ticket_status rows."""
    if asked_for and not tickets:
        return (f"I couldn't find ticket #{asked_for} on your account. Please check the number, "
                "or tell me what the problem is and I'll look into it.")
    open_tickets = [t for t in tickets if str(t.get("status") or "").upper() not in FINISHED]
    if asked_for or (tickets and not open_tickets and len(tickets) == 1):
        t = tickets[0]
        return f"Here's the latest: {describe_ticket(t)} ({_short(t)})."
    if not open_tickets:
        return ("You don't have any open maintenance requests right now. If something needs fixing, "
                "just describe the problem and I'll log it.")
    if len(open_tickets) == 1:
        t = open_tickets[0]
        return f"Here's the latest: {describe_ticket(t)} ({_short(t)})."
    lines = [f"You have {len(open_tickets)} open maintenance requests:"]
    lines += [f"- {describe_ticket(t)} ({_short(t)})" for t in open_tickets[:3]]
    return "\n".join(lines)


def _short(t: dict) -> str:
    what = (t.get("category") or "maintenance").lower()
    when = str(t.get("created_at") or "")[:10]
    return f"{what}, reported {when}" if when else what
