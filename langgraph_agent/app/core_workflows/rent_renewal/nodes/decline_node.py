"""
Decline Node — Phase 3, Workflow #4.

Handles tenant decline/non-renewal decisions.
Sets renewal_status to TENANT_DECLINED and prepares move-out coordination information.
"""
import logging
from typing import Dict, Any

from app.core_workflows.rent_renewal.state import RentRenewalState

logger = logging.getLogger(__name__)


def decline_node(state: RentRenewalState) -> Dict[str, Any]:
    """
    NODE: decline_node
    Records tenant non-renewal decision and sets up move-out acknowledgement.
    """
    logs = state.get("logs", [])
    tenant_id = state.get("tenant_id", "T-UNKNOWN")
    property_address = state.get("property_address") or "your home"
    lease_end_date = state.get("lease_end_date", "the end of your term")

    from app.core_workflows.rent_renewal.lease_context import nice_date

    # Says only what is true: the answer is recorded (the wrapper checks that
    # it was) and the team can see it; no promise of a follow-up nobody scheduled.
    acknowledgement_msg = (
        f"Thank you for letting us know. I've recorded that you don't plan to renew your lease for "
        f"{property_address}, which ends on {nice_date(lease_end_date)}. Your property team can see "
        f"this in their records. If you change your mind before then, just message us here."
    )

    logs.append(f"[decline_node] Tenant {tenant_id} declined renewal. Status -> TENANT_DECLINED")

    return {
        "renewal_status": "TENANT_DECLINED",
        "tenant_decision": "declined",
        "final_response": acknowledgement_msg,
        "logs": logs,
    }
