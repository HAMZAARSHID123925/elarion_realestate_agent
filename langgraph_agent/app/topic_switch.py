"""
Leaving an unfinished workflow when the tenant changes topic (P4-12).

While a workflow is open (a maintenance request being filled in, a renewal
conversation), every new message is classified first, in the context of that
workflow:

  * an emergency always wins;
  * asking for a person, or "any update?" mid-maintenance, switches;
  * a clear new topic (renewal, rent, FAQ, status, a repair mid-renewal)
    switches: the unfinished workflow is left and the new topic is handled;
  * a short answer ("no", "Unit 4B", "yes") or anything the classifier says
    continues the conversation resumes it -- also when the LLM is unavailable.

Unfinished maintenance requests expire after DRAFT_TTL_HOURS. A message that
would continue an expired one gets "continue the earlier request or start a
new one?" first. Renewal conversations do not expire: their state is reloaded
from the database every turn, and a reminder can be answered days later.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.constants import is_emergency_text, wants_human, wants_overall_status, wants_ticket_status

logger = logging.getLogger(__name__)

RESUMABLE = ("maintenance", "rent_renewal", "faq")  # faq: only while a property search is unfinished (N1)
# P11-19: an unfinished workflow goes stale after 2 hours of silence (was 24 h for
# maintenance only; the live test resumed a 16-hour-old leak request).
DRAFT_TTL_HOURS = {"maintenance": 2, "faq": 2}
TOPICS = ("maintenance", "rent_renewal", "rent", "faq", "status", "other")
TOPIC_NAMES = {"maintenance": "a maintenance request", "rent_renewal": "your lease renewal", "faq": "a property search"}

_SHORT_ANSWER = re.compile(
    r"^\s*(?:y|yes|yeah|yep|yup|ok|okay|sure|no|nope|nah|n|haan|han|ji|jee|nahi|nahin|"
    r"maybe|not sure|thanks|thank you|done)\s*[.!]?\s*$", re.IGNORECASE)
_FAQ_SWITCH = ("pet policy", "pet fee", "office hours", "rent payment", "deposit refund", "building rules",
               "billing inquiry", "how do i pay", "policy", "policies", "house rules", "the rules")
_REPAIR_TOPIC = r"\b(maintenance|repair\w*|leak\w*|sink|pipe|plumb\w*|electric\w*|ac|heater|the (issue|problem|request))\b"

CONTINUE_WORDS = {"continue", "carry on", "yes", "yes continue", "continue it", "earlier", "old", "1", "yeah", "yep",
                  "yes it is", "yes still", "still", "still leaking", "yes still leaking", "yes please", "haan", "ji"}
NEW_WORDS = {"new", "start new", "new one", "start a new one", "no", "2", "new request", "no its fixed",
             "its fixed", "fixed", "not anymore", "no not anymore", "nope", "nahi"}


@dataclass
class TopicDecision:
    switch: bool
    topic: Optional[str] = None
    why: str = ""


def _llm():
    from app.orchestrator.nodes import get_llm
    return get_llm()


async def classify_against_workflow(active: str, last_question: Optional[str], text: str) -> TopicDecision:
    """Does `text` continue the open `active` workflow, or start a clearly different topic?"""
    from app.orchestrator.nodes import RENEWAL_KEYWORDS, keyword_rent_intent

    raw = (text or "").strip()
    low = raw.lower()
    if is_emergency_text(low):
        return TopicDecision(True, "emergency", "emergency keywords")
    if wants_human(low):
        return TopicDecision(True, "handoff", "asked for a person")
    if (active == "maintenance" and wants_ticket_status(low)) or wants_overall_status(low):
        return TopicDecision(True, "status", "status question")
    if active != "faq" and any(k in low for k in _FAQ_SWITCH):
        return TopicDecision(True, "faq", "FAQ keywords")
    # P11-17: "I have some questions about policy" announces a new topic; it never
    # answers the open workflow's question (live test 17 Dec: it was read as part of a
    # leak request). Only an announced repair topic keeps an open maintenance request.
    from app.core_workflows.faq.topic_only import topic_only
    announced = topic_only(raw)
    if announced is not None and active != "faq":
        if active == "maintenance" and re.search(_REPAIR_TOPIC, announced):
            return TopicDecision(False, why="announced the same repair topic")
        if active == "rent_reminder" and re.search(r"\b(rent|payment|paid|balance)\b", announced):
            return TopicDecision(False, why="announced the same rent topic")
        return TopicDecision(True, "faq", "announced a new question")
    if active == "maintenance" and any(k in low for k in RENEWAL_KEYWORDS):
        return TopicDecision(True, "rent_renewal", "renewal keywords")
    if active != "rent_reminder" and keyword_rent_intent(low) == "rent_reminder":
        return TopicDecision(True, "rent", "rent keywords")
    if not raw or _SHORT_ANSWER.match(raw) or len(raw.split()) <= 3:
        return TopicDecision(False, why="short answer")

    prompt = f"""A tenant is in the middle of {TOPIC_NAMES.get(active, active)} with a property-management assistant.
The assistant's last message was: "{(last_question or '')[:400]}"
The tenant now wrote: "{raw[:600]}"

