"""P11-4: the "voice layer" -- a small model rewrites the reply so it sounds natural,
in the company's persona, but the facts come only from code.

The workflow's reply (the template) is the truth. The rewrite is used only when a
check passes; otherwise the template is sent unchanged:
  - every fact in the template is still there: every token with a digit (ticket
    numbers, amounts, dates, phone and emergency numbers, unit numbers), every
    currency code, URL and email;
  - no new fact: no digit-token, currency, URL or email that the template didn't have;
  - no new claim of an action, promise or time ("scheduled", "refund", "tomorrow"...);
  - questions kept (at least one if the template asked one, never more than it asked);
  - not much longer than the template (and short on voice).
Never rewritten: emergencies (safety text stays exact), FAQ answers (already
grounded with their sources), very short replies. Any error or a slow model
(VOICE_LAYER_TIMEOUT) -> the template.
"""
import asyncio
import logging
import os
import re
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

MODEL = os.getenv("VOICE_LAYER_MODEL", "openai/gpt-oss-20b")
MIN_CHARS = 40
SKIP_DEPARTMENTS = {"faq"}

_FACT_RES = [
    re.compile(r"\b[A-Z]{3}(?=\s?\d)|\bRs\.?|[$£€₹¥]"),                       # currency: a code before an amount, or a symbol
    re.compile(r"https?://\S+|www\.\S+"),                                     # links
    re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b"),                               # emails
    re.compile(r"\b(?:January|February|March|April|May|June|July|August|September|October|November|December|"
               r"Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b"),       # dates
]
# Words that claim something happened or will happen. A rewrite may only use them
# if the template already did.
CLAIM_WORDS = [
    "scheduled", "schedule", "booked", "book", "dispatched", "dispatch", "assigned", "assign", "approved",
    "comes", "coming", "will come", "visit", "visiting",
    "approve", "refund", "refunded", "paid", "payment received", "cancelled", "canceled", "cancel", "sent",
    "emailed", "called", "will call", "on the way", "on their way", "arrive", "arrives", "arrived", "arriving", "confirmed", "confirm",
    "waived", "waive", "discount", "credited", "credit", "guarantee", "guaranteed", "promise", "today",
    "tomorrow", "tonight", "this morning", "this afternoon", "this evening", "within", "hour", "hours",
    "minute", "minutes", "asap", "immediately", "right away", "fixed", "repaired", "resolved", "renewed",
    "extended", "increase", "decrease", "lower", "late fee", "penalty", "evict", "legal",
]


def facts(text: str) -> List[str]:
    out: List[str] = []
    for word in (text or "").split():               # every token with a digit, e.g. TKT-9f3a, 50,000, 911
        tok = word.strip(".,;:!?)(\"'").lstrip("#")
        if any(ch.isdigit() for ch in tok) and tok not in out:
            out.append(tok)
    for rx in _FACT_RES:
        for m in rx.findall(text or ""):
            tok = m.strip(".,;:!?)(").lstrip("#")
            if tok and tok not in out:
                out.append(tok)
    return out


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").lower())


def _claims(text: str) -> set:
    low = _norm(text)
    return {w for w in CLAIM_WORDS if re.search(rf"\b{re.escape(w)}\b", low)}


_GREETING_RE = re.compile(r"\s*(?:hi|hello|hey|good (?:morning|afternoon|evening)|dear)\b", re.I)


def check(template: str, rewrite: str, voice: bool = False) -> Optional[str]:
    """None if the rewrite is safe to send, else why not."""
    if not rewrite or not rewrite.strip():
        return "empty"
    need, got = facts(template), facts(rewrite)
    missing = [f for f in need if f not in got and f.lower() not in rewrite.lower()]
    if missing:
        return f"dropped {missing}"
    added = [f for f in got if f not in need and f.lower() not in template.lower()]
    if added:
        return f"added {added}"
    new_claims = _claims(rewrite) - _claims(template)
    if new_claims:
        return f"new claims {sorted(new_claims)}"
    q_t, q_r = template.count("?"), rewrite.count("?")
    if (q_t and not q_r) or q_r > max(q_t, 0):
        return f"questions {q_t} -> {q_r}"
    limit = max(int(len(template) * (1.1 if voice else 1.35)), len(template) + (20 if voice else 80))
    if len(rewrite) > limit:
        return f"too long ({len(rewrite)} > {limit})"
    if re.search(r"[*_`#]{2,}|^\s*[-*]\s", rewrite, re.M):
        return "markdown"
    if _GREETING_RE.match(rewrite) and not _GREETING_RE.match(template):
        return "added a greeting"     # "Hi Sarah, perfect." in the middle of a conversation
    return None


