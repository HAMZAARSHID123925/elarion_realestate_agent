"""
Outbound recipient allowlist, for live tests with real sends.

OUTBOUND_ALLOWLIST is a comma-separated list of phone numbers (any format) and
email addresses. When it is set, a WhatsApp or email send to anyone not on the
list is BLOCKED before it reaches Meta or Resend. When it is unset or empty,
nothing is blocked (production behaviour).

Example: OUTBOUND_ALLOWLIST=+923710151072,+923245096264
"""
from __future__ import annotations

import logging
import os
from typing import Optional, Set

logger = logging.getLogger(__name__)


def _key(value: Optional[str]) -> str:
    """Comparable form: lowercased email, or the phone's digits only."""
    v = (value or "").strip()
    if "@" in v:
        return v.lower()
    digits = "".join(ch for ch in v if ch.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    return digits


def allowlist() -> Set[str]:
    raw = os.getenv("OUTBOUND_ALLOWLIST", "")
    return {k for k in (_key(x) for x in raw.split(",")) if k}


def send_allowed(recipient: Optional[str]) -> bool:
    """True if a real send to this recipient may go out."""
    allowed = allowlist()
    if not allowed:
        return True
    ok = _key(recipient) in allowed
    if not ok:
        logger.warning("[allowlist] BLOCKED real send to %s (not in OUTBOUND_ALLOWLIST)", recipient)
    return ok


def blocked_result(channel: str, recipient: str) -> dict:
    return {
        "success": False,
        "status": "BLOCKED",
        "channel": channel,
        "recipient": recipient,
        "error": "recipient not in OUTBOUND_ALLOWLIST",
    }
