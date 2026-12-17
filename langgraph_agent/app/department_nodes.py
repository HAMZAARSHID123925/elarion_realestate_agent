"""
Bridges PipelineState (the master graph's shared state) to each Layer 3
department's own isolated state, and back.

Why wrapper functions instead of direct subgraph nodes: MaintenanceState and
FAQState deliberately share no keys with PipelineState (see faq/state.py's
docstring -- "nothing here is shared with any other department's state").
LangGraph's docs call this the "subgraph with a different schema" pattern:
a plain node function transforms state in, calls subgraph.ainvoke(...), and
transforms the result back out. This is the intended approach here, not a
workaround -- department isolation was a deliberate design choice upstream,
and this is what makes it work inside one parent graph.

department_router uses Command(goto=...) rather than add_conditional_edges +
a separate router function: the idiomatic LangGraph pattern for
supervisor/dispatcher nodes, since it lets one node pick the destination and
write state in a single return value. No LLM call here -- same "deterministic,
auditable routing" principle rules_engine_node already follows.
"""
import asyncio
import logging
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Literal, Optional

from langchain_core.messages import HumanMessage
from langchain_core.runnables import RunnableConfig
from langgraph.types import Command

from app.pipeline_state import PipelineState
from app.checkpointer import get_checkpointer
from app.escalations import (
    make_escalation, EMERGENCY, FAQ_HANDOFF, RENEWAL_HANDOFF, RENT_HANDOFF, TENANT_REQUESTED_HUMAN, WORKFLOW_ERROR,
)

from app.core_workflows.maintenance.graph import build_maintenance_graph
from app.core_workflows.faq.graph import build_faq_graph
from app.core_workflows.rent_renewal.graph import build_rent_renewal_graph
from app.core_workflows.rent_renewal.lease_context import load_active_lease

logger = logging.getLogger(__name__)


# --- Lazily-built, checkpointer-backed department graph instances ---
# Built once per process, using the SAME shared persistent checkpointer, so a
# paused human_approval_node interrupt (or a multi-turn FAQ/property-search
# conversation) survives a restart. Solo test files are untouched -- they
# still import maintenance_graph / faq_graph / graph directly from their own
# modules and get the default MemorySaver-backed instances.

_maintenance_graph = None
_faq_graph = None
_rent_renewal_graph = None



async def _get_maintenance_graph():
    global _maintenance_graph
    if _maintenance_graph is None:
        checkpointer = await get_checkpointer()
        _maintenance_graph = build_maintenance_graph(checkpointer=checkpointer)
    return _maintenance_graph


async def _get_faq_graph():
    global _faq_graph
    if _faq_graph is None:
        checkpointer = await get_checkpointer()
        _faq_graph = build_faq_graph(checkpointer=checkpointer)
    return _faq_graph


async def _get_rent_renewal_graph():
    global _rent_renewal_graph
    if _rent_renewal_graph is None:
        checkpointer = await get_checkpointer()
        _rent_renewal_graph = build_rent_renewal_graph(checkpointer=checkpointer)
    return _rent_renewal_graph




# --- Router ---

def department_router(state: PipelineState) -> Command[Literal["maintenance", "faq", "rent_renewal", "rent_reminder", "ticket_status", "fallback", "identity_gate"]]:
    """Reads Layer 2's decision and dispatches to the matching Layer 3 department."""
    response = state.get("response")
    action = response.action_taken if response else None
    intent = state.get("intent")

    if action in ("human_escalation", "needs_human_review"):
        destination = "fallback"
    elif action == "routed_to_ticket_status":
        destination = "ticket_status"
    elif action == "routed_to_maintenance_workflow" or intent == "maintenance":
        destination = "maintenance"
    elif action == "routed_to_rent_reminder_workflow" or intent in ("rent_reminder", "rent_overdue", "billing"):
        destination = "rent_reminder"
    elif action == "routed_to_faq_workflow" or intent == "faq":
        destination = "faq"
    elif action == "routed_to_rent_renewal_workflow" or intent in ("rent_renewal", "lease_renewal"):
        destination = "rent_renewal"
    else:
        destination = "fallback"

    # P11-1: personal workflows need a verified tenant; emergencies never wait for one.
    from app import identity
    from app.constants import URGENCY_EMERGENCY
    update: Dict[str, Any] = {"pending_identity": None}
    profile = state.get("user_profile") or {}
    if destination in identity.PERSONAL_DEPARTMENTS and profile.get("status") != "known":
        emergency = destination == "maintenance" and state.get("urgency") == URGENCY_EMERGENCY
        if not emergency:
            logger.info(f"department_router: {destination} needs a verified tenant -> identity_gate")
            update["pending_identity"] = {"department": destination}
            destination = "identity_gate"

    logger.info(f"department_router: action={action} intent={intent} -> {destination}")
    update["active_department"] = destination if destination not in ("fallback", "ticket_status", "identity_gate") else None
    return Command(goto=destination, update=update)



