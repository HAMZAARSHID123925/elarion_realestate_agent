"""P11-1: the pipeline node that checks a claimed identity (see app/identity.py).

Reached two ways:
  - department_router sends an unidentified sender here instead of a personal
    workflow (maintenance, rent, renewal, status). The workflow and the original
    message are kept in PipelineState["pending_identity"].
  - entry_router sends the reply to the identity question here.
On a match the kept workflow runs at once with the original message, so the
tenant never repeats themselves. After an emergency the claim only links the
tenant to the emergency report that was already raised.
"""
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Literal, Optional

from langgraph.types import Command

from app import identity
from app.escalations import IDENTITY_FAILED, make_escalation
from app.pipeline_state import PipelineState

logger = logging.getLogger(__name__)

Destination = Literal["maintenance", "rent_reminder", "rent_renewal", "ticket_status", "compose_response"]


def _reply(text: str, profile: Dict[str, Any], pending: Optional[Dict[str, Any]], **extra) -> Command:
    return Command(goto="compose_response", update={
        "final_response": text, "user_profile": profile, "pending_identity": pending,
        "active_department": None, "handled_by": "identity", **extra})


async def _link_emergency(escalation_id: Optional[int], profile: Dict[str, Any]) -> bool:
    if not escalation_id:
        return False
    try:
        from database.escalation_repository import escalation_repository
        return await escalation_repository.attach_tenant(int(escalation_id), profile["user_id"],
                                                        profile.get("property_id"))
    except Exception as e:
        logger.error("identity: could not link escalation #%s to %s: %s", escalation_id, profile.get("user_id"), e)
        return False


async def identity_gate(state: PipelineState) -> Command[Destination]:
    request = state["request"]
    text = request.raw_text or ""
    profile = dict(state.get("user_profile") or {"status": "unknown", "role": "guest", "user_id": request.user_id})
    pending = dict(state.get("pending_identity") or {})
    answering = bool(pending.get("asked"))

    if not answering:
        # Sent here by the department router: keep the workflow and the message.
        pending = {"department": pending.get("department"), "text": text, "intent": state.get("intent"),
                   "urgency": state.get("urgency"), "asked": True,
                   "at": datetime.now(timezone.utc).isoformat()}
    department = pending.get("department")

    if profile.get("identity_locked"):
        return _reply(identity.LOCKED_REPLY, profile, None)

    name, unit = identity.parse_claim(text, strict=not answering)
    if not (name and unit and identity.is_full_name(name)):
        if pending.get("after_emergency") and not (name or unit):
            return _reply(identity.EMERGENCY_IDENTITY_ASK, profile, pending)
        question = identity.identity_question(department, name, unit)
        if not answering:   # first reply: respond to what they said, then ask why we need it
            lead = identity.lead_in(department, text, f"{request.user_id}:{text}")
            question = f"{lead} {question}".strip()
        return _reply(question, profile, pending)

    tenant = await identity.verify_claim(name, unit)
    if tenant is None:
        attempts = int(profile.get("identity_attempts") or 0) + 1
        profile["identity_attempts"] = attempts
        logger.info("identity: failed claim %d/%d on %s:%s", attempts, identity.MAX_ATTEMPTS,
                    request.channel, request.user_id)
        if pending.get("after_emergency"):
            return _reply(identity.EMERGENCY_NOT_LINKED, profile, None)
        if attempts >= identity.MAX_ATTEMPTS:
            profile["identity_locked"] = True
            return _reply(identity.LOCKED_REPLY, profile, None, escalation=make_escalation(
                IDENTITY_FAILED,
                f"Identity not confirmed after {attempts} attempts (last claim: {name}, unit {unit})",
                department=department,
                details={"attempts": attempts, "claimed_name": name, "claimed_unit": unit,
                         "wanted": department, "first_message": (pending.get("text") or "")[:300]}))
        return _reply(identity.MISMATCH_REPLY, profile, pending)

    verified = identity.verified_profile(tenant, "claim", contact=request.user_id)
    first = identity.first_name(verified) or "there"
    logger.info("identity: %s:%s verified by claim as %s", request.channel, request.user_id, verified["user_id"])

    if pending.get("after_emergency"):
        linked = await _link_emergency(pending.get("escalation_id"), verified)
        reply = identity.EMERGENCY_LINKED.format(first=first) if linked else (
            f"Thanks, {first}. The team already has your emergency report and will contact you here.")
        return _reply(reply, verified, None)

    if department not in identity.PERSONAL_DEPARTMENTS:
        return _reply(f"Thanks, {first}, that's you. How can I help?", verified, None)

    # Run the kept workflow now, on the message that started it.
    original = request.model_copy(update={"raw_text": pending.get("text") or text})
    return Command(goto=department, update={
        "user_profile": verified, "pending_identity": None, "request": original,
        "intent": pending.get("intent"), "urgency": pending.get("urgency"),
        "reply_prefix": f"Thanks, {first}. ", "active_department": department, "department_result": None})
