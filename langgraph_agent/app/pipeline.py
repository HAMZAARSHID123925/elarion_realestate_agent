"""
The master Elarion pipeline -- the missing piece that turns three
independently-tested graphs (Workflow 1, the Layer 2 orchestrator, and the
Layer 3 maintenance/FAQ subgraphs) into one production system.

Structure, per LangGraph's subgraph guidance:
  - orchestrator_graph is added DIRECTLY as a node (`add_node("orchestrator",
    orchestrator_graph)`) because PipelineState is a superset of
    OrchestratorState -- LangGraph maps the shared keys automatically on entry
    and merges them back on exit. No wrapper needed.
  - maintenance / faq / property_search are invoked through thin wrapper nodes
    (app/department_nodes.py) instead, because their state schemas are
    deliberately isolated and share no keys with PipelineState.
  - department_router uses Command(goto=...) to pick the destination in one
    step -- the idiomatic LangGraph pattern for supervisor/dispatcher nodes.
  - The whole graph is compiled with ONE persistent checkpointer
    (app/checkpointer.py). This is what makes maintenance's human_approval_node
    interrupt() survive a process restart instead of losing the paused ticket.

handle_request() is the single production entry point every channel adapter
should call -- VAPI today, WhatsApp/Email/SMS later. Nothing about this file
needs to change when a new channel is added; only a new adapter that also
calls handle_request() is needed.
"""
import re
import uuid
import logging
from dataclasses import dataclass

from app.constants import is_emergency_text, wants_human, wants_overall_status, wants_ticket_status
from typing import Dict, Any, Optional

from langchain_core.runnables import RunnableConfig
from langgraph.graph import StateGraph, START, END
from langgraph.types import Command

from app.pipeline_state import PipelineState
from app.orchestrator.graph import orchestrator_graph
from app.orchestrator.schemas import UnifiedRequest
from app.checkpointer import get_checkpointer
from app.utils.conversation import conversation_id_for
from app.documents_guard import document_guard_result
from app.topic_switch import (CLOSE_REPLY, CONTINUE_REPLY, EXPIRED_DRAFT_PROMPT, KEEP_REPLY, NEW_REPLY, PARKED_NOTE,
                              RESUMABLE, classify_against_workflow, draft_choice, draft_expired, issue_phrase,
                              keep_choice, request_summary)
from app.escalations import raise_escalation, is_emergency, make_escalation, WORKFLOW_ERROR
from app.identity_gate import identity_gate
from app.department_nodes import (
    run_ticket_status,
    department_router,
    run_maintenance,
    run_faq,
    run_rent_renewal,
    run_rent_reminder,
    fallback_node,
)

logger = logging.getLogger(__name__)


def clean_thinking_tags(text: str) -> str:
    """Strips <think>...</think> chain-of-thought blocks emitted by reasoning models (e.g. Qwen 3.6)."""
    if not text:
        return ""
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL | re.IGNORECASE)
    return cleaned.strip()


def compose_response(state: PipelineState) -> Dict[str, Any]:
    """Last stop before handing control back to the channel adapter --
    normalizes whichever department ran into a single response string."""
    raw = clean_thinking_tags(state.get("final_response") or "I'm sorry, I couldn't process that. Could you try again?")
    prefix = state.get("reply_prefix")  # P11-1: "Thanks, Sarah. " after a verified claim
    if prefix and not raw.lower().startswith(("thanks", "thank you")):
        raw = prefix + raw
    return {"final_response": raw, "reply_prefix": None}


