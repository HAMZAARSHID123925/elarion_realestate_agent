"""
Emergency keyword detection must work for English, Roman Urdu and Urdu script,
and must be applied identically at every layer (entry router, orchestrator
safety net, maintenance priority detection).
"""
import os
import sys
from types import SimpleNamespace

import pytest
from langchain_core.messages import HumanMessage

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.constants import find_emergency_keyword, is_emergency_text
from app.core_workflows.maintenance.nodes.priority_detection_node import priority_detection_node
from app.pipeline import entry_router

EMERGENCIES = [
    "I smell gas in my apartment",
    "Kitchen mein gas ki boo aa rahi hai, jaldi kisi ko bhejo",
    "Ghar mein aag lag gayi hai",
    "aag",
    "Bathroom mein pani bhar gaya hai",
    "Switch ko haath lagaya to current lag raha hai",
    "kamre mein dhuan hai",
    "bijli ka shock laga",
    "Kitchen ka pipe phat gaya",
    "گیس کی بو آ رہی ہے",
    "There's smoke coming from the socket",
]

NOT_EMERGENCIES = [
    "Mere bathroom ka nalka toot gaya hai",
    "aage wala darwaza kharab hai",          # "aage" must not match "aag"
    "my firewall settings on the router",     # "firewall" must not match "fire"
    "the paint is peeling in the bedroom",
    "My wifi is not working",
]


@pytest.mark.parametrize("text", EMERGENCIES)
def test_emergency_detected(text):
    assert is_emergency_text(text), text


@pytest.mark.parametrize("text", NOT_EMERGENCIES)
def test_no_false_positive(text):
    assert find_emergency_keyword(text) is None, (text, find_emergency_keyword(text))


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["gas ki boo aa rahi hai", "pipe phat gaya", "current lag raha hai"])
async def test_priority_detection_node_roman_urdu(text):
    out = await priority_detection_node({"messages": [HumanMessage(content=text)]})
    assert out.get("urgency") == "emergency"


@pytest.mark.parametrize("text,expected", [
    ("Unit 204", "maintenance"),
    ("gas ki boo aa rahi hai", "orchestrator"),
    ("pani bhar gaya hai", "orchestrator"),
])
def test_entry_router_breaks_out_on_roman_urdu_emergency(text, expected):
    state = {"active_department": "maintenance", "request": SimpleNamespace(raw_text=text)}
    assert entry_router(state) == expected
