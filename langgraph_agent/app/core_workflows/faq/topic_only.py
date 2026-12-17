"""
Messages that announce a question without asking it (P11-12).

"I have some questions about policy", "can I ask something?", "I need help with
maintenance" contain nothing to search for. Searching the documents for them
finds nothing and used to hand the tenant to staff. A person would just say
"Sure, what would you like to know?", so that is the reply: no search, no
escalation.

Deterministic (no LLM call) and deliberately narrow: real content such as
"I have a problem with my sink" or "I want to know about the pet policy" is
never caught here.
"""
from __future__ import annotations

import re
from typing import Optional

_FILLER = r"(?:(?:ok(?:ay)?|k|yes|yeah|yea|yaa?|ya|yep|hi|hello|hey|salam|so|well|um+|actually|and|but|no|sir|madam|please|pls)\b[\s,.!]*)*"
_QTY = r"(?:(?:a|an|one|some|few|a\s+few|couple(?:\s+of)?|a\s+couple(?:\s+of)?|more|another|two|three|2|3|several|quick|small|little|general)\s+)*"
_NOUN = r"(?:questions?|qs|queries|query|doubts?|inquir(?:y|ies)|enquir(?:y|ies)|things?\s+to\s+ask)"
_TOPIC = (r"(?:\s+(?:about|regarding|on|re|related\s+to|concerning|with|for|in)\s+"
          r"(?P<topic>[a-z'\-]+(?:\s+[a-z'\-]+){0,3}))?")
_END = r"\s*(?:please|pls|plz)?\s*$"

_FORMS = [
    # I have some questions (about X) / we've got a few queries
    rf"^{_FILLER}(?:i|we)(?:'?ve|\s+also|\s+do)?\s+(?:have|hav|haf|how|got|have\s+got|has)\s+{_QTY}{_NOUN}{_TOPIC}{_END}",
    # P11-18: the subject dropped, "No have some questions about policy" (live, 17 Dec)
    rf"^{_FILLER}(?:have|hav|haf|got|have\s+got)\s+{_QTY}{_NOUN}{_TOPIC}{_END}",
    # can / could / may / will I ask (you) (some questions) (about X)
    rf"^{_FILLER}(?:can|could|may|will|shall|should)\s+(?:i|we)\s+ask(?:\s+you)?(?:\s+{_QTY}(?:{_NOUN}|something|anything|smth))?{_TOPIC}{_END}",
    # I want to / would like to ask (you) (something / some questions) (about X)
    rf"^{_FILLER}(?:i|we)\s+(?:want|wanna|wanted|would\s+like|'?d\s+like|need)\s+(?:to\s+)?ask(?:\s+you)?(?:\s+{_QTY}(?:{_NOUN}|something|anything|smth))?{_TOPIC}{_END}",
    # I need (some) help (with X)
    rf"^{_FILLER}(?:i|we)\s+(?:need|want|would\s+like|'?d\s+like)\s+(?:some\s+|a\s+little\s+)?(?:help|assistance){_TOPIC}{_END}",
    # (a) (quick) question (about X)
    rf"^{_FILLER}{_QTY}{_NOUN}{_TOPIC}{_END}",
]
_RES = [re.compile(f) for f in _FORMS]

_POLICY_WORDS = {"policy", "policies", "the policy", "the policies", "your policy", "your policies", "rules",
                 "the rules", "your rules", "policy documents"}


def _clean(text: str) -> str:
    t = (text or "").lower().replace("’", "'")
    t = re.sub(r"[?!.,;:]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def topic_only(text: str) -> Optional[str]:
    """The announced topic ('' if none) when the message only says the tenant has a
    question; None when there is something real to answer."""
    t = _clean(text)
    if not t or len(t.split()) > 14:
        return None
    for rx in _RES:
        m = rx.match(t)
        if m:
            return (m.groupdict().get("topic") or "").strip()
    return None


def open_question(topic: str) -> str:
    """The natural reply: an open question, mentioning the topic if there was one."""
    topic = (topic or "").strip()
    if not topic:
        return "Sure, go ahead. What would you like to know?"
    if topic in _POLICY_WORDS:
        return "Sure, go ahead. What would you like to know about our policies?"
    if topic in {"maintenance", "a repair", "repairs", "a repair issue", "maintenance issue", "a maintenance issue"}:
        return "Of course. What's the problem? Tell me what's happening and where."
    words = ["your" if w in ("my", "mine") else w for w in topic.split()]
    return f"Sure, go ahead. What would you like to know about {' '.join(words)}?"