def entry_router(state: PipelineState) -> str:
    """
    Routes active department workflows (e.g. maintenance slot-filling) directly back to 
    the active department so short follow-up answers (names, units, yes/no) aren't misclassified 
    by Layer 2, while allowing clear emergencies or FAQ switches to route back to the Orchestrator.
    """
    # P11-1: the answer to "your full name and unit number?" goes to the identity gate
    # (an emergency never waits for it).
    pending = state.get("pending_identity") or {}
    locked = (state.get("user_profile") or {}).get("identity_locked")
    if pending.get("asked") or locked:   # a locked sender re-sending details gets the locked reply again
        from app.identity import looks_like_claim
        req = state.get("request")
        text = req.raw_text if req else ""
        if not is_emergency_text(text) and looks_like_claim(text):
            return "identity_gate"

    active = state.get("active_department")
    if active in ["maintenance", "rent_renewal", "faq"]:  # faq = an unfinished property search (N1)
        request = state.get("request")
        raw_text = (request.raw_text if request else "").lower().strip()
        
        # Check if the user is raising an emergency or asking an explicit FAQ question
        # NOTE: Do NOT use single word "pet" here -- maintenance slot collection explicitly
        # asks "Are there any pets?", so "no pets" / "have a pet" would falsely trigger an FAQ switch.
        faq_keywords = ["pet policy", "pet fee", "office hours", "rent payment", "deposit refund", "building rules", "billing inquiry", "how do i pay"]
        # Emergency phrases: shared English + Roman Urdu + Urdu list (app/constants.py)
        
        is_faq_switch = active != "faq" and any(kw in raw_text for kw in faq_keywords)
        is_emergency_switch = is_emergency_text(raw_text)
        is_handoff_switch = wants_human(raw_text)
        # "any update?" mid-renewal is about the renewal; mid-maintenance it's a ticket lookup
        is_status_switch = (active == "maintenance" and wants_ticket_status(raw_text)) or wants_overall_status(raw_text)

        if not (is_faq_switch or is_emergency_switch or is_handoff_switch or is_status_switch):
            logger.info(f"entry_router: Resuming active workflow for department: {active}")
            return active
            
    return "orchestrator"



def build_pipeline_graph() -> StateGraph:
    workflow = StateGraph(PipelineState)

    workflow.add_node("orchestrator", orchestrator_graph)
    workflow.add_node("department_router", department_router)
    workflow.add_node("maintenance", run_maintenance)
    workflow.add_node("faq", run_faq)
    workflow.add_node("rent_renewal", run_rent_renewal)
    workflow.add_node("rent_reminder", run_rent_reminder)
    workflow.add_node("ticket_status", run_ticket_status)
    workflow.add_node("fallback", fallback_node)
    workflow.add_node("identity_gate", identity_gate)
    workflow.add_node("compose_response", compose_response)

    workflow.add_conditional_edges(
        START,
        entry_router,
        {
            "orchestrator": "orchestrator",
            "maintenance": "maintenance",
            "faq": "faq",
            "rent_renewal": "rent_renewal",
            "identity_gate": "identity_gate",
        }
    )
    workflow.add_edge("orchestrator", "department_router")
    # department_router returns Command(goto=...) at runtime -- its possible
    # destinations are declared via the Command[Literal[...]] return type in
    # department_nodes.py, so no add_conditional_edges mapping is needed here.
    workflow.add_edge("maintenance", "compose_response")
    workflow.add_edge("faq", "compose_response")
    workflow.add_edge("rent_renewal", "compose_response")
    workflow.add_edge("rent_reminder", "compose_response")
    workflow.add_edge("ticket_status", "compose_response")
    workflow.add_edge("fallback", "compose_response")
    workflow.add_edge("compose_response", END)

    return workflow


_compiled_graph = None


async def get_pipeline_graph():
    """Compiles the master graph once per process, wired to the shared
    persistent checkpointer."""
    global _compiled_graph
    if _compiled_graph is None:
        checkpointer = await get_checkpointer()
        _compiled_graph = build_pipeline_graph().compile(checkpointer=checkpointer)
        logger.info("Master pipeline graph compiled")
    return _compiled_graph


def thread_config(channel: str, user_id: str, thread_key: Optional[str] = None) -> RunnableConfig:
    # thread_key overrides user_id as the thread key when the channel has its
    # own session id (VAPI: one thread per call, user_id = caller's number).
    return {"configurable": {"thread_id": f"{channel}:{thread_key or user_id}"}}


# What the tenant hears when a department fails (H7). It promises a person, so
# a WORKFLOW_ERROR escalation is always raised with it.
SAFE_ERROR_REPLY = (
    "I'm sorry, I couldn't complete that just now. I've passed your message to a member "
    "of our property team, who will get back to you shortly. If this is an emergency, "
    "please call your property manager directly."
)


