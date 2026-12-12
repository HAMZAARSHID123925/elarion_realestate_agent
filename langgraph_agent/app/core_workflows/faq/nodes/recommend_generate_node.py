"""
recommend_generate_node -- design doc section 5.3 / 7.2.

P6-6 (N1): the reply is built in code from the listing rows (app/listings.py),
not by the LLM, so prices are never re-typed or converted by a model and always
appear in the listing's own currency. Cheapest first, at most a few shown, the
rest counted; no match offers the closest listing instead of a dead end.
"""
import logging

from app import listings
from app.core_workflows.faq.state import FAQState

logger = logging.getLogger(__name__)

SEARCH_UNAVAILABLE = ("I can't search our listings right now. I've noted what you're looking for; "
                      "our leasing team will get back to you with options.")


async def recommend_generate_node(state: FAQState) -> dict:
    results = state.get("mcp_results") or {}
    filters = state.get("property_filters") or {}
    if results.get("status") != "success":
        return {"recommendation_text": SEARCH_UNAVAILABLE, "escalate": True, "escalation_reason": "listings search failed",
                "coverage": "search_failed"}
    return {"recommendation_text": listings.reply_for(results, filters, state.get("currency"))}
