import logging
from typing import Dict, Any

from app.core_workflows.maintenance.state import MaintenanceState
from app.core_workflows.maintenance.yes_no import MAX_REASKS, REASK_PROMPTS, UNCONFIRMED, YES_NO_SLOTS
from app.core_workflows.maintenance import conversation

logger = logging.getLogger(__name__)

SLOT_PROMPTS = {
    "tenant_identity": "Could you please provide your full name?",
    "property_unit": "Could you please confirm your property or unit number?",
    "issue_category": "What type of issue are you experiencing (e.g., plumbing, electrical, HVAC, appliance)?",
    "issue_description": "Could you describe the issue in a bit more detail?",
    "urgency": "How urgent is this? Is there any active damage or safety concern? (high / medium / low)",
    "permission_to_enter": "Do we have your permission to enter the unit to fix this if you're not home? (Yes / No)",
    "pets_present": "Are there any pets in the unit we should know about? (Yes / No)"
}


def _ask(slot: str, state: MaintenanceState, first: bool = False) -> str:
    """P11-2: the natural question for `slot` (SLOT_PROMPTS stay as the plain fallback)."""
    try:
        seed = f"{state.get('user_id') or ''}:{conversation._first_tenant_text(state)}"
        return conversation.question_for(slot, state, seed, first)
    except Exception:
        return SLOT_PROMPTS.get(slot, f"Please provide {slot}.")


def _seed(state: MaintenanceState) -> str:
    return f"{state.get('user_id') or ''}:{conversation._first_tenant_text(state)}"


def _with_request_ack(question: str, state: MaintenanceState, latest: str, first: bool) -> str:
    """P11-14: a direct request ("I need a technician, can you confirm it?") is answered
    first: "Yes, I'll put in a request for a plumber. Quick question first: ..."."""
    if not conversation.direct_request(latest):
        return _acknowledged(question, state, latest)
    lead = ""
    if first:
        lead = conversation.acknowledge(conversation._first_tenant_text(state), _seed(state),
                                        conversation._first_name(state.get("tenant_identity"))) + " "
        if question.startswith(lead):
            question = question[len(lead):]
    for thanks in ("Thanks. ", "Got it. ", "Okay, thanks. ", "Perfect. ", "Great. "):
        if question.startswith(thanks):
            question = question[len(thanks):]
            break
    if question.startswith("Quick check first: "):
        question = question[len("Quick check first: "):]
    return f"{lead}{conversation.request_ack(state)} Quick question first: {conversation.lower_first(question)}"


def _acknowledged(question: str, state: MaintenanceState, latest: str) -> str:
    """P11-21: never a bare follow-up ("And when did it start?") after the tenant told
    us something: "Thanks, I've noted it's in the kitchen. When did it start?"."""
    if not question.startswith("And ") or conversation.bare_reply(latest) or len((latest or "").split()) < 3:
        return question
    rest = question[len("And "):]
    rest = rest[:1].upper() + rest[1:]
    room = state.get("issue_location")
    if room and room != "not given":
        return f"Thanks, I've noted it's in the {room}. {rest}"
    return f"Thanks, I've noted that. {rest}"


def _recheck_and_next(state: MaintenanceState, kind: str, next_slot) -> str:
    """P11-15: the skipped key question again, briefly, combined with the next one."""
    line = conversation.recheck_line(kind)
    if not next_slot:
        return line
    nxt = conversation.question_for(next_slot, state, _seed(state), first=False, plain=True)
    nxt = nxt.replace("Last thing: ", "")
    if nxt.startswith("And "):  # "And when did it start?" already reads as a follow-on
        nxt = nxt[len("And "):]
    return f"{line} And {conversation.lower_first(nxt)}"