# --- Department wrapper nodes ---

async def run_maintenance(state: PipelineState, config: RunnableConfig) -> Dict[str, Any]:
    request = state["request"]
    sub_graph = await _get_maintenance_graph()

    prev = state.get("department_result") or {}
    prev_messages = prev.get("messages") or []
    current_human = HumanMessage(content=request.raw_text)

    # Build the sub_input accumulating messages across multi-turn slot filling
    sub_input: Dict[str, Any] = {
        "messages": list(prev_messages) + [current_human],
        "user_id": request.user_id,
        "channel": request.channel,
    }

    # On follow-up turns (active_department == "maintenance"), carry over every
    # slot that was already extracted in a previous turn.
    for slot in [
        "tenant_identity", "property_unit", "issue_category",
        "issue_description", "urgency", "issue_location", "issue_since", "permission_to_enter",
        "pets_present", "db_tenant_id", "db_unit_id",
        "ticket_payload", "created_ticket_id", "missing_slots",
        "last_asked_slot", "reask_counts", "duplicate_checked", "pending_checks",
    ]:
        if prev.get(slot) is not None:
            sub_input[slot] = prev[slot]

    # If orchestrator resolved an unregistered contact to a known tenant, pass credentials to sub_input
    user_profile = state.get("user_profile") or {}
    if user_profile.get("status") == "known":
        if "db_tenant_id" not in sub_input and user_profile.get("user_id"):
            sub_input["db_tenant_id"] = user_profile.get("user_id")
        if "db_unit_id" not in sub_input and user_profile.get("unit_id"):
            sub_input["db_unit_id"] = user_profile.get("unit_id")
        if "tenant_identity" not in sub_input and user_profile.get("name"):
            sub_input["tenant_identity"] = user_profile.get("name")
        if "property_unit" not in sub_input and user_profile.get("unit_id"):
            sub_input["property_unit"] = user_profile.get("unit_id")

    result = await sub_graph.ainvoke(sub_input, config)

    created_id = result.get("created_ticket_id")
    is_complete = (
        bool(result.get("escalation_record"))
        or bool(created_id)
        or result.get("ticket_creation_status") in ("error", "duplicate")
    )
    active_dept = None if is_complete else "maintenance"

    final_resp = result.get("final_response")
    if not final_resp:
        if created_id:
            final_resp = f"Thank you! Your maintenance ticket #{created_id} has been successfully logged. Our property management team is reviewing it and will dispatch a technician shortly."
        else:
            final_resp = "Your maintenance request has been logged and is being reviewed."

    # Preserve accumulated messages in department_result for subsequent turns if still in progress
    if not is_complete:
        result["messages"] = sub_input["messages"]

    escalation = None
    record = result.get("escalation_record")
    if record:
        summary = record.get("issue") or request.raw_text
        ticket_note = (f" (existing ticket {record['ticket_id']})" if record.get("existing_ticket")
                       else f" (ticket {record['ticket_id']})" if record.get("ticket_id")
                       else " (no ticket: tenant/unit not identified)")
        escalation = make_escalation(
            EMERGENCY, f"Emergency reported: {summary}{ticket_note}", department="maintenance",
            details={"unit": record.get("unit"), "issue": record.get("issue"),
                     "detected_reason": record.get("reason"),
                     "ticket_id": record.get("ticket_id")},
        )

    out = {
        "active_department": active_dept,
        "department_result": None if is_complete else result,
        "final_response": final_resp,
        "escalation": escalation,
        "handled_by": "maintenance",
    }
    if record and user_profile.get("status") != "known":
        # P11-1: emergency first, identity after -- linked to the report when given.
        from app import identity
        out["final_response"] = f"{final_resp}\n\n{identity.EMERGENCY_IDENTITY_ASK}"
        out["pending_identity"] = {"after_emergency": True, "asked": True, "department": None}
    return out