async def _state_after_failure(channel: str, user_id: str, thread_key: Optional[str]) -> Dict[str, Any]:
    """Best effort: what the pipeline had worked out (identity, intent) before it failed."""
    try:
        graph = await get_pipeline_graph()
        snapshot = await graph.aget_state(thread_config(channel, user_id, thread_key))
        return dict(snapshot.values or {})
    except Exception:
        return {}


async def invoke_pipeline(
    channel: str,
    user_id: str,
    raw_text: str,
    channel_metadata: Optional[Dict[str, Any]] = None,
    thread_key: Optional[str] = None,
) -> tuple[Dict[str, Any], RunnableConfig]:
    graph = await get_pipeline_graph()
    request = UnifiedRequest(
        channel=channel,
        user_id=user_id,
        raw_text=raw_text,
        channel_metadata=channel_metadata or {},
    )
    # thread_id keys the whole conversation (across Layer 2 AND whichever
    # department subgraph runs) to this specific person on this specific
    # channel -- this is what "continuing a conversation" means to the
    # checkpointer.
    config = thread_config(channel, user_id, thread_key)
    turn_input = {"request": request, "escalation": None, "handled_by": None}

    # N3: a new message must never restart a thread that is paused for a vendor
    # approval -- a fresh run on that thread drops the pending interrupt, the
    # approval vanishes from the queue and the tenant is asked the same
    # questions again. Emergencies and "any update?" are single-turn paths, so
    # they run on a one-off side thread; anything else gets a holding reply.
    # P4-8: attachments and "I've sent my documents" get an honest fixed reply:
    # nothing can be received yet. The thread's workflow state is not touched;
    # the known profile is kept so the transcript names the tenant.
    guarded = document_guard_result(raw_text, channel_metadata)
    if guarded is not None:
        try:
            values = (await graph.aget_state(config)).values or {}
        except Exception:
            values = {}
        return {**guarded, "user_profile": values.get("user_profile")}, config

    pending = await pending_vendor_approval(graph, config)
    if pending is not None:
        if is_emergency_text(raw_text) or wants_ticket_status(raw_text) or wants_overall_status(raw_text):
            side = {"configurable": {"thread_id": f"{config['configurable']['thread_id']}:while-paused:{uuid.uuid4().hex[:8]}"}}
            result = await graph.ainvoke(turn_input, side)
            return result, side
        return held_for_approval_result(pending), config

    # P4-12: an open workflow is left when the tenant clearly changes topic, and
    # an expired maintenance draft is not resumed without asking.
    turn_input, note, early = await open_workflow_check(graph, config, raw_text, turn_input)
    if early is not None:
        return early, config

    # escalation is per turn: reset it so a checkpointed value from an earlier
    # turn is never raised again.
    result = await graph.ainvoke(turn_input, config)
    if note and result.get("final_response") and "__interrupt__" not in result:
        result["final_response"] = result["final_response"] + note
    return result, config


def _early(values: Dict[str, Any], reply: str, active: Optional[str], handled_by: str) -> Dict[str, Any]:
    return {"final_response": reply, "user_profile": values.get("user_profile"), "intent": values.get("intent"),
            "active_department": active, "handled_by": handled_by, "escalation": None}