async def validation_node(state: MaintenanceState) -> Dict[str, Any]:
    """Checks mandatory slots and asks for the first missing one.

    Anti-double-question guard: if the agent just asked for a slot and the
    user replied with ANY non-trivially-short answer but the LLM still didn't
    extract it, we accept the latest message as the answer for that slot to
    avoid an infinite ask loop.
    """
    missing = state.get("missing_slots", [])
    if not missing:
        return {}

    messages = state.get("messages", [])
    latest_human_msg = ""
    for m in reversed(messages):
        if hasattr(m, "type") and m.type == "human":
            latest_human_msg = (m.content or "").strip()
            break

    next_slot = missing[0]
    last_asked = state.get("last_asked_slot")

    # Anti-loop guard:
    # Trigger ONLY if this slot was ALREADY asked on the previous turn and the user replied,
    # but extraction still left it missing. Never ask the exact same question twice!
    is_repeated_question = (last_asked == next_slot)

    # P11-15: "is it still leaking?" was skipped: ask it again once, briefly, with the next question.
    check = (state.get("pending_checks") or {}).get("urgency")
    if next_slot == "urgency" and check and not check.get("reasked"):
        remaining = [s for s in missing if s != "urgency"]
        nxt = remaining[0] if remaining else None
        pending = {**(state.get("pending_checks") or {}), "urgency": {**check, "reasked": True}}
        question = _with_request_ack(_recheck_and_next(state, check.get("kind") or "general", nxt),
                                     state, latest_human_msg, first=False)
        logger.info("validation_node: urgency question skipped; re-asking it with '%s'", nxt)
        return {"final_response": question, "last_asked_slot": nxt or "urgency", "pending_checks": pending}

    # M2: permission / pets need a clear yes or no. An unclear reply is asked
    # again (at most MAX_REASKS times), then stored as "unconfirmed".
    if is_repeated_question and next_slot in YES_NO_SLOTS:
        counts = dict(state.get("reask_counts") or {})
        asked_again = counts.get(next_slot, 0)
        if asked_again < MAX_REASKS:
            counts[next_slot] = asked_again + 1
            logger.info(f"validation_node: unclear answer for '{next_slot}', re-asking ({counts[next_slot]}/{MAX_REASKS})")
            return {
                "final_response": REASK_PROMPTS[next_slot],
                "last_asked_slot": next_slot,
                "reask_counts": counts,
            }
        logger.info(f"validation_node: no clear answer for '{next_slot}' after {MAX_REASKS} re-asks; marking unconfirmed")
        remaining_missing = [s for s in missing if s != next_slot]
        next_prompt_slot = remaining_missing[0] if remaining_missing else None
        out = {next_slot: UNCONFIRMED, "missing_slots": remaining_missing, "last_asked_slot": next_prompt_slot}
        if next_prompt_slot:
            out["final_response"] = _ask(next_prompt_slot, state)
        return out

    # P11-1 / 4.19: a name or unit is never taken from whatever the tenant last said.
    if is_repeated_question and next_slot in ("tenant_identity", "property_unit"):
        return {"final_response": _ask(next_slot, state), "last_asked_slot": next_slot}

    if is_repeated_question and latest_human_msg and len(latest_human_msg) >= 1:
        logger.info(
            f"validation_node: Anti-loop guard triggered for slot '{next_slot}'. "
            f"Auto-accepting answer: {latest_human_msg!r}"
        )
        text_lower = latest_human_msg.lower()
        if next_slot == "permission_to_enter":
            if any(w in text_lower for w in ["no", "never", "cannot", "can't", "cant", "not allowed", "don't", "dont", "refuse", "prohibited", "only when", "absence"]):
                accepted_val = "no"
            elif any(w in text_lower for w in ["yes", "sure", "ok", "fine", "allowed", "granted", "yep", "yeah", "can enter"]):
                accepted_val = "yes"
            else:
                accepted_val = "unconfirmed"
        elif next_slot == "pets_present":
            if any(w in text_lower for w in ["no", "none", "no pet", "no pets", "zero", "don't have", "dont have"]):
                accepted_val = "no"
            elif any(w in text_lower for w in ["yes", "dog", "cat", "have", "puppy"]):
                accepted_val = "yes"
            else:
                accepted_val = "no"
        elif next_slot == "issue_category":
            if any(w in text_lower for w in ["plumb", "pipe", "leak", "sink", "toilet", "water"]):
                accepted_val = "plumbing"
            elif any(w in text_lower for w in ["electr", "light", "switch", "wiring", "socket"]):
                accepted_val = "electrical"
            elif any(w in text_lower for w in ["ac", "air condition", "heat", "hvac"]):
                accepted_val = "hvac"
            elif any(w in text_lower for w in ["lock", "door", "window", "key"]):
                accepted_val = "security"
            else:
                accepted_val = "general"
        elif next_slot == "urgency":
            if any(w in text_lower for w in ["high", "urgent", "danger", "emergency", "burst", "leak"]):
                accepted_val = "high"
            elif any(w in text_lower for w in ["low", "minor", "cosmetic"]):
                accepted_val = "low"
            else:
                accepted_val = "medium"
        elif next_slot in ("issue_location", "issue_since"):
            # P11-16: asked twice: keep what they said, or "not given" -- never ask a third time
            accepted_val = ("not given" if conversation.bare_reply(latest_human_msg) or conversation.dont_know(latest_human_msg)
                            else latest_human_msg[:80])
        else:
            accepted_val = latest_human_msg[:200]

        remaining_missing = [s for s in missing if s != next_slot]
        next_prompt_slot = remaining_missing[0] if remaining_missing else None

        response_dict = {
            next_slot: accepted_val,
            "missing_slots": remaining_missing,
            "last_asked_slot": next_prompt_slot,
        }
        if next_prompt_slot:
            response_dict["final_response"] = _ask(next_prompt_slot, state)
        return response_dict

    # Normal path: ask the user for the first missing slot
    first = conversation.is_first_reply(state)
    next_question = _with_request_ack(_ask(next_slot, state, first=first), state, latest_human_msg, first)
    logger.info(f"validation_node: Asking for missing slot '{next_slot}'")
    return {
        "final_response": next_question,
        "last_asked_slot": next_slot
    }
