"""
The agent never claims it received a document it didn't (P4-8).

Documents can't be received yet: WhatsApp media, email attachments and uploads
are not stored anywhere until Phase 8. So two kinds of message get a fixed,
honest reply instead of a workflow or LLM answer (which could say "thanks, we've
received your documents"):

  * an attachment (WhatsApp image / document / audio / video): the channel
    adapter passes channel_metadata["attachment_type"];
  * text saying a document was sent ("I've sent my CNIC", "attached the signed
    agreement", "documents bhej diye").

Nothing in the conversation's workflow state changes; the turn is recorded in
the transcript as usual.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Optional

_VERBS = (r"sent|send(?:ing)?|attach(?:ed|ing)?|upload(?:ed|ing)?|shared|forward(?:ed)?|e-?mailed|"
          r"submitted|here (?:is|are)|here's|bhej(?:a|i|e|diya|di|diye|dia|raha|rahi)?")
_DOCS = (r"documents?|docs?|cnic|id ?card|national id|passport|agreement|contract|lease (?:copy|papers?)|"
         r"salary ?slip|pay ?slip|bank statement|proof of (?:income|employment)|receipt|papers|pdf|"
         r"kaghzat|dastavez")
_CLAIM = re.compile(rf"\b(?:{_VERBS})\b.*\b(?:{_DOCS})\b|\b(?:{_DOCS})\b.*\b(?:{_VERBS})\b", re.IGNORECASE)
_QUESTION = re.compile(r"^\s*(?:how|where|what|can|could|do|should|which|kaise|kahan|kya)\b|\?\s*$", re.IGNORECASE)

ATTACHMENT_REPLY = (
    "Thanks. I can't receive {what} in this chat yet, so I haven't received this one and nothing has "
    "been saved. Please keep it ready: your property team will tell you how to send documents. "
    "If it was about a repair, please describe the problem in words."
)
VOICE_REPLY = (
    "Thanks. I can't listen to voice messages yet, so I haven't received this one. "
    "Please type your message and I'll help."
)
CLAIM_REPLY = (
    "Thanks for letting me know. I can't receive documents in this chat yet, so nothing has been "
    "received on our side. Please keep them ready: your property team will tell you how to send them."
)

_WHAT = {"image": "photos", "document": "files or documents", "video": "videos"}


def claims_document_sent(text: str) -> bool:
    """'I sent my CNIC' -- not 'how do I send my CNIC?'."""
    text = (text or "").strip()
    return bool(text) and not _QUESTION.search(text) and bool(_CLAIM.search(text))


def document_guard_result(raw_text: str, channel_metadata: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """A pipeline result with the honest reply, or None to run the pipeline as usual."""
    kind = (channel_metadata or {}).get("attachment_type")
    if kind:
        reply = VOICE_REPLY if kind == "audio" else ATTACHMENT_REPLY.format(what=_WHAT.get(kind, "files"))
    elif claims_document_sent(raw_text):
        reply = CLAIM_REPLY
    else:
        return None
    return {"final_response": reply, "intent": "documents", "handled_by": "documents_guard",
            "active_department": None, "escalation": None, "document_guard": kind or "text_claim"}