Does the tenant's message answer or continue that conversation, or does it start a clearly different topic?
Return ONLY JSON: {{"continues": true|false, "topic": "maintenance"|"rent_renewal"|"rent"|"faq"|"status"|"other"}}
- "rent_renewal": renewing, extending or ending the lease, renewal terms.
- "rent": paying rent, balance, due date, "I paid".
- "faq": building rules, policies, hours, parking, deposits.
- "status": an update on an existing request.
- "maintenance": a repair or something not working.
If in doubt, answer "continues": true."""
    try:
        from app.utils.helper import robust_json_parse
        res = await _llm().ainvoke(prompt)
        data = robust_json_parse(res.content if hasattr(res, "content") else str(res), ["continues", "topic"])
        continues = data.get("continues")
        topic = str(data.get("topic") or "other").lower()
    except Exception as e:  # LLM down: keep the conversation going
        logger.warning("topic check failed, resuming %s: %s", active, e)
        return TopicDecision(False, why="classifier unavailable")
    if continues is False and topic in TOPICS and topic not in ("other", active):
        return TopicDecision(True, topic, "classifier")
    return TopicDecision(False, why="classifier: continues")


def draft_expired(active: str, last_activity: Optional[str], now: Optional[datetime] = None) -> bool:
    hours = DRAFT_TTL_HOURS.get(active)
    if not hours or not last_activity:
        return False
    try:
        at = datetime.fromisoformat(str(last_activity).replace("Z", "+00:00"))
    except ValueError:
        return False
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    return (now or datetime.now(timezone.utc)) - at > timedelta(hours=hours)


def draft_choice(text: str) -> Optional[str]:
    """'continue' | 'new' | None (anything else: treat it as a new message)."""
    low = re.sub(r"[^\w\s]", "", (text or "").lower()).strip()
    if low in CONTINUE_WORDS:
        return "continue"
    if low in NEW_WORDS:
        return "new"
    return None


EXPIRED_DRAFT_PROMPT = (
    "Hi again. Last time ({when}) you mentioned {what}. Is that still an issue? "
    "Reply yes and I'll carry on with that request, or tell me what you need today."
)
CONTINUE_REPLY = "OK, let's carry on with that request. {question}"
NEW_REPLY = "OK, I've closed that request. What can I help you with today?"
SET_ASIDE_NOTE = ("\n\n(Your earlier maintenance request wasn't finished, so I've closed it. "
                  "If you still need it, just tell me about it again.)")  # P11-20: no longer used for a real issue
PARKED_NOTE = "\n\nAlso, should I keep the {what} open? Just reply keep or close."
KEEP_REPLY = "OK, I'll keep the {what} open and carry on with it. {question}"
CLOSE_REPLY = "OK, I've closed the {what}. Anything else I can help with?"
KEEP_WORDS = {"keep", "keep it", "keep it open", "yes keep", "yes keep it", "yes keep it open", "keep open",
              "yes please keep it", "yes it", "carry on", "continue"}
CLOSE_WORDS = {"close", "close it", "cancel", "cancel it", "no close it", "close the request", "drop it",
               "no need", "not needed", "its fixed", "it's fixed", "fixed", "no its fixed"}


def keep_choice(text: str, asked: bool) -> Optional[str]:
    """P11-20: the answer to "should I keep the ... open?": 'keep' | 'close' | None.
    A bare yes/no only counts right after the bot asked."""
    low = re.sub(r"[^\w\s']", "", (text or "").lower()).strip()
    if low in KEEP_WORDS or (asked and low in {"yes", "yeah", "yep", "ok", "okay", "sure", "haan", "ji"}):
        return "keep"
    if low in CLOSE_WORDS or (asked and low in {"no", "nope", "no thanks", "nahi"}):
        return "close"
    return None


def request_summary(result: Optional[dict]) -> Optional[str]:
    """"plumber request for your kitchen sink" from an unfinished maintenance draft,
    or None when no real issue was reported yet (nothing worth keeping)."""
    r = result or {}
    desc = (r.get("issue_description") or "").strip()
    if not desc and not r.get("issue_category"):
        return None
    try:
        from app.core_workflows.maintenance.conversation import TRADES, check_kind
        trade = TRADES.get(check_kind(r.get("issue_category"), desc)) or TRADES.get(r.get("issue_category") or "", "technician")
    except Exception:
        trade = "repair"
    low = desc.lower()
    m = re.search(r"\b(sink|tap|faucet|toilet|shower|pipe|drain|heater|geyser|ac|fan|light|lights|socket|door|lock|"
                  r"window|fridge|stove|oven|ceiling|roof|wall)\b", low)
    room = r.get("issue_location") if r.get("issue_location") not in (None, "", "not given") else None
    if not room:
        m2 = re.search(r"\b(kitchen|bathroom|bedroom|living room|lounge|balcony|garage|toilet)\b", low)
        room = m2.group(1) if m2 else None
    thing = " ".join(x for x in (room, m.group(1) if m else None) if x)
    return f"{trade} request for your {thing}" if thing else f"{trade} request"


def issue_phrase(result: Optional[dict]) -> str:
    """"a leaking kitchen sink" style phrase for "Last time you mentioned ...". """
    r = result or {}
    desc = (r.get("issue_description") or "").strip().rstrip(".")
    if not desc:
        return "a maintenance request"
    return desc if len(desc) <= 80 else desc[:77].rsplit(" ", 1)[0] + "..."
