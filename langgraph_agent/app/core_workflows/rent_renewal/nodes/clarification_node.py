"""
Clarification Node — Phase 3, Workflow #4.

Handles ambiguous or unclear tenant responses.
Sets renewal_status to CLARIFICATION_REQUIRED and generates a friendly clarification prompt.
"""
import logging
from typing import Dict, Any

from app.core_workflows.rent_renewal.state import RentRenewalState

logger = logging.getLogger(__name__)


def clarification_node(state: RentRenewalState) -> Dict[str, Any]:
    """
    NODE: clarification_node
    Generates a clarifying question when a tenant's response is ambiguous.
    """
    logs = state.get("logs", [])
    tenant_name = state.get("tenant_name", "Resident")
    property_address = state.get("property_address") or "your home"
    lease_end_date = state.get("lease_end_date", "the end of your lease")

    from app.core_workflows.rent_renewal.lease_context import nice_date

    first = (tenant_name or "").split(" ")[0] or "there"
    clarification_msg = (
        f"Thanks for your message, {first}. Your lease for {property_address} ends on "
        f"{nice_date(lease_end_date)}. Would you like to renew it? Reply YES to renew, NO if you plan "
        f"to move out, or tell me what you'd like to change (for example the rent or the length of the lease)."
    )

    logs.append(f"[clarification_node] Unclear intent. Generated clarification question. Status -> CLARIFICATION_REQUIRED")

    return {
        "renewal_status": "CLARIFICATION_REQUIRED",
        "clarification_question": clarification_msg,
        "final_response": clarification_msg,
        "logs": logs,
    }