def enabled(channel: Optional[str]) -> bool:
    if os.getenv("VOICE_LAYER_ENABLED", "true").strip().lower() in ("0", "false", "no", "off"):
        return False
    channels = {c.strip().lower() for c in os.getenv("VOICE_LAYER_CHANNELS", "whatsapp,email,vapi").split(",")}
    return (channel or "").strip().lower() in channels


def _llm():
    from langchain_groq import ChatGroq
    from app.utils.llm_cache import cached_llm
    return cached_llm(ChatGroq, model=MODEL, temperature=0.6, max_tokens=400)


def prompt(template: str, persona: Dict[str, Any], channel: Optional[str], first_name: Optional[str]) -> str:
    from app.persona import TONES, DEFAULT_TONE
    from app.core_workflows.maintenance.replies import is_voice
    who = persona.get("assistant_name") or "the assistant"
    company = persona.get("company_name") or "the property management company"
    tone = TONES.get(persona.get("assistant_tone") or DEFAULT_TONE, TONES[DEFAULT_TONE])
    medium = ("It will be spoken on a phone call: short, natural spoken sentences, no lists, no symbols, "
              "no emoji." if is_voice(channel) else
              "It is a WhatsApp/email message: one to three short sentences, plain text, no lists, no emoji.")
    return (
        f"You are {who}, who answers tenants for {company}. Your tone is {tone}.\n"
        f"Rewrite the message below so it sounds like a real person wrote it. {medium}\n"
        "Strict rules:\n"
        "- Keep every fact exactly as written: every number, ticket number, amount, currency, date, phone "
        "number, name and outcome.\n"
        "- Do not add any fact, promise, time, price or action that is not in the message. Do not say anything "
        "was done unless the message says so.\n"
        "- Keep the same question(s); do not add new questions.\n"
        "- Do not make it longer than needed.\n"
        + (f"- The tenant's first name is {first_name}; you may use it once.\n" if first_name else "")
        + "Reply with the rewritten message only.\n\n"
        f"Message:\n{template}"
    )


async def polish(template: str, *, channel: Optional[str], profile: Optional[Dict[str, Any]] = None,
                 channel_metadata: Optional[Dict[str, Any]] = None, department: Optional[str] = None,
                 escalation: Optional[Dict[str, Any]] = None) -> str:
    """The rewritten reply if it passes check(), else the template."""
    if not template or len(template) < MIN_CHARS or not enabled(channel):
        return template
    if (escalation or {}).get("reason") == "EMERGENCY" or department in SKIP_DEPARTMENTS:
        return template
    from app import persona as persona_mod
    from app.identity import first_name
    from app.core_workflows.maintenance.replies import is_voice
    voice = is_voice(channel)
    try:
        persona = await persona_mod.persona_for(profile, channel_metadata)
        known = (profile or {}).get("status") == "known"
        text = prompt(template, persona, channel, first_name(profile) if known else None)
        timeout = float(os.getenv("VOICE_LAYER_TIMEOUT", "2.5" if voice else "6"))
        res = await asyncio.wait_for(_llm().ainvoke(text), timeout=timeout)
        rewrite = re.sub(r"<think>.*?</think>", "", getattr(res, "content", "") or "", flags=re.S).strip().strip('"')
    except Exception as e:
        logger.warning("voice layer: kept the template (%s: %s)", type(e).__name__, e)
        return template
    why = check(template, rewrite, voice=voice)
    if why:
        logger.info("voice layer: kept the template (%s)", why)
        return template
    return rewrite