async def run_ticket_status(state: PipelineState, config: RunnableConfig) -> Dict[str, Any]:
    """Step 8: answer "any update on my request?" from the tenant's own tickets."""
    import json as _json
    from app.constants import ticket_id_in
    from app.core_workflows.maintenance.mcp_client import mcp_client
    from app.core_workflows.maintenance.replies import ticket_status_reply

    request = state["request"]
    profile = state.get("user_profile") or {}
    tenant_id = profile.get("user_id")
    asked_for = ticket_id_in(request.raw_text)
    from app.account_status import UNKNOWN_SENDER_REPLY, overall_status_reply, wants_overall_status
    if wants_overall_status(request.raw_text):
        reply = (await overall_status_reply(tenant_id, profile.get("name")) if tenant_id and profile.get("status") == "known"
                 else UNKNOWN_SENDER_REPLY)
        return {"active_department": None, "department_result": None, "final_response": reply,
                "escalation": None, "handled_by": "account_status"}
    try:
        raw = await mcp_client.call_tool("get_ticket_status", {"tenant_id": tenant_id, "ticket_id": asked_for or ""})
        data = _json.loads(raw) if raw else {}
        if data.get("status") != "success":
            raise RuntimeError(data.get("message") or "no result")
        reply = ticket_status_reply(data.get("tickets") or [], asked_for=asked_for, name=profile.get("name"))
    except Exception as e:
        logger.error(f"run_ticket_status failed: {e}")
        reply = ("I couldn't look up your maintenance requests just now. Please try again in a few minutes, "
                 "or tell me if anything is urgent.")
    return {"active_department": None, "department_result": None, "final_response": reply,
            "escalation": None, "handled_by": "ticket_status"}


FAQ_UNAVAILABLE_REPLY = (
    "Thanks for your question. I can't look that up right now, so I've passed it to a member "
    "of our property team, who will reply to you shortly."
)


# Every key of the FAQ subgraph that belongs to one turn. The subgraph shares the
# pipeline's checkpointer, so a key left out here would come back from the
# previous turn (e.g. an old answer appended to a property search reply).
FAQ_TURN_RESET = {
    "rag_context": [], "confidence_score": None, "knowledge_answer": None, "escalate": False,
    "escalation_reason": None, "coverage": None, "not_covered": None, "sources": [],
    "property_filters": {}, "missing_property_fields": [], "mcp_results": None, "recommendation_text": None,
    "clarify_question": None, "final_response": None, "intent": None, "previous_question": None,
    "continuing_search": False, "pending_field": None, "available_cities": [],
}
FOLLOW_UP_WORDS = 8
SEARCH_MEMORY_HOURS = 12  # an unfinished property search is picked up again within this time (N1)


def carried_search(state: PipelineState) -> Optional[Dict[str, Any]]:
    """The property search from the previous FAQ turn(s), if recent (N1, P6-6)."""
    prev = state.get("department_result") or {}
    ps = prev.get("property_search") if prev.get("faq_turn") else None
    if not ps or not ps.get("filters"):
        return None
    try:
        at = datetime.fromisoformat(ps.get("at"))
        if datetime.now(timezone.utc) - at > timedelta(hours=SEARCH_MEMORY_HOURS):
            return None
    except (TypeError, ValueError):
        return None
    return ps


def search_inputs(state: PipelineState) -> Dict[str, Any]:
    ps = carried_search(state)
    if not ps:
        return {}
    out: Dict[str, Any] = {"property_filters": dict(ps["filters"])}
    if ps.get("open") and state.get("active_department") == "faq":
        out.update(continuing_search=True, pending_field=ps.get("pending"))
    return out


