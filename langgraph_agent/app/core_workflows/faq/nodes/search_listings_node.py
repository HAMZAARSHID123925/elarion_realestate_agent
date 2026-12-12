"""
search_listings_node (P6-6, N1): replaces call_property_mcp_node.

Searches the asking tenant's company listings on Neon (migration 017), so a
tenant only ever sees their own company's properties, priced in each listing's
own currency. The old path called the property-search MCP server, which read a
gitignored SQLite file priced in PKR lakhs and often could not start (H1).
"""
import logging

from app import listings
from app.core_workflows.faq.state import FAQState

logger = logging.getLogger(__name__)


async def search_listings_node(state: FAQState) -> dict:
    filters = dict(state.get("property_filters") or {})
    company_id = state.get("company_id")
    if not company_id:
        return {"mcp_results": {"status": "error", "listings": [], "count": 0}}
    budget = filters.get("budget_value")
    try:
        result = await listings.search(company_id, filters.get("location"), filters.get("property_type"),
                                       budget, bedrooms=filters.get("bedrooms"),
                                       listing_type=filters.get("listing_type"))
        result["status"] = "success"
    except Exception as e:
        logger.error("[FAQ] listings search failed for %s: %s", company_id, e, exc_info=True)
        result = {"status": "error", "listings": [], "count": 0}
    logger.info("[FAQ] listings %s filters=%s -> %s", company_id, filters, result.get("count"))
    return {"mcp_results": result}
