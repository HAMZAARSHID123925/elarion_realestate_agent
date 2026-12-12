"""
rag_retrieve_node (P6-4): searches ONLY the asking tenant's company knowledge
base (app.knowledge.store, the company's own Pinecone namespace).

No documents for the company, or nothing close enough, means no answer: the
graph goes straight to compose_response, which hands the question to staff.
Whether the excerpts that were found really answer the question is decided in
rag_generate_node, together with the answer.

Never touches property listings: policy answers never come from listings, and
listings never come from the knowledge base.
"""
import logging

from app.core_workflows.faq.state import FAQState
from app.core_workflows.faq.nodes.common import CONFIDENCE_THRESHOLD, TOP_K
from app.knowledge import store

logger = logging.getLogger(__name__)


def search_text(state: FAQState) -> str:
    """A short follow-up ("and for cats?") is searched together with the question before it."""
    query = state["user_query"]
    prev = state.get("previous_question")
    return f"{prev} {query}" if prev else query


async def rag_retrieve_node(state: FAQState) -> dict:
    company = state.get("company_id") or store.default_company_id()
    chunks = await store.search(company, search_text(state), top_k=TOP_K)
    if not chunks:
        has_docs = bool(await store.live_versions(company))
        why = "not_found" if has_docs else "no_documents"
        logger.info("[FAQ] %s: no knowledge for %s (%s)", company, state["user_query"][:80], why)
        return {"rag_context": [], "confidence_score": 0.0, "escalate": True, "coverage": why,
                "escalation_reason": ("This company has no policy documents yet." if why == "no_documents"
                                      else "Nothing relevant in the company's documents.")}
    top = chunks[0]["score"]
    if top < CONFIDENCE_THRESHOLD:
        logger.info("[FAQ] %s: closest excerpt %.3f below %.2f", company, top, CONFIDENCE_THRESHOLD)
        return {"rag_context": chunks, "confidence_score": top, "escalate": True, "coverage": "not_found",
                "escalation_reason": f"Closest document excerpt too far from the question (score {top:.2f})."}
    return {"rag_context": chunks, "confidence_score": top, "escalate": False}
