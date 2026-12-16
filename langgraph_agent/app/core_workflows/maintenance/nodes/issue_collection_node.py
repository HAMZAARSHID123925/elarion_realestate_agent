import logging
from typing import Dict, Any

from app.constants import normalize_urgency
from app.core_workflows.maintenance.state import MaintenanceState
from app.core_workflows.maintenance.yes_no import UNCONFIRMED, YES_NO_SLOTS, classify_yes_no, is_clear
from app.core_workflows.maintenance.nodes.common import (
    get_llm,
    HAS_GROQ_QUEUE,
    groq_queue,
    MaintenanceExtraction,
    MANDATORY_SLOTS,
)

logger = logging.getLogger(__name__)


async def issue_collection_node(state: MaintenanceState) -> Dict[str, Any]:
    """Wraps existing extraction logic with state merging."""
    llm = get_llm()
    messages = state.get("messages", [])

    if not messages:
        return {}

    # Assume the latest message is from the user
    latest_msg = messages[-1].content if hasattr(messages[-1], "content") else str(messages[-1])

    # Format the full history for the LLM
    history_str = "\n".join(
        f"{'User' if m.type == 'human' else 'Agent'}: {m.content}"
        for m in messages if hasattr(m, "type")
    )

    # Prepare current slots to show LLM
    current_slots = {
        "tenant_identity": state.get("tenant_identity"),
        "property_unit": state.get("property_unit"),
        "issue_category": state.get("issue_category"),
        "issue_description": state.get("issue_description"),
        "urgency": state.get("urgency"),
        "permission_to_enter": state.get("permission_to_enter"),
        "pets_present": state.get("pets_present")
    }

    missing_slots = state.get("missing_slots", [])
    # The question actually asked last turn (P11-15: after a combined re-ask that is not
    # missing_slots[0]); otherwise the first missing slot, as before.
    asked = state.get("last_asked_slot")
    active_question = (asked if asked in missing_slots else missing_slots[0]) if missing_slots \
        else "None (collecting general info)"

    prompt = f"""You are an AI extracting maintenance request details from a tenant conversation.
Current Slots already collected:
{current_slots}

The agent's LAST question was asking the user for: '{active_question}'
The user's LATEST reply is their direct answer to that question.

Latest user message:
\"{latest_msg}\"

Full Conversation History:
{history_str}

Extraction rules:
- The user's latest reply is an ANSWER to the '{active_question}' slot. Extract it directly.
- A short reply like "yes", "no", "Unit 204", or a single phrase IS a valid answer for its slot.
- If a slot is already filled, keep it unless the user explicitly corrects it.
- For `permission_to_enter` and `pets_present`: "yes" -> "yes", "no" -> "no", vague -> "unconfirmed".
- For `urgency`: map casual language -> "high" (emergency/urgent), "medium" (broken/not working), "low" (cosmetic/minor).
- NEVER leave `{active_question}` as null if the user gave ANY non-empty reply about it."""

    json_prompt = f"""{prompt}

Output strictly a valid JSON object matching this schema:
{{
  "tenant_identity": "name or null",
  "property_unit": "unit number/name or null",
  "issue_category": "plumbing" | "electrical" | "hvac" | "general" | "security" | null,
  "issue_description": "short description or null",
  "urgency": "high" | "medium" | "low" | null,
  "permission_to_enter": "yes" | "no" | "unconfirmed" | null,
  "pets_present": "yes" | "no" | "unconfirmed" | null
}}
Output ONLY the JSON object."""

    try:
        from app.utils.helper import robust_json_parse
        fb_res = await llm.ainvoke(json_prompt)
        raw = fb_res.content if hasattr(fb_res, "content") else str(fb_res)
        data = robust_json_parse(raw, MANDATORY_SLOTS)

        updates = {}
        for field in ["tenant_identity", "property_unit", "issue_category", "issue_description", "urgency", "permission_to_enter", "pets_present"]:
            new_val = data.get(field)
            if new_val is not None:
                new_str = str(new_val).strip()
                if new_str.lower() in ["none", "null", "n/a", ""]:
                    new_val = None
                else:
                    new_val = new_str
            if new_val is not None:
                updates[field] = new_val

        # --- Deterministic slot extraction heuristics from latest user message ---
        latest_lower = (latest_msg or "").lower().strip()

        # 1. Issue Category
        if not updates.get("issue_category") and not state.get("issue_category"):
            if any(k in latest_lower for k in ["plumb", "pipe", "drain", "leak", "sink", "toilet", "tap", "faucet", "water", "sewer", "shower"]):
                updates["issue_category"] = "plumbing"
            elif any(k in latest_lower for k in ["electr", "light", "switch", "wiring", "socket", "power", "fuse", "breaker", "wifi", "wi-fi", "internet", "router", "cable", "modem", "network", "broadband"]):
                updates["issue_category"] = "electrical"
            elif any(k in latest_lower for k in ["ac", "air condition", "air conditioner", "hvac", "cooling", "heat", "heater", "radiator", "thermostat"]):
                updates["issue_category"] = "hvac"
            elif any(k in latest_lower for k in ["lock", "locks", "door", "window", "key", "keys", "security", "latch"]):
                updates["issue_category"] = "security"
            elif any(k in latest_lower for k in ["paint", "painting", "wall", "walls", "floor", "carpenter", "roof", "cabinet", "tiles", "pest"]):
                updates["issue_category"] = "general"
            elif active_question == "issue_category" and len(latest_lower) > 0:
                # User gave a direct answer to the category question
                updates["issue_category"] = "general"

        # 2 + 3. Permission to enter / pets (M2): only a clear yes or no fills
        # these slots. The LLM's guesses ("unconfirmed", or "yes" for a reply
        # like "Unit T1-101") are never trusted for them; validation_node
        # re-asks when the answer is unclear.
        for slot in YES_NO_SLOTS:
            if is_clear(state.get(slot)) or state.get(slot) == UNCONFIRMED:
                updates.pop(slot, None)          # already settled on an earlier turn
                continue
            # A bare "yes" only answers the question that was actually asked.
            answer = classify_yes_no(slot, latest_msg) if active_question == slot else None
            llm_value = str(updates.pop(slot, "") or "").lower()
            if answer:
                updates[slot] = answer
            elif active_question != slot and is_clear(llm_value):
                # volunteered in a longer message ("you can come in anytime"): the
                # LLM read the whole sentence, keep its clear yes/no
                updates[slot] = llm_value

        # P11-2: on the first message the urgency comes from asking the right question
        # ("is it still leaking?"), not from the LLM's guess -- unless the tenant said so.
        if not state.get("last_asked_slot") and not state.get("urgency") and not any(
                k in latest_lower for k in ["urgent", "emergency", "asap", "immediately", "right now", "flood"]):
            updates.pop("urgency", None)

        # P11-2: the urgency question is now "is it still leaking?" and the like;
        # its answer sets the urgency (conversation.urgency_from_check).
        # P11-15: only an answer that actually addresses the question sets it. A skipped
        # question is remembered (pending_checks), re-asked once together with the next
        # question, and if skipped again the urgency errs on the safe (higher) side.
        pending = dict(state.get("pending_checks") or {})
        check = pending.get("urgency")
        if latest_lower and not state.get("urgency") and (active_question == "urgency" or (check and check.get("reasked"))):
            from app.core_workflows.maintenance import conversation
            first_text = next((m.content for m in messages if getattr(m, "type", None) == "human"), latest_msg)
            kind = conversation.check_kind(updates.get("issue_category") or state.get("issue_category"), first_text)
            if conversation.answers_check(kind, latest_msg):
                updates["urgency"] = conversation.urgency_from_check(kind, latest_msg)
                pending.pop("urgency", None)
            elif check and check.get("reasked"):
                updates["urgency"] = conversation.CHECKS.get(kind, conversation.CHECKS["general"])[2]
                logger.info("urgency question skipped twice; treated as %s", updates["urgency"])
                pending.pop("urgency", None)
            else:
                updates.pop("urgency", None)
                pending["urgency"] = {"kind": kind, "skipped": (check or {}).get("skipped", 0) + 1}
            updates["pending_checks"] = pending

        # 4. Urgency heuristic
        # Canonical urgency labels (low/medium/high/emergency) -- LLM may say "High"/"urgent".
        if updates.get("urgency") is not None:
            updates["urgency"] = normalize_urgency(updates["urgency"], default=None)
            if updates["urgency"] is None:
                updates.pop("urgency")

        if not updates.get("urgency") and not state.get("urgency") and "urgency" not in (updates.get("pending_checks") or {}):
            if active_question == "urgency" or any(k in latest_lower for k in ["urgent", "urgency", "emergency", "priority"]):
                if any(k in latest_lower for k in ["not urgent", "not too much urgent", "not really", "low", "minor", "cosmetic", "routine", "no rush", "whenever", "next week", "coming week", "no hurry", "casual", "take time"]):
                    updates["urgency"] = "low"
                elif any(k in latest_lower for k in ["high", "urgent", "danger", "emergency", "burst", "leak", "immediately", "asap", "critical", "severe"]):
                    updates["urgency"] = "high"
                elif active_question == "urgency" and len(latest_lower) > 0:
                    updates["urgency"] = "medium"

        # P11-16: where and since when. Taken from any message (the first one often says
        # "kitchen sink ... since yesterday"); once asked, any answer is accepted.
        from app.core_workflows.maintenance import conversation as _conv
        all_text = " ".join(m.content for m in messages if getattr(m, "type", None) == "human")
        if not state.get("issue_location"):
            room = _conv.room_in(latest_msg) or _conv.room_in(all_text)
            if room:
                updates["issue_location"] = room
            elif active_question == "issue_location" and latest_lower:
                if _conv.dont_know(latest_msg):
                    updates["issue_location"] = "not given"
                elif not _conv.since_in(latest_msg) and not _conv.bare_reply(latest_msg):   # a real place, not "yes"
                    updates["issue_location"] = latest_msg[:80].strip()
        if not state.get("issue_since"):
            since = _conv.since_in(latest_msg) or _conv.since_in(all_text)
            if since:
                updates["issue_since"] = since
            elif active_question == "issue_since" and latest_lower and not _conv.bare_reply(latest_msg):
                updates["issue_since"] = "not given" if _conv.dont_know(latest_msg) else latest_msg[:80].strip()
            elif active_question == "issue_location" and latest_lower and _conv.dont_know(latest_msg):
                updates["issue_since"] = "not given"

        # 5. Issue description fallback
        if not updates.get("issue_description") and not state.get("issue_description"):
            if latest_lower and len(latest_lower) > 5:
                updates["issue_description"] = latest_msg[:200]

        # Check missing mandatory slots
        missing = []
        for slot in MANDATORY_SLOTS:
            val = updates.get(slot, state.get(slot))
            if not val or str(val).lower() in ["none", "null", ""]:
                missing.append(slot)

        updates["missing_slots"] = missing
        return updates

    except Exception as e:
        logger.error(f"Issue extraction failed: {e}")
        missing = []
        for slot in MANDATORY_SLOTS:
            if not state.get(slot):
                missing.append(slot)
        return {"missing_slots": missing if missing else MANDATORY_SLOTS}
