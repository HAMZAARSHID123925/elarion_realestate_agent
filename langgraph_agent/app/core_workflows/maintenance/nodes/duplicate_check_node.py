import json
import logging
from typing import Dict, Any

from app.core_workflows.maintenance.state import MaintenanceState
from app.core_workflows.maintenance.mcp_client import mcp_client

logger = logging.getLogger(__name__)


async def duplicate_check_node(state: MaintenanceState) -> Dict[str, Any]:
    """
    Early duplicate check: as soon as the unit and the issue category are
    known, look for an unfinished ticket for the same unit + category, before
    asking the tenant anything else (permission to enter, pets). If one exists
    the run ends with the duplicate reply (existing ticket number + status).

    Checked once per unit + category (duplicate_checked); create_ticket still
    re-checks at creation time, so a failed lookup here is not fatal.
    ticket_creation_status is always set, so a stale value never leaks in.
    """
    unit_id = state.get("db_unit_id")
    category = state.get("issue_category")
    if not unit_id or not category:
        return {"ticket_creation_status": None}
    key = f"{unit_id}:{category}"
    if state.get("duplicate_checked") == key:
        return {"ticket_creation_status": None}
    try:
        is_emergency = str(state.get("urgency") or "").lower() == "emergency"
        raw = await mcp_client.call_tool("find_open_ticket", {"unit_id": unit_id, "category": category,
                                                              "is_emergency": is_emergency})
        data = json.loads(raw) if raw else {}
    except Exception as e:
        logger.warning("[DUPLICATE CHECK] lookup failed, continuing: %s", e)
        return {"ticket_creation_status": None}
    if isinstance(data, dict) and data.get("status") == "found" and data.get("existing_ticket"):
        existing = data["existing_ticket"]
        logger.info("[DUPLICATE CHECK] unit %s already has unfinished %s ticket %s",
                    unit_id, category, existing.get("ticket_id"))
        return {"duplicate_checked": key, "ticket_creation_status": "duplicate",
                "existing_ticket": existing, "missing_slots": []}
    return {"duplicate_checked": key, "ticket_creation_status": None}
