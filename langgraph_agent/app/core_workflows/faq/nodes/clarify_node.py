"""
clarify_node -- design doc section 3 / 7.2.

Deterministic, no LLM call -- fast and cheap, matching the project's rule of
keeping simple decisions as plain Python. Asks exactly one targeted follow-up
question (design doc section 5.3: "ask one targeted follow-up before calling
MCP, avoid broad unfiltered calls" -- and section 3's UNCLEAR path: "single
follow-up question").

Multi-turn continuation: this node ends the turn with clarify_question as the
response. The graph is compiled with a checkpointer keyed by session_id
(design doc section 7.4), so the next turn re-enters with property_filters /
intent already accumulated in state.
"""
from app.core_workflows.faq.state import FAQState

FIELD_QUESTIONS = {
    "location": "Which city or area are you looking in?",
    "property_type": "What type of property are you looking for: apartment, house, townhouse, condo or studio?",
    "budget": "What's your budget?",
}


def field_question(field: str, state: dict) -> str:
    """The question for one missing detail, with the company's own cities and currency (P6-6)."""
    q = FIELD_QUESTIONS.get(field, "Could you share a bit more detail?")
    if field == "location" and state.get("available_cities"):
        cities = state["available_cities"][:6]
        q += " We currently have listings in " + (", ".join(cities[:-1]) + " and " + cities[-1] if len(cities) > 1 else cities[0]) + "."
    elif field == "budget":
        rent = (state.get("property_filters") or {}).get("listing_type") != "sale"
        cur = state.get("currency")
        q = "What's your maximum budget" + (" per month" if rent and cur == "USD" else "") + (f" (in {cur})" if cur else "") + "?"
    return q

UNCLEAR_QUESTION = "Could you tell me a bit more -- are you asking about a policy or looking for a property?"


def clarify_node(state: FAQState) -> dict:
    if state.get("intent") == "UNCLEAR":
        question = UNCLEAR_QUESTION
    else:
        missing = state.get("missing_property_fields") or []
        # Ask about the first missing field only -- "one targeted follow-up," not all at once.
        question = field_question(missing[0], state) if missing else UNCLEAR_QUESTION

    return {
        "clarify_question": question,
        "pending_field": (state.get("missing_property_fields") or [None])[0] if state.get("intent") != "UNCLEAR" else None,
        "messages": [{"role": "assistant", "content": question}],
    }
