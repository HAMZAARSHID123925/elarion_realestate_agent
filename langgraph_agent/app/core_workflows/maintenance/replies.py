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


def emergency_reply(channel: Optional[str], ticket_id: Optional[str]) -> str:
    logged = (f"I've logged it as an emergency ticket, #{ticket_id}, and I'm alerting our property team now."
              if ticket_id else "I'm alerting our property team now.")
    if is_voice(channel):
        return (f"This sounds like an emergency. {logged} A member of the team will call you back "
                f"right away. {EMERGENCY_SAFETY}")
    return (f"This sounds like an emergency. {logged} A member of the team will contact you "
            f"as soon as possible. {EMERGENCY_SAFETY}")
