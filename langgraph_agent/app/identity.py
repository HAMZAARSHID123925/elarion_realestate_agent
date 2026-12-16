"""P11-1: one identity gate for every channel (WhatsApp, VAPI, email).

Rules
- A registered phone / email on the channel identifies the tenant silently
  (identification_node); nothing is asked.
- Anyone else is a guest. Guests get listings and general questions (FAQ).
- A workflow that shows or changes personal data (maintenance, rent, renewal,
  ticket / account status) needs a claim -- full name AND unit -- that matches
  exactly one tenant. The name never identifies anyone on its own, nor does the unit.
- MAX_ATTEMPTS failed claims lock the conversation and alert the team
  (IDENTITY_FAILED escalation). The tenant is never told which part was wrong.
- Emergencies never wait: the department router sends them straight to the
  maintenance emergency path; identity is asked afterwards.
- Once identified, the conversation (thread; one per call on voice) remembers it.
  A claim made from an unregistered contact is remembered for CLAIM_VALID_HOURS.
"""
import json
import logging
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
CLAIM_VALID_HOURS = 24
PERSONAL_DEPARTMENTS = {"maintenance", "rent_reminder", "rent_renewal", "ticket_status"}

# What the tenant wanted, in words, for the identity question.
_PURPOSE = {
    "maintenance": "so I can pull up your home and log this for you",
    "rent_reminder": "so I can pull up your rent account",
    "rent_renewal": "so I can pull up your lease",
    "ticket_status": "so I can pull up your requests",
}

_HONORIFICS = {"mr", "mrs", "ms", "miss", "dr", "sir", "madam", "mx"}
# Words that are never part of a name in a reply like "I'm Sarah Mitchell and I live in 12B".
_NOT_NAME = _HONORIFICS | {
    "my", "name", "names", "is", "its", "it", "i", "im", "am", "this", "here", "and", "live", "living", "in",
    "at", "of", "the", "from", "unit", "apt", "apartment", "flat", "house", "number", "no", "yes", "yeah", "ok",
    "okay", "sure", "hi", "hello", "hey", "thanks", "sorry", "its", "it's", "thank", "you", "please", "a", "an", "me", "call", "called",
    "tenant", "room", "suite", "home", "building", "floor", "lease", "on", "for", "with", "um", "uh", "er",
}

_UNIT_WORD = r"(?:unit|apt\.?|apartment|flat|house|suite|room|#|no\.?|number)"
_UNIT_RE = re.compile(rf"(?:\b{_UNIT_WORD}|#)\s*[:#.-]?\s*([A-Za-z]?\d+[A-Za-z]?(?:[-/]\d+[A-Za-z]?)?)\b", re.I)
_BARE_UNIT_RE = re.compile(r"(?<![\w-])([A-Za-z]?\d{1,5}[A-Za-z]?(?:[-/]\d+[A-Za-z]?)?)(?![\w-])")


