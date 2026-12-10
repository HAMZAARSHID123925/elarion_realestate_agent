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


def _dev_db_ready():
    import os
    return bool(os.environ.get("DATABASE_URL")) and os.environ.get("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_emergency_is_not_a_duplicate_of_a_routine_ticket_on_dev_branch():
    """Gas maps to plumbing; an open routine plumbing ticket must not swallow it."""
    import os
    import psycopg
    import mcp_server
    url, cat, made = os.environ["DATABASE_URL"], "pytest-emg-dup", []

    async def create(urgency, key):
        r = json.loads(await mcp_server.create_ticket(
            tenant_id="T-TEST-01", unit_id="U-TEST-01", category=cat, description=key, urgency=urgency,
            permission_to_enter="yes", pets_present="no", idempotency_key=f"{key}-{os.getpid()}",
            source_channel="api"))
        if r.get("ticket"):
            made.append(r["ticket"]["ticket_id"])
        return r
    try:
        assert (await create("medium", "pytest-routine"))["status"] == "success"
        assert (await create("emergency", "pytest-emg-1"))["status"] == "success"   # own ticket
        dup = await create("emergency", "pytest-emg-2")                               # 2nd emergency
        assert dup["status"] == "duplicate" and dup["existing_ticket"]["urgency"] == "emergency"
        assert (await create("low", "pytest-routine-2"))["status"] == "duplicate"   # routine dedupes
    finally:
        with psycopg.connect(url) as c:
            for t in made:
                c.execute("DELETE FROM audit_logs WHERE details LIKE %s", (f"%{t}%",))
                c.execute("DELETE FROM maintenance_tickets WHERE ticket_id = %s", (t,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