async def open_workflow_check(graph, config: RunnableConfig, raw_text: str, turn_input: Dict[str, Any]):
    """Returns (turn_input, note to append, early result or None). See app/topic_switch.py.

    Order (P11-19/P11-20): a parked request's keep/close answer; the answer to
    "is that still an issue?"; then staleness (2 h of silence) BEFORE the topic
    check, so a stale workflow never consumes a new message; then the topic check.
    A real reported issue is never closed by a topic change: it is parked and
    the tenant is asked whether to keep it."""
    try:
        snapshot = await graph.aget_state(config)
    except Exception as e:
        logger.warning("Could not read thread state for the topic check: %s", e)
        return turn_input, None, None
    values = snapshot.values or {}
    active = values.get("active_department")
    parked = values.get("parked_request")

    if parked and not is_emergency_text(raw_text):
        asked = bool(parked.get("asked"))  # a bare yes/no counts only on the turn right after the question
        choice = keep_choice(raw_text, asked)
        if choice == "keep":
            await graph.aupdate_state(config, {"active_department": parked.get("department"),
                                               "department_result": parked.get("result"), "parked_request": None,
                                               "draft_prompt_pending": False}, as_node="compose_response")
            reply = KEEP_REPLY.format(what=parked.get("summary"), question=parked.get("question") or "").strip()
            return turn_input, None, _early(values, reply, parked.get("department"), parked.get("department"))
        if choice == "close":
            await graph.aupdate_state(config, {"parked_request": None}, as_node="compose_response")
            logger.info("topic check: parked %s closed by the tenant", parked.get("summary"))
            return turn_input, None, _early(values, CLOSE_REPLY.format(what=parked.get("summary")), active, "topic_switch")
        if asked:
            turn_input = {**turn_input, "parked_request": {**parked, "asked": False}}

    if active not in RESUMABLE:
        return turn_input, None, None
    leave = {"active_department": None, "department_result": None, "draft_prompt_pending": False}

    def park(note_wanted: bool):
        """Leave the workflow; keep a real maintenance issue as parked_request."""
        summary = request_summary(values.get("department_result")) if active == "maintenance" else None
        if not summary:
            return {**turn_input, **leave}, None
        kept = {"department": active, "result": values.get("department_result"), "summary": summary,
                "question": values.get("final_response"), "asked": note_wanted}
        logger.info("topic check: %s parked (not closed)", summary)
        return {**turn_input, **leave, "parked_request": kept}, (PARKED_NOTE.format(what=summary) if note_wanted else None)

    if values.get("draft_prompt_pending"):
        choice = None if is_emergency_text(raw_text) else draft_choice(raw_text)
        if choice == "continue":
            await graph.aupdate_state(config, {"draft_prompt_pending": False}, as_node="compose_response")
            question = _last_workflow_question(values)
            return turn_input, None, _early(values, CONTINUE_REPLY.format(question=question).strip(), active, active)
        if choice == "new":
            await graph.aupdate_state(config, leave, as_node="compose_response")
            return turn_input, None, _early(values, NEW_REPLY, None, "topic_switch")
        logger.info("topic check: stale %s set aside; handling the message as new", active)
        nxt, note = park(note_wanted=True)
        return nxt, note, None

    stale = draft_expired(active, getattr(snapshot, "created_at", None))
    decision = await classify_against_workflow(active, values.get("final_response"), raw_text)
    if decision.switch:
        logger.info("topic check: leaving %s for %s (%s)%s", active, decision.topic, decision.why, " [stale]" if stale else "")
        nxt, note = park(note_wanted=decision.topic not in ("emergency", "handoff"))
        return nxt, note, None

    if stale:
        if active != "maintenance" or not request_summary(values.get("department_result")):
            logger.info("topic check: stale %s dropped (nothing reported); handling the message as new", active)
            return {**turn_input, **leave}, None, None
        await graph.aupdate_state(config, {"draft_prompt_pending": True}, as_node="compose_response")
        when = _ago(getattr(snapshot, "created_at", None))
        reply = EXPIRED_DRAFT_PROMPT.format(what=issue_phrase(values.get("department_result")), when=when)
        return turn_input, None, _early(values, reply, active, "topic_switch")
    return turn_input, None, None


def _last_workflow_question(values: Dict[str, Any]) -> str:
    return values.get("final_response") or ""


def _ago(created_at) -> str:
    """"16 hours ago" / "yesterday" / "on 12 Dec" for the stale-request prompt."""
    from datetime import datetime, timezone
    try:
        at = datetime.fromisoformat(str(created_at).replace("Z", "+00:00"))
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
        hours = (datetime.now(timezone.utc) - at).total_seconds() / 3600
    except Exception:
        return "earlier"
    if hours < 24:
        return f"{max(int(hours), 2)} hours ago"
    if hours < 48:
        return "yesterday"
    return f"on {at.day} {at.strftime('%b')}"


HELD_FOR_APPROVAL_REPLY = (
    "Thanks. Your request{ticket} is with our maintenance coordinator, who is approving "
    "the technician now. I'll message you as soon as that's done. If anything becomes "
    "dangerous (gas, fire, flooding, sparks), tell me straight away and I'll alert the team."
)