def next_search(state: PipelineState, result: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """What to remember about the property search after this turn."""
    now = datetime.now(timezone.utc).isoformat()
    if result.get("intent") in ("PROPERTY", "MIXED") and result.get("property_filters"):
        missing = result.get("missing_property_fields") or []
        return {"filters": result["property_filters"], "open": bool(missing),
                "pending": result.get("pending_field") if missing else None,
                "question": result.get("clarify_question") if missing else None, "at": now}
    ps = carried_search(state)
    return {**ps, "at": now} if ps and ps.get("open") and state.get("active_department") == "faq" else ps


async def faq_context(state: PipelineState) -> Dict[str, Any]:
    """The asking tenant's company (their own knowledge base) and its currency."""
    from app.knowledge import store
    request = state["request"]
    company_id = await store.resolve_company(state.get("user_profile"), request.channel_metadata)
    name, currency = None, None
    try:
        from app.core_workflows.rent_reminder import ledger
        import psycopg as _pg
        from psycopg.rows import dict_row as _dr
        async with await _pg.AsyncConnection.connect(ledger._url(), row_factory=_dr) as conn:
            row = await (await conn.execute("SELECT name, currency FROM companies WHERE company_id = %s",
                                            (company_id,))).fetchone()
        if row:
            name, currency = row["name"], row["currency"]
    except Exception as e:
        logger.warning("company details for %s unavailable: %s", company_id, e)
    return {"company_id": company_id, "company_name": name, "currency": currency}


def faq_previous_question(state: PipelineState, text: str) -> Optional[str]:
    """A short follow-up ("and for cats?") right after an FAQ answer is read with that question."""
    prev = state.get("department_result") or {}
    if prev.get("faq_turn") and prev.get("user_query") and len(text.split()) <= FOLLOW_UP_WORDS:
        return prev["user_query"]
    return None


# P11-12: a real question the documents don't cover gets one request to rephrase;
# only a second miss goes to staff. No documents at all -> straight to staff
# (rephrasing can't help).
REPHRASE_COVERAGE = ("not_found", "none", "no_documents")
# Answer rule (P11-26): a question the company's policies don't answer gets an honest
# "not found" and an OFFER to ask the team; it is handed off when the tenant says yes,
# or when a rephrased question misses too. Never a guess.
REPHRASE_REPLY = ("I couldn't find that in our policy documents, so I won't guess. Could you put it another way, "
                  "or shall I ask our team for you?")
NO_DOCS_REPLY = ("I don't have our policy documents on file yet, so I can't answer that myself and I won't guess. "
                 "Shall I ask our team for you?")
ASKED_TEAM_REPLY = "OK, I've passed your question to our team. Someone will reply to you here."
DECLINED_REPLY = "No problem. Is there anything else I can help with?"
_OFFER_YES = re.compile(r"^\s*(?:yes|yeah|yea|yep|yup|ok(?:ay)?|sure|please|yes please|ok please|go ahead|"
                        r"(?:yes |please |ok )?ask (?:them|the team|your team)(?: please)?|please do|do it|haan|han|ji|"
                        r"haan ji|ha)\s*[.!]*\s*$", re.IGNORECASE)
_OFFER_NO = re.compile(r"^\s*(?:no|nope|nah|no thanks|no thank you|not now|never ?mind|it'?s fine|nahi|nahin)"
                       r"\s*[.!]*\s*$", re.IGNORECASE)


async def _answer_team_offer(state: PipelineState, prev_faq: Dict[str, Any], text: str) -> Optional[Dict[str, Any]]:
    """The tenant's answer to "shall I ask our team for you?"; None if it is something else."""
    if not prev_faq.get("rephrase_asked"):
        return None
    search = prev_faq.get("property_search")
    base = {"active_department": "faq" if (search and search.get("open")) else None, "handled_by": "faq"}
    turn = {"faq_turn": True, "rephrase_asked": False, "property_search": search}
    if _OFFER_NO.match(text or ""):
        return {**base, "department_result": turn, "final_response": DECLINED_REPLY, "escalation": None}
    if not _OFFER_YES.match(text or ""):
        return None
    ctx = await faq_context(state)
    company = ctx.get("company_name") or ctx.get("company_id")
    asked = prev_faq.get("user_query") or text
    return {**base, "department_result": {**turn, "user_query": asked, "escalate": True},
            "final_response": ASKED_TEAM_REPLY,
            "escalation": make_escalation(
                FAQ_HANDOFF, f"Question for {company} not answered from the policy documents "
                             f"(tenant asked for the team): {asked}",
                department="faq", details={"company_id": ctx.get("company_id"), "coverage": prev_faq.get("coverage"),
                                           "earlier_question": asked})}


async def run_faq(state: PipelineState, config: RunnableConfig) -> Dict[str, Any]:
    request = state["request"]
    prev_faq = state.get("department_result") or {}
    offer = await _answer_team_offer(state, prev_faq, request.raw_text)
    if offer is not None:
        return offer
    from app.core_workflows.faq.topic_only import open_question, topic_only
    topic = topic_only(request.raw_text)
    if topic is not None:
        # "I have some questions about policy": nothing to search; ask what it is.
        search = prev_faq.get("property_search") if prev_faq.get("faq_turn") else None
        return {
            "active_department": "faq" if (search and search.get("open")) else None,
            "department_result": {"faq_turn": True, "awaiting_question": True, "topic": topic,
                                  "property_search": search},
            "final_response": open_question(topic),
            "escalation": None,
            "handled_by": "faq",
        }
    try:
        sub_graph = await _get_faq_graph()
        ctx = await faq_context(state)
        sub_input = {
            **FAQ_TURN_RESET,
            "messages": [HumanMessage(content=request.raw_text)],
            "user_id": request.user_id,
            "session_id": request.channel_metadata.get("session_id", request.user_id),
            "user_query": request.raw_text,
            "previous_question": faq_previous_question(state, request.raw_text),
            **ctx,
            **search_inputs(state),
        }
        result = await sub_graph.ainvoke(sub_input, config)
    except Exception as e:
        # The FAQ depends on outside services (embeddings, vector index, LLM).
        # If one is down or not configured, answer gracefully and hand off (H7).
        logger.error("FAQ workflow failed: %s", e, exc_info=True)
        return {
            "active_department": None,
            "department_result": None,
            "final_response": FAQ_UNAVAILABLE_REPLY,
            "handled_by": "faq",
            "escalation": make_escalation(
                FAQ_HANDOFF, f"FAQ unavailable, question not answered: {request.raw_text}",
                department="faq", details={"error_type": type(e).__name__},
            ),
        }

    final_response = result.get("final_response") or "Let me get back to you on that shortly."
    escalation = None
    rephrase_asked = False
    earlier_question = prev_faq.get("user_query") if prev_faq.get("rephrase_asked") else None
    if result.get("escalate") and result.get("coverage") in REPHRASE_COVERAGE and not earlier_question:
        # first miss on a real question: say so, and offer the team (or a rephrase)
        final_response = NO_DOCS_REPLY if result.get("coverage") == "no_documents" else REPHRASE_REPLY
        rephrase_asked = True
    elif result.get("escalate"):
        company = ctx.get("company_name") or ctx.get("company_id")
        why = {"no_documents": "no policy documents on file", "not_found": "nothing relevant in the documents",
               "none": "the documents don't answer it", "partial": "only partly answered by the documents",
               "search_failed": "the listings search failed"}.get(
            result.get("coverage"), "not answered from the documents")
        chunks = result.get("rag_context") or []
        closest = (f"{chunks[0]['source']}" + (f" / {chunks[0]['section']}" if chunks[0].get("section") else "")
                   + f" (score {chunks[0]['score']:.2f})") if chunks else None
        asked = (f"{request.raw_text} (asked first as: {earlier_question})" if earlier_question
                 else request.raw_text)
        escalation = make_escalation(
            FAQ_HANDOFF, f"Question for {company} not answered by the assistant ({why}): {asked}",
            department="faq",
            details={"company_id": ctx.get("company_id"), "coverage": result.get("coverage"),
                     "closest_document": closest, "not_covered": result.get("not_covered"),
                     "earlier_question": earlier_question},
        )
    search = next_search(state, result)
    search_open = bool(search and search.get("open"))
    if search_open and result.get("intent") not in ("PROPERTY", "MIXED") and search.get("question"):
        # a side question mid-search: answer it, then pick the search up again
        final_response = f"{final_response}\n\nBack to your property search: {search['question']}"
    return {
        "active_department": "faq" if (search_open or rephrase_asked) else None,  # the answer to the offer comes back here
        "department_result": {
            "faq_turn": True, "user_query": request.raw_text, "company_id": ctx.get("company_id"),
            "intent": result.get("intent"), "coverage": result.get("coverage"),
            "escalate": bool(escalation), "rephrase_asked": rephrase_asked,
            "sources": result.get("sources") or [], "property_search": search,
        },
        "final_response": final_response,
        "escalation": escalation,
        "handled_by": "faq",
    }


# Renewal slots worth carrying across turns. Deliberately excludes
# tenant_response (must always be the NEW message -- intent_classification_node
# prefers it over messages[-1]), final_response, is_complete and logs.
_RENEWAL_CARRY_KEYS = [
    "tenant_id", "property_id", "lease_id", "unit_id",
    "tenant_name", "tenant_contact", "property_address",
    "lease_start_date", "lease_end_date", "days_to_expiry", "expiry_stage",
    "monthly_rent", "offered_rent", "proposed_rent",
    "renewal_term_months", "requested_term_months",
    "renewal_status", "renewal_intent",
    "reminder_count", "last_reminder_at", "last_reminder_type",
    "manager_notification_id", "escalation_id", "clarification_count",
    "required_documents", "received_documents", "missing_documents", "document_status",
]

# Per-turn subgraph inputs that must never come from the checkpoint.
_RENEWAL_TURN_KEYS = [
    "action", "manager_action", "manager_notes", "escalation_required",
    "notification_status", "manager_notification_status", "intent_confidence", "intent_reasoning",
    "clarification_question", "document_request_message", "tenant_decision", "workflow_error",
    "intent_id",
]

RENEWAL_HANDOFF_REPLIES = {
    "unknown_sender": (
        "I couldn't match this number to a tenant account, so I can't look up your lease here. "
        "I've passed your message to a member of our property team, who will contact you."
    ),
    "no_lease": (
        "I couldn't find an active lease for you in our records, so I can't start a renewal here. "
        "I've passed your request to a member of our property team, who will contact you."
    ),
    "lease_unavailable": (
        "I can't look up your lease right now, so I've passed your renewal message to a member of "
        "our property team, who will contact you."
    ),
    "not_recorded": (
        "I couldn't record your renewal request automatically, so I've passed it to a member of our "
        "property team, who will contact you directly."
    ),
    "still_unclear": (
        "Sorry, I still couldn't tell whether you'd like to renew. I've asked a member of our property "
        "team to contact you to talk it through."
    ),
}


def _renewal_outcome(result: Dict[str, Any]) -> tuple[str, Optional[str]]:
    """(reply, handoff_key). The reply only states what really happened (P4-2):
    "your property manager has been notified" only when a manager_notifications
    row was created; anything that wasn't recorded is handed to a person."""
    from app.core_workflows.rent_renewal.lease_context import nice_date

    status = result.get("renewal_status")
    name = (result.get("tenant_name") or "").split(" ")[0] or "there"
    address = result.get("property_address") or "your home"
    ends = nice_date(result.get("lease_end_date"))

    if status == "PENDING_MANAGER_REVIEW" and result.get("manager_notification_id"):
        if result.get("manager_notification_status") == "UPDATED":
            return (f"Thanks, {name}. I've added this to your open renewal request for {address}, and your "
                    "property manager has been notified. They'll reply to you here."), None
        if result.get("renewal_intent") == "NEGOTIATION":
            return (f"Thanks, {name}. I've recorded that you'd like to discuss the renewal terms for "
                    f"{address}, and your property manager has been notified. They'll review your request "
                    f"and reply to you here. Your current lease and rent stay as they are until then "
                    f"(the lease ends on {ends})."), None
        return (f"Thanks, {name}. I've recorded that you'd like to renew your lease for {address} "
                f"(it ends on {ends}), and your property manager has been notified. They'll review it and "
                "get back to you here with the renewal terms."), None
    if status in ("PENDING_MANAGER_REVIEW", "MANAGER_NOTIFICATION_FAILED"):
        return RENEWAL_HANDOFF_REPLIES["not_recorded"], "not_recorded"
    if status in ("TENANT_DECLINED", "EARLY_INTEREST"):
        if not result.get("intent_id"):
            return RENEWAL_HANDOFF_REPLIES["not_recorded"], "not_recorded"
        return result.get("final_response") or "", None
    if result.get("final_response"):
        return result["final_response"], None
    return RENEWAL_HANDOFF_REPLIES["not_recorded"], "not_recorded"


def _renewal_handoff(key: str, request, sub_input: Dict[str, Any], extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    summary = {
        "unknown_sender": "Renewal message from a sender not matched to a tenant",
        "no_lease": "Renewal request from a tenant with no active lease on file",
        "lease_unavailable": "Renewal message received but the lease could not be read",
        "not_recorded": "Renewal request could not be recorded automatically",
        "still_unclear": "Tenant's renewal answer still unclear after a clarification question",
    }[key]
    details = {"handoff": key, "lease_id": sub_input.get("lease_id"), "property_id": sub_input.get("property_id"),
               "renewal_intent": (extra or {}).get("renewal_intent"), **(extra or {})}
    return {
        "active_department": None,
        "department_result": None,
        "final_response": RENEWAL_HANDOFF_REPLIES[key],
        "handled_by": "rent_renewal",
        "escalation": make_escalation(RENEWAL_HANDOFF, f"{summary}: {request.raw_text}",
                                      department="rent_renewal", details=details),
    }


async def run_rent_renewal(state: PipelineState, config: RunnableConfig) -> Dict[str, Any]:
    request = state["request"]
    sub_graph = await _get_rent_renewal_graph()

    # Only resume from department_result if it was produced by a renewal turn
    # (other departments also write department_result).
    prev = state.get("department_result") or {}
    if prev.get("_department") != "rent_renewal":
        prev = {}

    current_human = HumanMessage(content=request.raw_text)
    sub_input: Dict[str, Any] = {
        "messages": list(prev.get("messages") or []) + [current_human],
        "user_id": request.user_id,
        "tenant_response": request.raw_text,
        # Per-turn outputs: reset explicitly, because the checkpointed subgraph
        # would otherwise keep the previous turn's values (e.g. a stale
        # clarification reply leaking into a YES turn).
        "final_response": None,
        "is_complete": False,
        "logs": [],
    }
    # The subgraph is checkpointed on this conversation's thread: every slot is
    # set explicitly (carried value or None), so nothing from an earlier, finished
    # renewal conversation (an old notification id, a stale status) leaks in.
    for key in _RENEWAL_CARRY_KEYS + _RENEWAL_TURN_KEYS:
        sub_input[key] = prev.get(key) if key in _RENEWAL_CARRY_KEYS else None

    sub_input["request_channel"] = getattr(request, "channel", None)
    sub_input["request_contact"] = request.user_id

    user_profile = state.get("user_profile") or {}
    if user_profile.get("status") == "known":
        for key, profile_key in (("tenant_id", "user_id"), ("tenant_name", "name"), ("unit_id", "unit_id")):
            if not sub_input.get(key) and user_profile.get(profile_key):
                sub_input[key] = user_profile[profile_key]

    # P4-1 (H4): the tenant's lease from Neon, so the intent and the manager's
    # review task can actually be written.
    lease_error = None
    if sub_input.get("tenant_id") and not sub_input.get("lease_id"):
        try:
            lease = await load_active_lease(sub_input["tenant_id"])
        except Exception as e:
            logger.error("Could not load the lease for tenant %s: %s", sub_input["tenant_id"], e)
            lease, lease_error = None, str(e)
        if lease:
            sub_input.update({k: v for k, v in lease.items() if v is not None})

    # P4-2: nothing can be recorded without a tenant and a lease -- say so and hand off.
    if user_profile.get("status") != "known" or not sub_input.get("tenant_id"):
        return _renewal_handoff("unknown_sender", request, sub_input)
    if lease_error:
        return _renewal_handoff("lease_unavailable", request, sub_input, {"error": lease_error[:200]})
    if not sub_input.get("lease_id"):
        return _renewal_handoff("no_lease", request, sub_input)

    result = await sub_graph.ainvoke(sub_input, config)

    if result.get("renewal_status") == "CLARIFICATION_REQUIRED":
        count = int(prev.get("clarification_count") or 0) + 1
        if count >= 2:
            return _renewal_handoff("still_unclear", request, sub_input, {"renewal_intent": "UNCLEAR"})
        result = {**result, "clarification_count": count}

    reply, handoff = _renewal_outcome(result)
    if handoff:
        return _renewal_handoff(handoff, request, sub_input,
                                {"renewal_intent": result.get("renewal_intent"),
                                 "renewal_status": result.get("renewal_status")})

    is_complete = result.get("is_complete", True)
    department_result = {**result, "messages": sub_input["messages"], "_department": "rent_renewal"}
    return {
        "active_department": None if is_complete else "rent_renewal",
        "department_result": None if is_complete else department_result,
        "final_response": reply,
        "handled_by": "rent_renewal",
    }


UNKNOWN_RENT_SENDER_REPLY = (
    "I couldn't find a rent account linked to this number. Please share your full name "
    "and unit number so our team can check your rent status."
)


async def run_rent_reminder(state: PipelineState, config: RunnableConfig) -> Dict[str, Any]:
    """P5-5: rent questions, payment claims and payment promises, from the Neon
    ledger (app/core_workflows/rent_reminder/conversation.py)."""
    from app.core_workflows.rent_reminder import conversation as rent_conversation

    request = state["request"]
    profile = state.get("user_profile") or {}
    base = {"active_department": None, "department_result": None, "handled_by": "rent_reminder"}
    if profile.get("status") != "known" or not profile.get("user_id"):
        return {**base, "final_response": UNKNOWN_RENT_SENDER_REPLY}

    out = await rent_conversation.answer(profile, request.raw_text, request.channel, request.user_id)
    result = {**base, "final_response": out["reply"]}
    if out.get("handoff"):
        summary = {"no_lease": "Rent message from a tenant with no active lease on file",
                   "unavailable": "Rent message received but the rent account could not be read"}[out["handoff"]]
        result["escalation"] = make_escalation(RENT_HANDOFF, f"{summary}: {request.raw_text}",
                                               department="rent_reminder", details={"handoff": out["handoff"]})
    return result



def fallback_node(state: PipelineState) -> Dict[str, Any]:
    """Catches leasing / general / anything with no built department yet.

    Smart guest-user handling: if the user's contact is not in our database
    (status = 'unknown'), we ask them to self-identify (name + unit / ID)
    instead of giving a generic 'team member will follow up' message.
    This turns a dead-end into a productive conversation.
    """
    user_profile = state.get("user_profile") or {}
    is_unknown = user_profile.get("status") == "unknown"
    intent = state.get("intent", "general")
    response = state.get("response")
    action = response.action_taken if response else None
    raw_text = state["request"].raw_text if state.get("request") else ""

    # Explicit hand-offs: the reply promises a person, so record an escalation.
    if action == "human_escalation":
        return {
            "active_department": None,
            "final_response": response.response_message,
            "handled_by": "fallback",
            "escalation": make_escalation(TENANT_REQUESTED_HUMAN,
                                          f"Asked to speak to a person: {raw_text}"),
        }
    if action == "needs_human_review" and state.get("error") == "classification_failed":
        return {
            "active_department": None,
            "final_response": response.response_message,
            "handled_by": "fallback",
            "escalation": make_escalation(WORKFLOW_ERROR,
                                          f"Message could not be classified: {raw_text}"),
        }

    if is_unknown and action == "general_inquiry" and response is not None:
        msg = response.response_message   # P11-3: the persona greeting from the rules engine
    elif is_unknown:
        # P11-1: a guest is not asked who they are up front; the identity gate asks
        # only when a workflow needs it, and says why.
        msg = (
            "Hi, thanks for getting in touch! How can I help? I can answer questions about our homes "
            "and policies, and if you're one of our tenants I can help with repairs, rent or your lease."
        )
    else:
        msg = (
            response.response_message
            if response
            else "Thanks for reaching out -- a member of our team will follow up shortly."
        )
    return {"active_department": None, "final_response": msg, "handled_by": "fallback"}
