import json
import logging
from typing import Dict, Any

from app.core_workflows.maintenance.state import MaintenanceState
from app.core_workflows.maintenance.mcp_client import mcp_client

logger = logging.getLogger(__name__)


async def receptionist_node(state: MaintenanceState) -> Dict[str, Any]:
    """Tenant lookup over MCP by the registered phone / email only. Stores display
    identity + real DB IDs. Anyone else is identified by the pipeline's identity
    gate (name AND unit, app/identity.py) before this workflow runs (P11-1)."""
    updates = {}

    # If already fully identified in DB, skip
    if state.get("db_tenant_id") and state.get("db_unit_id"):
        return updates

    user_id = state.get("user_id")
    if user_id:
        try:
            result_json = await mcp_client.call_tool("lookup_tenant", {"phone_or_email": user_id})
            if result_json:
                result = json.loads(result_json) if isinstance(result_json, str) else result_json
                if "error" not in result:
                    updates["tenant_identity"] = result.get("name")         # display name for conversation
                    updates["property_unit"] = result.get("unit_id")        # unit label
                    updates["db_tenant_id"] = result.get("tenant_id")       # real DB FK
                    updates["db_unit_id"] = result.get("unit_id")           # real DB FK
                    logger.info(
                        f"Receptionist: Found tenant {updates['tenant_identity']} "
                        f"(id={updates['db_tenant_id']}) in {updates['property_unit']}"
                    )
                else:
                    logger.info(f"Receptionist: Unknown contact {user_id!r}. {result.get('error')}")
        except Exception as e:
            logger.error(f"Receptionist: Primary lookup failed for {user_id}: {e}")

    # P11-1: no lookup by name or by unit here any more (a name OR a unit identified a
    # stranger as that tenant, 4.18). The pipeline's identity gate verifies name AND unit
    # before this workflow runs and passes the tenant in (run_maintenance).

    return updates
