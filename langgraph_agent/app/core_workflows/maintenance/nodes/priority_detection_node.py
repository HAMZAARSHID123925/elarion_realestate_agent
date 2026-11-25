from typing import Dict, Any

from app.constants import EMERGENCY_KEYWORDS, find_emergency_keyword  # noqa: F401 (re-export)
from app.core_workflows.maintenance.state import MaintenanceState

# NOTE on label: this deterministic keyword safety net is the ONLY place that
# produces the "emergency" urgency label -- the LLM extraction in common.py
# is restricted to low/medium/high on purpose, so "emergency" always means
# this keyword net specifically fired. Label is lowercase to match the rest
# of the urgency vocabulary used everywhere else (low/medium/high) instead of
# the previous "EMERGENCY" (all caps), which is what let a genuinely urgent,
# AI-classified "high" ticket silently skip emergency-vendor routing in
# mcp_server.py's assign_vendor (it only ever checked for the exact string
# "EMERGENCY", which the AI classifier never outputs). graph.py's
# priority_router and mcp_server.py's assign_vendor were updated to match
# this same lowercase "emergency" label.
#
# English + Roman Urdu + Urdu-script emergency phrases live in app/constants.py,
# shared with the entry router and the Layer 2 orchestrator.


async def priority_detection_node(state: MaintenanceState) -> Dict[str, Any]:
    """Hardcoded keyword detection for emergencies (English + Roman Urdu/Urdu backup net)."""
    messages = state.get("messages", [])

    # Concatenate all user messages to check for keywords
    full_text = " ".join([m.content.lower() for m in messages if hasattr(m, "content") and m.type == "human"])

    if find_emergency_keyword(full_text):
        return {"urgency": "emergency"}

    # Keep existing urgency (fallback to LLM's low/medium/high classification)
    return {}