async def pending_vendor_approval(graph, config: RunnableConfig) -> Optional[Dict[str, Any]]:
    """The thread's pending vendor-approval payload, plus its profile, or None."""
    from app.approvals import is_vendor_approval  # lazy: approvals imports this module

    try:
        snapshot = await graph.aget_state(config)
    except Exception as e:
        logger.warning("Could not read thread state before the turn: %s", e)
        return None
    for intr in getattr(snapshot, "interrupts", ()) or ():
        if is_vendor_approval(intr.value):
            values = snapshot.values or {}
            return {"value": intr.value, "user_profile": values.get("user_profile")}
    return None


def held_for_approval_result(pending: Dict[str, Any]) -> Dict[str, Any]:
    ticket_id = (pending.get("value") or {}).get("ticket_id")
    return {
        "final_response": HELD_FOR_APPROVAL_REPLY.format(ticket=f" #{ticket_id}" if ticket_id else ""),
        "user_profile": pending.get("user_profile"),
        "intent": "maintenance",
        "active_department": "maintenance",
        "handled_by": "maintenance",
        "escalation": None,
        "held_for_approval": True,
    }


async def resume_pipeline(config: RunnableConfig, resume_value: Any) -> tuple[Dict[str, Any], RunnableConfig]:
    graph = await get_pipeline_graph()
    result = await graph.ainvoke(Command(resume=resume_value), config)
    return result, config


@dataclass
class TurnResult:
    """Everything one turn produced; handle_request() returns just the reply."""
    final_response: str
    intent: Optional[str]
    department: Optional[str]           # department that handled this turn
    active_department: Optional[str]    # department that continues on the next turn, if any
    conversation_id: str
    tenant_id: Optional[str]
    escalation_id: Optional[int]
    awaiting_approval: bool
    escalation_reason: Optional[str] = None   # e.g. EMERGENCY, FAQ_HANDOFF, WORKFLOW_ERROR
    emergency: bool = False                   # an emergency escalation was raised this turn (voice may transfer)


async def handle_request(
    channel: str,
    user_id: str,
    raw_text: str,
    channel_metadata: Optional[Dict[str, Any]] = None,
    thread_key: Optional[str] = None,
) -> str:
    """
    The single production entry point for every channel adapter.
    Logs every conversation turn & system classification to PostgreSQL.
    """
    turn = await handle_request_detailed(channel, user_id, raw_text, channel_metadata, thread_key)
    return turn.final_response


