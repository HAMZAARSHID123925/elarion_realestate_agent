"""
Shared constants used across layers (entry router, orchestrator, departments, jobs).

Emergency keywords
------------------
One list for every place that checks for life-safety emergencies:
  - app/pipeline.py entry_router (break out of an active workflow)
  - app/orchestrator/nodes.py classify_and_extract_node (Layer 2 urgency)
  - maintenance priority_detection_node (Layer 3 safety net)

Tenants write in English, Roman Urdu and Urdu script, so all three are covered.
Matching is on word boundaries, so short words like "aag" (fire) do not fire on
"aage" (ahead) and "fire" does not fire on "firewall".
"""
import re
from typing import Iterable, Optional

EMERGENCY_KEYWORDS = [
    # --- English ---
    "gas smell", "smell gas", "smell of gas", "gas leak", "gas leakage", "leaking gas",
    "fire", "on fire", "smoke", "smoking socket", "carbon monoxide", "co alarm",
    "active flooding", "flooding", "flooded", "burst pipe", "pipe burst", "water pipe burst",
    "electric shock", "electrocuted", "sparking", "sparks", "short circuit", "no heat",
    # --- Roman Urdu ---
    "gas ki boo", "gas ki bu", "gas ki bo", "gas ki smell", "gas ki khushbu", "gas leak ho",
    "aag", "aag lag", "aag lagi", "aag lag gayi",
    "dhuan", "dhuwan", "dhuaan",
    "pani bhar gaya", "pani bhar gya", "pani bharh gaya", "paani bhar gaya", "pani bhar",
    "flooding ho gayi",
    "current lag raha", "current lag rha", "current lagta", "current lag gaya", "karant",
    "bijli ka shock", "bijli ka jhatka", "bijli ki chingari", "chingari",
    "pipe phat gaya", "pipe phat gya", "pipe phat", "pipe phata",
    # --- Urdu script ---
    "گیس کی بو", "گیس لیک", "آگ", "دھواں", "پانی بھر گیا", "کرنٹ", "بجلی کا جھٹکا", "پائپ پھٹ گیا",
]


def _compile(keywords: Iterable[str]) -> "re.Pattern[str]":
    # Longest first so the most specific phrase is reported.
    alts = sorted({k.lower() for k in keywords}, key=len, reverse=True)
    return re.compile(r"(?<!\w)(?:" + "|".join(re.escape(a) for a in alts) + r")(?!\w)")


_EMERGENCY_RE = _compile(EMERGENCY_KEYWORDS)


def find_emergency_keyword(text: Optional[str]) -> Optional[str]:
    """Returns the first emergency keyword found in text (case-insensitive,
    word-boundary match), or None."""
    if not text:
        return None
    m = _EMERGENCY_RE.search(text.lower())
    return m.group(0) if m else None


def is_emergency_text(text: Optional[str]) -> bool:
    return find_emergency_keyword(text) is not None
