import logging
from typing import Dict, Any

from app.core_workflows.maintenance.state import MaintenanceState

logger = logging.getLogger(__name__)

async def request_builder_node(state: MaintenanceState) -> Dict[str, Any]:
    """Assembles validated slots into payload."""
    db_tenant_id = state.get("db_tenant_id")
    db_unit_id = state.get("db_unit_id")
    tenant_identity = state.get("tenant_identity")
    
    # P11-1: no lookup by the typed name or unit here (that identified strangers, 4.18).
    # Without resolved ids, ticket_creation_node fails closed.

    payload = {
        # Only ever use resolved DB IDs here -- tenant_identity/property_unit are raw
        # conversational text (e.g. a typed name), not valid foreign keys. If db_tenant_id/
        # db_unit_id are still None at this point, ticket_creation_node fails closed instead
        # of sending unresolved text to Postgres as a foreign key.
        "tenant_id": db_tenant_id,
        "unit_id": db_unit_id,
        "category": state.get("issue_category"),
        "description": _description(state),
        "urgency": state.get("urgency"),
        "permission_to_enter": state.get("permission_to_enter"),
        "pets_present": state.get("pets_present")
    }
    
    # Return updated db IDs as well so downstream nodes have them
    return {
        "ticket_payload": payload,
        "db_tenant_id": db_tenant_id,
        "db_unit_id": db_unit_id
    }


def _description(state) -> str:
    """P11-16: the description with where and since when, for the technician."""
    desc = state.get("issue_description") or ""
    extra = [f"Location: {state['issue_location']}" if state.get("issue_location") not in (None, "", "not given") else "",
             f"Started: {state['issue_since']}" if state.get("issue_since") not in (None, "", "not given") else ""]
    extra = [e for e in extra if e]
    return f"{desc} ({'; '.join(extra)})" if extra else desc
