from typing import TypedDict, Annotated, Optional, Dict, Any, List
from langgraph.graph.message import add_messages

class MaintenanceState(TypedDict):
    # Conversation memory
    messages: Annotated[list, add_messages]
    
    # Input user info
    user_id: Optional[str]
    channel: Optional[str]          # whatsapp | vapi | email | api (reply wording, source_channel)
    
    # Mandatory slots
    tenant_identity: Optional[str]
    property_unit: Optional[str]
    issue_category: Optional[str]
    issue_description: Optional[str]
    urgency: Optional[str]
    issue_location: Optional[str]   # P11-16: kitchen, bathroom, ...
    issue_since: Optional[str]      # P11-16: since when (as the tenant said it)
    permission_to_enter: Optional[str]
    pets_present: Optional[str]
    
    # Real DB IDs resolved by receptionist (separate from display names)
    db_tenant_id: Optional[str]
    db_unit_id: Optional[str]
    
    # State tracking
    missing_slots: List[str]
    last_asked_slot: Optional[str]
    reask_counts: Optional[Dict[str, int]]          # M2: re-asks per yes/no slot (max 2)
    pending_checks: Optional[Dict[str, Any]]        # P11-15: key questions the tenant skipped, e.g. {'urgency': {...}}
    ticket_payload: Optional[Dict[str, Any]]
    escalation_record: Optional[Dict[str, Any]]
    ticket_creation_status: Optional[str]
    ticket_creation_error: Optional[str]
    created_ticket_id: Optional[str]
    duplicate_checked: Optional[str]               # "<unit>:<category>" already checked for an open duplicate
    existing_ticket: Optional[Dict[str, Any]]      # set when create_ticket found an unfinished duplicate (H4)
    db_property_id: Optional[str]

    # Vendor assignment (Stage 4)
    vendor_candidate: Optional[Dict[str, Any]]      # {vendor_id, name, phone, category} from assign_vendor
    assignment_strategy_used: Optional[str]         # CONTRACTED, LOCATION_BASED, FALLBACK_POOL, EXHAUSTED, etc.
    assignment_attempts_log: Optional[List[Dict[str, Any]]]  # attempt history, populated when EXHAUSTED
    human_approval_status: Optional[str]            # None, "approved", "rejected"
    assignment_status: Optional[str]                # UNASSIGNED, ASSIGNED, NEEDS_MANUAL_ASSIGNMENT

    final_response: Optional[str]
