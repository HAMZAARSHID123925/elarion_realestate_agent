"""Emergency keywords map to a fixed ticket category, not the LLM's guess."""
import json

import pytest
from langchain_core.messages import HumanMessage

from app.constants import emergency_category, is_emergency_text
from app.core_workflows.maintenance.mcp_client import mcp_client
from app.core_workflows.maintenance.nodes.escalation_node import escalation_node


@pytest.mark.parametrize("text,category", [
    ("I smell gas in the hallway", "plumbing"),
    ("There's a gas leak in the kitchen", "plumbing"),
    ("gas ki boo aa rahi hai", "plumbing"),
    ("The kitchen is on fire!", "safety"),
    ("There is smoke coming from the bedroom", "safety"),
    ("The carbon monoxide alarm is going off", "safety"),
    ("aag lag gayi hai", "safety"),
    ("The flat is flooding", "plumbing"),
    ("A pipe burst under the sink", "plumbing"),
    ("pani bhar gaya hai", "plumbing"),
    ("The socket is throwing sparks", "electrical"),
    ("I got an electric shock from the switch", "electrical"),
    ("There's a smoking socket in the lounge", "electrical"),
    ("Sparks and smoke from the fuse box", "safety"),   # fire risk wins
    ("We have no heat and it's freezing", "hvac"),
])
def test_keyword_to_category(text, category):
    assert emergency_category(text) == category


def test_every_emergency_keyword_phrase_maps_to_a_category():
    from app.constants import EMERGENCY_KEYWORDS
    unmapped = [k for k in EMERGENCY_KEYWORDS if emergency_category(k) is None]
    assert unmapped == []


@pytest.mark.parametrize("text", ["", None, "My tap is dripping", "smoking area rules?"])
def test_no_rule(text):
    assert emergency_category(text) is None or not is_emergency_text(text)


@pytest.mark.asyncio
@pytest.mark.parametrize("llm_category", ["general", "security", None])
async def test_escalation_node_ignores_the_llm_category(monkeypatch, llm_category):
    sent = {}

    async def call_tool(name, args):
        if name == "create_ticket":
            sent.update(args)
            return json.dumps({"status": "success", "ticket": {"ticket_id": "TKT-EMG1"}})
        return json.dumps({"error": "not found"})
    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    await escalation_node({"messages": [HumanMessage(content="I smell gas in the hallway")],
                           "channel": "whatsapp", "urgency": "emergency", "issue_category": llm_category,
                           "db_tenant_id": "T-1", "db_unit_id": "U-1"})
    assert sent["category"] == "plumbing"
