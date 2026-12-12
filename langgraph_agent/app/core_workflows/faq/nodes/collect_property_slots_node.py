"""
collect_property_slots_node -- design doc section 5.3 / 7.2.

Two separate jobs, kept distinct on purpose:
1. Slot EXTRACTION from this turn's message (one structured-output call), given
   the question the assistant just asked, so a bare "2k" or "Austin" is read as
   the answer to it. Plain-Python fallbacks cover short answers the model misses.
2. Slot COMPLETENESS check (deterministic Python), which routes to clarify vs search.

P6-6 (N1): the slots collected on earlier turns arrive in property_filters
(carried by run_faq), so city -> type -> budget builds up across turns.
"""
import logging
import re

from app import listings
from app.core_workflows.faq.nodes.clarify_node import FIELD_QUESTIONS
from app.core_workflows.faq.schemas import PropertySlotExtraction
from app.core_workflows.faq.nodes.common import structured_call
from app.core_workflows.faq.state import FAQState

logger = logging.getLogger(__name__)

REQUIRED_FIELDS = ["location", "property_type", "budget"]  # bedrooms is optional, per design doc section 5.1

SYSTEM_PROMPT = """Extract property search details from the tenant's message.
Only extract what is explicitly stated -- do not guess or infer missing values.
If the assistant just asked a question, a short reply is the answer to that question."""

_ANY_BUDGET = re.compile(r"\b(any|no (?:limit|budget|max)|doesn'?t matter|not sure|flexible|whatever)\b", re.I)
_NOT_A_PLACE = re.compile(r"\d|\b(yes|no|ok|okay|thanks|hi|hello|bed|budget|price|month)\b", re.I)


def _fallbacks(text: str, pending: str | None, found: dict) -> dict:
    out = {}
    t = (text or "").strip()
    if "property_type" not in found:
        ptype = listings.normalize_type(t)
        if ptype:
            out["property_type"] = ptype
    if "budget" not in found:
        if listings.parse_budget(t) is not None and (pending == "budget" or re.search(r"[$£€]|\b(rs|pkr|usd|budget|under|below|max)\b", t, re.I)):
            out["budget"] = t
        elif pending == "budget" and _ANY_BUDGET.search(t):
            out["budget"] = "any"
    if "location" not in found and pending == "location" and 0 < len(t.split()) <= 4 and not _NOT_A_PLACE.search(t):
        out["location"] = t.strip(" .!?")
    return out


async def collect_property_slots_node(state: FAQState) -> dict:
    query = state["user_query"]
    existing = dict(state.get("property_filters") or {})
    pending = state.get("pending_field") if state.get("continuing_search") else None

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    if pending:
        messages.append({"role": "assistant", "content": FIELD_QUESTIONS.get(pending, "")})
    messages.append({"role": "user", "content": query})
    extraction: PropertySlotExtraction = await structured_call(messages, PropertySlotExtraction)

    new_values = extraction.model_dump(exclude_none=True)
    new_values.update(_fallbacks(query, pending, new_values))
    if new_values.get("property_type"):
        new_values["property_type"] = listings.normalize_type(new_values["property_type"]) or new_values["property_type"]
    # Merge new slots over existing ones (design doc section 6: "user changes budget
    # mid-conversation" -> update that slot, keep the rest).
    merged = {**existing, **new_values}
    if "budget" in new_values:
        merged["budget_value"] = None if _ANY_BUDGET.search(str(merged["budget"])) else listings.parse_budget(merged["budget"])
        if merged["budget_value"] is None and not _ANY_BUDGET.search(str(merged["budget"])):
            merged.pop("budget")  # "cheap" etc.: ask for a number
    missing = [f for f in REQUIRED_FIELDS if not merged.get(f)]

    out = {"property_filters": merged, "missing_property_fields": missing}
    if missing and missing[0] == "location" and state.get("company_id"):
        try:
            out["available_cities"] = await listings.cities(state["company_id"])
        except Exception as e:
            logger.warning("[FAQ] listing cities unavailable: %s", e)
    logger.info(f"[FAQ] property_filters={merged} missing={missing}")
    return out