def _fold(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", text or "") if not unicodedata.combining(c))


def name_tokens(name: Optional[str]) -> List[str]:
    """'Dr. Sarah  Mitchell (test)' -> ['sarah', 'mitchell']."""
    text = re.sub(r"\(.*?\)", " ", _fold(name or "").lower())
    return [t for t in re.findall(r"[a-z]+(?:['-][a-z]+)*", text) if t not in _HONORIFICS]


def names_match(claimed: Optional[str], actual: Optional[str]) -> bool:
    """First AND last name must both match (case, accents and middle names ignored)."""
    c, a = name_tokens(claimed), name_tokens(actual)
    if not c or not a:
        return False
    if len(a) == 1:
        return c == a
    return len(c) >= 2 and c[0] == a[0] and c[-1] == a[-1]


# A reply with one of these is a sentence about something else, not "name, unit".
_SENTENCE_RE = re.compile(
    r"\b(?:there|what|how|why|when|where|who|need|needs|want|wants|help|leak\w*|broken|break\w*|work\w*|"
    r"pay\w*|paid|rent|owe|lease|renew\w*|water|fire|gas|smell\w*|smoke|flood\w*|spark\w*|can|could|would|"
    r"will|should|have|has|had|been|was|were|do|does|did|not|don't|dont|isn't|can't|cant|still|again|"
    r"never|mind|days?|weeks?|hours?|minutes?|today|yesterday|tomorrow|since|ago)\b", re.I)

_INTRO_RE = re.compile(r"\b(?:my name is|my name's|i am|i'm|im|this is|name\s*[:=])\s+"
                       r"([A-Za-z]+(?:['-][A-Za-z]+)*(?:\s+[A-Za-z]+(?:['-][A-Za-z]+)*){0,3})", re.I)


def parse_claim(text: str, strict: bool = False) -> Tuple[Optional[str], Optional[str]]:
    """(full name or None, unit or None) from a reply like 'Sarah Mitchell, Apt 12B'.

    A unit always contains a digit. A name is 1-4 words that are not common words;
    anything longer reads as a sentence, not a name, and gives no name.
    strict (a first message, not an answer to the identity question): a unit only
    after a unit word ("Apt 12B", "unit 204", "#5"), a name only after "my name is",
    "I'm", "this is" -- so "it's been leaking for 3 days" gives neither.
    """
    raw = _fold(text or "")
    all_words = re.findall(r"[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*", raw)
    sentence = bool(_SENTENCE_RE.search(raw)) or "?" in raw
    unit, span = None, None
    m = _UNIT_RE.search(raw)
    if not m and not strict and len(all_words) <= 6 and not sentence:
        m = _BARE_UNIT_RE.search(raw)   # "Sarah Mitchell 12B", but not "leaking for 3 days"
    if m:
        unit, span = m.group(1), m.span()
    if strict:
        intro = _INTRO_RE.search(raw)
        words = [w for w in (intro.group(1).split() if intro else []) if w.lower() not in _NOT_NAME]
        stop = next((i for i, w in enumerate(words) if w[0].islower()), len(words))  # "I'm Sarah and my sink..." -> Sarah
        words = words[:stop]
        return (" ".join(words) if words else None), unit
    rest = raw if span is None else raw[:span[0]] + " " + raw[span[1]:]
    words = [w for w in re.findall(r"[A-Za-z]+(?:['-][A-Za-z]+)*", rest) if w.lower() not in _NOT_NAME]
    name = " ".join(words) if 1 <= len(words) <= 4 and not sentence else None
    return name, unit


def looks_like_claim(text: str) -> bool:
    name, unit = parse_claim(text)
    return bool(name or unit)


def is_full_name(name: Optional[str]) -> bool:
    return len(name_tokens(name)) >= 2


async def tenants_on_unit(unit: str) -> List[Dict[str, Any]]:
    """Every tenant on the unit (exact unit match, see mcp_server.tenants_on_unit)."""
    from app.core_workflows.maintenance.mcp_client import mcp_client

    raw = await mcp_client.call_tool("tenants_on_unit", {"unit": unit})
    data = json.loads(raw) if isinstance(raw, str) and raw.strip() else (raw or {})
    return list(data.get("tenants") or []) if isinstance(data, dict) else []


async def verify_claim(name: Optional[str], unit: Optional[str]) -> Optional[Dict[str, Any]]:
    """The one tenant whose unit AND name match, or None. Lookup errors -> None (fail closed)."""
    if not (name and unit and any(ch.isdigit() for ch in unit)):
        return None
    try:
        candidates = await tenants_on_unit(unit)
    except Exception as e:
        logger.error("identity: unit lookup failed: %s", e)
        return None
    matches = [t for t in candidates if t.get("tenant_id") and names_match(name, t.get("name"))]
    if len(matches) != 1:
        logger.info("identity: claim not verified (%d candidates on the unit, %d name matches)",
                    len(candidates), len(matches))
        return None
    return matches[0]


def verified_profile(tenant: Dict[str, Any], how: str, contact: Optional[str] = None) -> Dict[str, Any]:
    return {
        "status": "known",
        "role": "tenant",
        "user_id": tenant.get("tenant_id"),
        "property_id": tenant.get("property_id"),
        "name": tenant.get("name"),
        "unit_id": tenant.get("unit_id"),
        "unit_number": tenant.get("unit_number"),
        "verified_by": how,                       # "contact" (registered phone/email) or "claim"
        "verified_at": datetime.now(timezone.utc).isoformat(),
        **({"contact": contact} if contact else {}),
    }


def claim_expired(profile: Dict[str, Any], now: Optional[datetime] = None) -> bool:
    """A claim-verified identity lasts CLAIM_VALID_HOURS; a registered contact never expires."""
    if profile.get("verified_by") != "claim":
        return False
    try:
        at = datetime.fromisoformat(profile["verified_at"])
    except (KeyError, TypeError, ValueError):
        return True
    return (now or datetime.now(timezone.utc)) - at > timedelta(hours=CLAIM_VALID_HOURS)


def first_name(profile: Optional[Dict[str, Any]]) -> Optional[str]:
    toks = re.findall(r"[A-Za-z]+(?:['-][A-Za-z]+)*", re.sub(r"\(.*?\)", " ", (profile or {}).get("name") or ""))
    toks = [t for t in toks if t.lower() not in _HONORIFICS]
    return toks[0].capitalize() if toks else None


# --- What the tenant is told ------------------------------------------------

def identity_question(department: Optional[str], name: Optional[str] = None, unit: Optional[str] = None) -> str:
    """Ask for what's still missing, with the reason."""
    why = _PURPOSE.get(department or "", "so I can pull up your account")
    if name and not is_full_name(name) and unit:
        return f"Thanks. And your last name too, please? I need your full name {why}."
    if name and not unit:
        return f"Thanks. Which unit do you live in? I need it {why}."
    if unit and not name:
        return f"Thanks. And your full name, please? I need it {why}."
    return f"Could you tell me your full name and unit number, {why}?"


def lead_in(department: Optional[str], text: str, seed: str) -> str:
    """P11-2: the first line answers what they said, before asking who they are."""
    from app.core_workflows.maintenance.conversation import acknowledge, pick
    if department == "maintenance":
        return acknowledge(text, seed)
    if department == "rent_reminder":
        return pick(["Happy to check that for you.", "Sure, I can check that for you."], seed)
    if department == "rent_renewal":
        return pick(["Happy to help with your lease.", "Of course, I can help with your renewal."], seed)
    if department == "ticket_status":
        return pick(["Sure, let me look that up.", "Of course, I'll check on that."], seed)
    return ""


MISMATCH_REPLY = (
    "Sorry, I couldn't match that name and unit to a tenant. Could you check them, with your full name "
    "and the unit exactly as it is on your lease?"
)
LOCKED_REPLY = (
    "I'm sorry, I couldn't confirm your details, so I can't open account information here. I've asked "
    "a member of our property team to contact you to sort this out. If anything is urgent or unsafe, tell me "
    "and I'll alert the team straight away."
)
EMERGENCY_IDENTITY_ASK = "When you're safe, could you tell me your full name and unit number so I can add them to the report?"
EMERGENCY_LINKED = "Thanks, {first}. I've added your name and unit to the emergency report, so the team knows it's you."
EMERGENCY_NOT_LINKED = ("Thanks. I couldn't match those details to a tenant, but the team already has your emergency "
                        "report and this conversation. They'll contact you here.")
