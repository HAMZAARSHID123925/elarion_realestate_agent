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

# ---------------------------------------------------------------- urgency ---
# Canonical urgency labels, used by every layer (orchestrator, maintenance
# subgraph, MCP ticket/vendor tools, SLA monitor, API). Anything coming in
# from an LLM, a user, the DB or an API caller goes through normalize_urgency().
URGENCY_LOW = "low"
URGENCY_MEDIUM = "medium"
URGENCY_HIGH = "high"
URGENCY_EMERGENCY = "emergency"
URGENCY_LEVELS = (URGENCY_LOW, URGENCY_MEDIUM, URGENCY_HIGH, URGENCY_EMERGENCY)
URGENCY_RANK = {level: i for i, level in enumerate(URGENCY_LEVELS)}

_URGENCY_ALIASES = {
    "emergency": URGENCY_EMERGENCY, "critical": URGENCY_EMERGENCY, "life_safety": URGENCY_EMERGENCY,
    "life-safety": URGENCY_EMERGENCY, "p0": URGENCY_EMERGENCY,
    "high": URGENCY_HIGH, "urgent": URGENCY_HIGH, "p1": URGENCY_HIGH,
    "medium": URGENCY_MEDIUM, "normal": URGENCY_MEDIUM, "moderate": URGENCY_MEDIUM, "standard": URGENCY_MEDIUM,
    "p2": URGENCY_MEDIUM,
    "low": URGENCY_LOW, "minor": URGENCY_LOW, "routine": URGENCY_LOW, "cosmetic": URGENCY_LOW, "p3": URGENCY_LOW,
}


def normalize_urgency(value, default: Optional[str] = URGENCY_MEDIUM) -> Optional[str]:
    """Maps any urgency spelling ("EMERGENCY", "High", "urgent", " Low ") to one
    of URGENCY_LEVELS. Unknown/empty values return `default` (may be None)."""
    if value is None:
        return default
    key = str(value).strip().lower()
    return _URGENCY_ALIASES.get(key, default)


def is_urgent(value) -> bool:
    """True for high or emergency."""
    return URGENCY_RANK.get(normalize_urgency(value, default=URGENCY_LOW), 0) >= URGENCY_RANK[URGENCY_HIGH]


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


# P11-28 (A/B run, 17 Dec): "Can I smoke on my balcony?" opened an EMERGENCY ticket.
# A keyword is skipped only where the message is clearly about the RULE, not an event:
# smoking as something the tenant does, or fire-safety equipment and routes.
_BENIGN_CONTEXT = {
    "smoke": re.compile(
        r"\b(?:can|could|may|am|are|is|do|does)\s+(?:i|we|you|my\s+\w+|guests?|tenants?|people|one)\s+"
        r"(?:be\s+allowed\s+to\s+|allowed\s+to\s+)?smoke\b"
        r"|\b(?:allowed|permitted|ok|okay|fine)\s+to\s+smoke\b|\bwhere\s+(?:can|do|may)\s+(?:i|we)\s+smoke\b"
        r"|\b(?:i|we|he|she|they)\s+(?:don'?t\s+|do\s+not\s+)?smoke\b(?!\s+(?:is|coming|from|in\s+the|everywhere|alarm))"
        r"|\bsmoke[- ]free\b|\bsmok(?:e|ing)\s+(?:policy|rules?|allowed|permitted|area|ban)\b"),
    "fire": re.compile(
        r"\bfire\s+(?:exits?|extinguishers?|escapes?|drills?|doors?|safety\s+(?:policy|rules?|check|inspection)|"
        r"alarm\s+test(?:ing)?|blankets?|regulations?)\b"),
}


