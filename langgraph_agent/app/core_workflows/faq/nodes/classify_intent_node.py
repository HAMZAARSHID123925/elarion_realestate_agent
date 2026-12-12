"""
classify_intent_node -- design doc section 2.1 / 7.2.

The one and only LLM call that decides which of the 4 paths this turn takes.
Everything after this node is plain, deterministic Python (design doc section 7.3:
"keep the rules engine as plain conditionals, not LLM calls, for auditability
and latency") -- this node is the only place that thinks; the router that
follows it just reads the label.
"""
import logging
from app.core_workflows.faq.state import FAQState
from app.core_workflows.faq.schemas import IntentClassification
from app.core_workflows.faq.nodes.common import structured_call

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are the intent classifier for a property management tenant support desk.
Classify the tenant's message into exactly one of: KNOWLEDGE, PROPERTY, MIXED, UNCLEAR.

KNOWLEDGE = questions about the building's or company's policies, rules, fees, hours, amenities or
processes (pets, parking, guests, deposits, late fees, quiet hours, pool, moving in or out, renewal
terms, office hours, emergency contacts), including "can I ..." questions.
PROPERTY = looking for a place to rent or buy: availability, area or city, property type, budget,
bedrooms ("do you have 2-bed apartments in Austin under $2,000?", "any houses for sale in Lahore?").
MIXED = both in the same message.
UNCLEAR = a greeting or a message with neither signal -- needs a follow-up question.
"""


def _with_context(state: FAQState, query: str) -> str:
    if state.get("continuing_search") and state.get("pending_field"):
        from app.core_workflows.faq.nodes.clarify_node import FIELD_QUESTIONS
        asked = FIELD_QUESTIONS.get(state["pending_field"], "")
        return f'(The assistant, helping with a property search, just asked: "{asked}")\nTenant: {query}'
    return query


async def classify_intent_node(state: FAQState) -> dict:
    query = state["user_query"]

    result: IntentClassification = await structured_call(
        [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _with_context(state, query)},
        ],
        IntentClassification,
    )

    intent = result.intent
    # N1 (P6-6): the previous turn asked for a search detail, so an answer that
    # isn't clearly a policy question ("Austin", "a house", "2k") continues the search.
    if state.get("continuing_search") and intent == "UNCLEAR":
        intent = "PROPERTY"
    logger.info(f"[FAQ] classified intent={intent} (model said {result.intent}) for query={query!r}")

    return {
        "intent": intent,
        "messages": [{"role": "user", "content": query}],
    }
