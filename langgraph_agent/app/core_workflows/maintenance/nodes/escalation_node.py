import json
import logging
from typing import Dict, Any, Optional

from app.constants import emergency_category
from app.core_workflows.maintenance.state import MaintenanceState
from app.core_workflows.maintenance.replies import emergency_reply
from app.core_workflows.maintenance.nodes.request_builder_node import request_builder_node
from app.core_workflows.maintenance.nodes.ticket_creation_node import ticket_creation_node
from app.core_workflows.maintenance.mcp_client import mcp_client

logger = logging.getLogger(__name__)


def _last_tenant_text(state: MaintenanceState) -> str:
    for m in reversed(state.get("messages") or []):
        if getattr(m, "type", None) == "human" and getattr(m, "content", None):
            return m.content
    return ""


async def property_country(unit_id: Optional[str]) -> Optional[str]:
    """The country of the unit's property (for the emergency number), or None."""
    if not unit_id:
        return None
    try:
        raw = await mcp_client.call_tool("lookup_property", {"unit_id": unit_id})
        data = json.loads(raw) if raw else {}
        return data.get("country") if isinstance(data, dict) else None
    except Exception as e:  # the reply falls back to "local emergency services"
        logger.warning("[EMERGENCY] property country lookup failed: %s", e)
        return None


async def escalation_node(state: MaintenanceState) -> Dict[str, Any]:
    """
    Emergency path. Creates an emergency maintenance ticket linked to the
    tenant (when the tenant is known), returns the escalation record (the
    pipeline writes the escalation row and alerts the team), and replies in a
    way that fits the channel (no "stay on the line" outside voice).
    """
    description = state.get("issue_description") or _last_tenant_text(state)
    record = {
        "tenant": state.get("tenant_identity"),
        "unit": state.get("property_unit"),
        "issue": description,
        "reason": "EMERGENCY priority detected",
    }

    out: Dict[str, Any] = {}
    ticket_id = None
    existing_id = None   # an unfinished ticket for the same issue (H4)
    try:
        built = await request_builder_node(state)
        payload = {
            **built["ticket_payload"],
            # deterministic from the emergency keywords; the LLM's guess only as a fallback
            "category": (emergency_category(f"{description} {_last_tenant_text(state)}")
                         or state.get("issue_category") or "general"),
            "description": description,
            "urgency": "emergency",
            "permission_to_enter": state.get("permission_to_enter") or "unconfirmed",
            "pets_present": state.get("pets_present") or "unconfirmed",
        }
        out.update({"db_tenant_id": built.get("db_tenant_id"), "db_unit_id": built.get("db_unit_id"),
                    "ticket_payload": payload})
        if payload.get("tenant_id") and payload.get("unit_id"):
            created = await ticket_creation_node({**state, **out})
            out.update(created)
            ticket_id = created.get("created_ticket_id")
            if created.get("ticket_creation_status") == "duplicate":
                existing_id = (created.get("existing_ticket") or {}).get("ticket_id")
        else:
            logger.warning("[EMERGENCY] tenant/unit unknown: escalating without a ticket")
    except Exception as e:  # the escalation and alert must still happen
        logger.error("[EMERGENCY] ticket creation failed: %s", e)

    country = await property_country(out.get("db_unit_id") or state.get("db_unit_id"))

    record["ticket_id"] = ticket_id or existing_id
    record["existing_ticket"] = bool(existing_id and not ticket_id)
    out.update({
        "urgency": "emergency",
        "escalation_record": record,
        "created_ticket_id": ticket_id,
        "final_response": emergency_reply(state.get("channel"), ticket_id or existing_id,
                                          existing=bool(existing_id and not ticket_id),
                                          country=country),
    })
    return out
