"""
FAQ API for the dashboard's "Ask UnitRally" (P6-8).

Staff ask a question as one company's tenants would and see exactly what the
assistant would answer: only from that company's policy documents, with the
source, or that the documents don't cover it. Property searches use that
company's listings and keep their context across questions: the response's
`context` is sent back with the next question (nothing is stored server-side).

Staff questions never create a tenant hand-off: the person asking is the team.
"""
import logging
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Security, status
from langchain_core.messages import HumanMessage
from pydantic import BaseModel, Field

from app.api.auth import AuthenticatedUser, require_coordinator

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/faq", tags=["FAQ & Search"])

NOT_COVERED = {
    "no_documents": "{company} has no policy documents yet, so tenants asking this are handed to your team. "
                    "Add documents in Knowledge base.",
    "not_found": "This isn't covered by {company}'s policy documents, so a tenant asking it would be handed to "
                 "your team (FAQ hand-off). Add it in Knowledge base if it should be answered automatically.",
    "none": "{company}'s policy documents talk about related topics but don't answer this, so a tenant asking it "
            "would be handed to your team.",
    "search_failed": "The listings search failed just now; a tenant would be told the leasing team will follow up.",
}


class AskBody(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    company_id: str = Field(min_length=1, max_length=50)
    context: Optional[Dict[str, Any]] = Field(default=None, description="`context` from the previous answer")


class AskAnswer(BaseModel):
    query: str
    answer: str
    company_id: str
    intent: Optional[str] = None
    coverage: Optional[str] = None
    sources: List[Dict[str, Any]] = []
    would_hand_off: bool = False
    context: Optional[Dict[str, Any]] = None


@router.post("/query", response_model=AskAnswer, summary="Ask a question as one company's tenants would")
async def query_faq(body: AskBody, user: AuthenticatedUser = Security(require_coordinator)) -> AskAnswer:
    import app.department_nodes as dn
    from app.core_workflows.faq.graph import build_faq_graph
    from app.knowledge import store

    if not await store.company_exists(body.company_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Company {body.company_id} not found.")
    state = {"department_result": body.context if (body.context or {}).get("faq_turn") else None,
             "active_department": "faq" if ((body.context or {}).get("property_search") or {}).get("open") else None}
    ctx = await _company(body.company_id)
    sub_input = {**dn.FAQ_TURN_RESET, "messages": [HumanMessage(content=body.query)], "user_id": f"staff:{user.key_identifier}",
                 "session_id": None, "user_query": body.query,
                 "previous_question": dn.faq_previous_question(state, body.query), **ctx, **dn.search_inputs(state)}
    try:
        result = await build_faq_graph().ainvoke(sub_input, {"configurable": {"thread_id": f"ask:{uuid.uuid4().hex}"}})
    except Exception as e:
        logger.error("Ask failed: %s", e, exc_info=True)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                            detail=f"The assistant couldn't answer right now ({type(e).__name__}). "
                                   "A tenant would get a hand-off to your team.")
    answer = result.get("final_response") or ""
    coverage = result.get("coverage")
    handed = bool(result.get("escalate"))
    company = ctx.get("company_name") or body.company_id
    if handed and not result.get("knowledge_answer"):
        note = NOT_COVERED.get(coverage, NOT_COVERED["not_found"]).format(company=company)
        answer = note + (("\n\n" + result["recommendation_text"]) if result.get("recommendation_text")
                         and coverage != "search_failed" else "")
    search = dn.next_search(state, result)
    return AskAnswer(query=body.query, answer=answer, company_id=body.company_id, intent=result.get("intent"),
                     coverage=coverage, sources=result.get("sources") or [], would_hand_off=handed,
                     context={"faq_turn": True, "user_query": body.query, "property_search": search})


async def _company(company_id: str) -> Dict[str, Any]:
    import psycopg
    from psycopg.rows import dict_row
    from app.knowledge import store
    async with await psycopg.AsyncConnection.connect(store._url(), row_factory=dict_row) as conn:
        row = await (await conn.execute("SELECT name, currency FROM companies WHERE company_id = %s",
                                        (company_id,))).fetchone()
    return {"company_id": company_id, "company_name": (row or {}).get("name"), "currency": (row or {}).get("currency")}
