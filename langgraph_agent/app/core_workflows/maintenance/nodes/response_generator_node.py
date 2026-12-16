from typing import Dict, Any

from app.core_workflows.maintenance.state import MaintenanceState
from app.core_workflows.maintenance import conversation
from app.core_workflows.maintenance.replies import duplicate_reply, is_voice


async def response_generator_node(state: MaintenanceState) -> Dict[str, Any]:
    """Confirmation back to the tenant. States only what actually happened (H4)."""
    if state.get("ticket_creation_status") == "duplicate":
        return {"final_response": duplicate_reply(state.get("existing_ticket") or {})}

    if state.get("ticket_creation_status") == "error":
        error_reason = (state.get("ticket_creation_error") or "").lower()

        # ticket_creation_node sets this specific wording when tenant_id/unit_id never
        # resolved to a real DB record (e.g. name typed in chat doesn't match any tenant).
        # That's a different situation for the tenant than a DB/network outage, so it gets
        # a different, honest message instead of one generic line for every failure type.
        #
        # Neither message claims a human has been notified -- there is no automated human
        # handoff wired up anywhere in this project yet (escalation_node.py's TODO makes
        # this explicit). Claiming "I've handed this to a team member" would be false, so
        # both branches instead tell the tenant to reach out directly.
        if "could not verify tenant/unit" in error_reason:
            return {
                "final_response": (
                    "I wasn't able to match you to a unit in our records, so I couldn't "
                    "create a maintenance ticket automatically. Please contact our leasing "
                    "office directly so a team member can look into this for you."
                )
            }

        # Any other failure (DB/network outage, MCP timeout, etc.) -- genuinely a system
        # error on our side, not something the tenant did.
        return {
            "final_response": (
                "I'm currently facing a system issue and wasn't able to save your "
                "request. Please contact our office directly so someone can help you "
                "with this in the meantime."
            )
        }

    # P11-2: a person's confirmation -- the ticket number and what really happens next.
    assignment_status = state.get("assignment_status")
    vendor = state.get("vendor_candidate") or {}
    ticket_id = state.get("created_ticket_id")
    name = conversation._first_name(state.get("tenant_identity"))
    thanks = f"Thanks, {name}." if name else "Thanks."
    logged = f"I've logged this as ticket #{ticket_id}" if ticket_id else "I've logged your request"
    voice = is_voice(state.get("channel"))

    if assignment_status == "ASSIGNED":
        tech = vendor.get("name", "a technician")
        if voice:
            return {"final_response": f"{thanks} {logged}, and it's assigned to {tech}. We'll message you with updates."}
        return {"final_response": f"{thanks} {logged}, and it's assigned to {tech}. We'll message you here with any updates."}
    if assignment_status == "NEEDS_MANUAL_ASSIGNMENT":
        if voice:
            return {"final_response": (f"{thanks} {logged}. It's on our maintenance board, and a coordinator will "
                                       "assign a technician. We'll message you when that's done.")}
        return {"final_response": (f"{thanks} {logged}. It's on our maintenance board for a coordinator to assign "
                                   "a technician, and I'll message you here as soon as that's done.")}
    return {"final_response": f"{thanks} {logged}."}