async def handle_request_detailed(
    channel: str,
    user_id: str,
    raw_text: str,
    channel_metadata: Optional[Dict[str, Any]] = None,
    thread_key: Optional[str] = None,
) -> TurnResult:
    try:
        result, config = await invoke_pipeline(channel, user_id, raw_text, channel_metadata, thread_key)
    except Exception as e:
        # H7: a failing department must not lose the turn or leave the tenant
        # with a dead end -- log it, reply safely, and hand off to a person.
        logger.error("Pipeline failed for %s:%s: %s", channel, user_id, e, exc_info=True)
        known = await _state_after_failure(channel, user_id, thread_key)
        department = known.get("active_department") or known.get("intent")
        result = {
            "final_response": SAFE_ERROR_REPLY,
            "user_profile": known.get("user_profile"),
            "intent": known.get("intent"),
            "active_department": None,
            "handled_by": "error_handoff",
            "escalation": make_escalation(
                WORKFLOW_ERROR, f"The assistant failed while handling: {raw_text[:300]}",
                department=department, details={"error_type": type(e).__name__},
            ),
        }

    awaiting_approval = "__interrupt__" in result or bool(result.get("held_for_approval"))
    if "__interrupt__" in result:
        # P11-2: say what happened in plain words, with the ticket number.
        value = next((getattr(i, "value", None) for i in result.get("__interrupt__") or ()), None) or {}
        ticket = value.get("ticket_id") if isinstance(value, dict) else None
        first = None
        try:
            from app.identity import first_name
            first = first_name(result.get("user_profile"))
        except Exception:
            pass
        final_resp = (f"Thanks{', ' + first if first else ''}. I've logged this"
                      f"{' as ticket #' + ticket if ticket else ''}. Our maintenance coordinator is approving a "
                      "technician now, and I'll message you as soon as that's done.")
    else:
        final_resp = result.get("final_response") or "I'm sorry, something went wrong. Please try again."

    # P11-13: "no, I have a maintenance issue" closes what the misread previous
    # message created (a hand-off or ticket), and the reply says so in one line.
    try:
        from app import intent_correction
        if intent_correction.is_correction(raw_text):
            prof = result.get("user_profile") or {}
            closed = await intent_correction.close_misread(
                conversation_id=conversation_id_for(channel, user_id),
                current_department=result.get("handled_by"), tenant_text=raw_text,
                tenant_id=prof.get("user_id") if prof.get("status") == "known" else None)
            ack = intent_correction.acknowledgement(closed)
            if ack:
                final_resp = f"{ack} {final_resp}"
    except Exception as e:
        logger.warning("intent correction check skipped: %s", e)

    # P11-4: the voice layer rewrites the reply naturally; facts stay the template's.
    try:
        from app import voice_layer
        final_resp = await voice_layer.polish(
            final_resp, channel=channel, profile=result.get("user_profile"), channel_metadata=channel_metadata,
            department=result.get("handled_by"), escalation=result.get("escalation"))
    except Exception as e:
        logger.warning("voice layer skipped: %s", e)

    # M6: full-length deterministic id per (channel, normalized contact).
    conv_id = conversation_id_for(channel, user_id)

    # M4: the conversation carries the tenant when we know who it is.
    profile = result.get("user_profile") or {}
    known = profile.get("status") == "known"
    tenant_id = profile.get("user_id") if known else None
    contact_name = (
        (profile.get("name") if known else None)
        or (channel_metadata or {}).get("profile_name")
        or user_id
    )
    department = result.get("handled_by") or ("maintenance" if awaiting_approval else None)

    # Escalation from the department result (C4/H6): real tenant, real reason,
    # only for emergencies and explicit hand-offs -- never guessed from keywords.
    escalation = result.get("escalation")
    escalation_id = None
    if escalation:
        escalation_id = await raise_escalation(
            escalation,
            user_profile=profile,
            channel=channel,
            contact=user_id,
            conversation_id=conv_id,
            tenant_text=raw_text,
        )
        if escalation.get("merged_into") and escalation.get("reason") == "FAQ_HANDOFF":
            from app.escalations import MERGED_REPLY
            final_resp = MERGED_REPLY  # P11-24: the team already has the question
        # P11-1: an emergency from an unknown sender asks for name + unit afterwards;
        # remember the report so a verified answer is linked to it.
        pending = result.get("pending_identity") or {}
        if escalation_id and pending.get("after_emergency"):
            try:
                graph = await get_pipeline_graph()
                await graph.aupdate_state(config, {"pending_identity": {**pending, "escalation_id": escalation_id}},
                                          as_node="compose_response")
            except Exception as e:
                logger.warning("Could not keep emergency escalation #%s for the identity follow-up: %s",
                               escalation_id, e)

    # Log turn to conversation database for Dashboard UI
    try:
        from database.conversation_repository import conversation_repository

        await conversation_repository.record_turn_and_update_state(
            conversation_id=conv_id,
            contact_name=contact_name,
            channel=channel,
            tenant_text=raw_text,
            ai_response=final_resp,
            intent=result.get("intent"),
            active_department=result.get("active_department") or department,
            escalated=bool(escalation),
            emergency=is_emergency(escalation),
            tenant_id=tenant_id,
            property_id=profile.get("property_id") if known else None,
            unit_id=profile.get("unit_id") if known else None,
        )
    except Exception as e:
        logger.warning(f"Failed to log conversation turn to repository: {e}")

    return TurnResult(
        final_response=final_resp,
        intent=result.get("intent"),
        department=department,
        active_department=result.get("active_department"),
        conversation_id=conv_id,
        tenant_id=tenant_id,
        escalation_id=escalation_id,
        awaiting_approval=awaiting_approval,
        escalation_reason=(escalation or {}).get("reason"),
        emergency=is_emergency(escalation),
    )