def find_emergency_keyword(text: Optional[str]) -> Optional[str]:
    """Returns the first emergency keyword found in text (case-insensitive,
    word-boundary match), or None. A keyword used only in a rule question
    ("can I smoke on my balcony?", "where is the fire exit?") does not count."""
    if not text:
        return None
    low = text.lower()
    for m in _EMERGENCY_RE.finditer(low):
        benign = _BENIGN_CONTEXT.get(m.group(0))
        if benign is not None and any(b.start() <= m.start() < b.end() for b in benign.finditer(low)):
            continue  # this occurrence is inside a rule phrase; a later real report still counts
        return m.group(0)
    return None


def is_emergency_text(text: Optional[str]) -> bool:
    return find_emergency_keyword(text) is not None


# Emergency keyword -> ticket category, decided here and never by the LLM
# (it labelled the same gas leak "general" on one run and "security" on the
# next). Checked in this order, so "sparks and smoke" is a fire-safety issue.
EMERGENCY_CATEGORY_RULES = [
    ("plumbing", [   # gas lines are handled by the gas/plumbing contractor
        "gas", "gas smell", "smell gas", "smell of gas", "gas leak", "gas leakage", "leaking gas",
        "gas ki boo", "gas ki bu", "gas ki bo", "gas ki smell", "gas ki khushbu", "gas leak ho",
        "گیس", "گیس کی بو", "گیس لیک",
    ]),
    ("safety", [
        "fire", "on fire", "smoke", "smoky", "carbon monoxide", "co alarm", "co detector",
        "aag", "aag lag", "aag lagi", "aag lag gayi", "dhuan", "dhuwan", "dhuaan", "آگ", "دھواں",
    ]),
    ("electrical", [
        "electric shock", "electrocuted", "spark", "sparks", "sparking", "short circuit",
        "smoking socket", "current lag raha", "current lag rha", "current lagta", "current lag gaya",
        "karant", "bijli ka shock", "bijli ka jhatka", "bijli ki chingari", "chingari",
        "کرنٹ", "بجلی کا جھٹکا",
    ]),
    ("plumbing", [
        "flood", "flooding", "flooded", "active flooding", "burst pipe", "pipe burst",
        "water pipe burst", "pani bhar gaya", "pani bhar gya", "pani bharh gaya", "paani bhar gaya",
        "pani bhar", "flooding ho gayi", "pipe phat gaya", "pipe phat gya", "pipe phat", "pipe phata",
        "پانی بھر گیا", "پائپ پھٹ گیا",
    ]),
    ("hvac", ["no heat"]),
]
_EMERGENCY_CATEGORY_RES = [(cat, _compile(words)) for cat, words in EMERGENCY_CATEGORY_RULES]


def emergency_category(text: Optional[str]) -> Optional[str]:
    """Fixed category for an emergency description, or None if no rule matches."""
    if not text:
        return None
    low = text.lower()
    for category, pattern in _EMERGENCY_CATEGORY_RES:
        if pattern.search(low):
            return category
    return None


# The tenant explicitly asks for a person: an explicit hand-off (escalation).
HUMAN_HANDOFF_PHRASES = [
    "speak to a human", "talk to a human", "speak with a human", "talk with a human",
    "speak to a person", "talk to a person", "speak with a person", "talk with a person",
    "speak to someone", "talk to someone", "speak with someone", "talk with someone",
    "real person", "human agent", "live agent", "a human please",
    "speak to the manager", "talk to the manager", "speak to a manager", "talk to a manager",
    "speak to my manager", "speak with the manager", "talk with the manager",
    "property manager call me", "have someone call me", "can someone call me",
    "insaan se baat", "kisi insaan se", "manager se baat", "banday se baat", "bande se baat",
]
_HANDOFF_RE = _compile(HUMAN_HANDOFF_PHRASES)


def wants_human(text: Optional[str]) -> bool:
    """True when the tenant explicitly asks to talk to a person."""
    return bool(text) and _HANDOFF_RE.search(text.lower()) is not None


# ── Maintenance status inquiries ("any update on my request?") ───────────────
# An identified tenant asking about an existing ticket goes to the ticket-status
# lookup instead of starting a new maintenance intake.
_TICKET_STATUS_RE = re.compile(
    r"\b(?:"
    r"(?:status|update|progress|news)\s+(?:of|on|for|about)\s+(?:my|the|our)\s+"
    r"(?:\w+\s+)?(?:request|ticket|complaint|repair|maintenance|job|issue)"
    r"|what'?s\s+happening\s+with\s+(?:my|the|our)\s+(?:\w+\s+)?(?:request|ticket|repair|complaint|issue)"
    r"|when\s+(?:is|will)\s+(?:the|a|my|your|someone|anyone)?\s*(?:plumber|technician|electrician|vendor|repairman|someone|anyone)\s+(?:come|coming|arrive|be\s+here)"
    r"|(?:has|is)\s+(?:anyone|someone|a\s+technician|the\s+technician)\s+(?:been\s+)?(?:assigned|coming)"
    r"|tkt-[0-9a-z]{4,}"
    r"|(?:koi|kya)\s+update"
    r")",
)
_ANY_UPDATE_RE = re.compile(r"\b(?:any|got\s+an?)\s+(?:update|updates|news|progress)\b")
_OTHER_TOPICS_RE = re.compile(r"\b(?:rent|lease|renewal|renew|deposit|payment|invoice|apartment|flat|house)\b")
TICKET_ID_RE = re.compile(r"\b(TKT-[0-9a-z]{4,})\b", re.IGNORECASE)


def wants_ticket_status(text: Optional[str]) -> bool:
    """True when the message asks about an existing maintenance request."""
    t = (text or "").lower()
    if not t.strip():
        return False
    if _TICKET_STATUS_RE.search(t):
        return True
    # a bare "any update?" counts unless it's clearly about rent, a lease, etc.
    return bool(_ANY_UPDATE_RE.search(t)) and not _OTHER_TOPICS_RE.search(t)


# P6-11: questions about a rule, fee or notice period are FAQ questions even when
# they mention rent or renewal ("what's the late fee if my rent is late?").
_POLICY_CUE_RE = re.compile(
    r"\b(?:late fees?|late charges?|fees?\b|penalt(?:y|ies)|polic(?:y|ies)|rules?\b|notice period|"
    r"days'?\s*notice|how much notice|weeks'?\s*notice|months'?\s*notice|grace period|what happens if|"
    r"is there (?:a|any) (?:charge|fee)|allowed to|am i allowed)")
_QUESTION_RE = re.compile(r"\?|^\s*(?:what|where|when|how|who|which|why|is there|are there|do you|does|can|could|"
                          r"may|should|am i|is it|are)\b")
# ...unless it is about the tenant's own money or decision.
_OWN_TRANSACTION_RE = re.compile(
    r"\b(?:i(?:'ve| have)?\s+(?:already\s+)?paid|how much (?:rent )?do i owe|my (?:rent )?balance|outstanding|"
    r"i will pay|i'll pay|when is my rent due|is my rent due)\b")
_ABOUT_ASSISTANT_RE = re.compile(r"\b(?:are you|who are you|your name|you a (?:bot|human|person)|thank)")


def is_policy_question(text: Optional[str]) -> bool:
    t = (text or "").lower()
    return bool(_POLICY_CUE_RE.search(t) and _QUESTION_RE.search(t) and not _OWN_TRANSACTION_RE.search(t))


def is_info_question(text: Optional[str]) -> bool:
    """A question for the information desk (not a greeting or small talk about the assistant)."""
    t = (text or "").lower().strip()
    return len(t.split()) >= 3 and bool(_QUESTION_RE.search(t)) and not _ABOUT_ASSISTANT_RE.search(t)


def wants_overall_status(text: Optional[str]) -> bool:
    """P6-7: a general status question (tickets, rent and renewal in one reply)."""
    from app.account_status import wants_overall_status as _w
    return _w(text)


def ticket_id_in(text: Optional[str]) -> Optional[str]:
    m = TICKET_ID_RE.search(text or "")
    return ("TKT-" + m.group(1)[4:].lower()) if m else None
