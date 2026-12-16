"""P11-1: one identity gate before every personal workflow, on every channel.

- registered contact -> identified silently, nothing asked
- unknown sender -> name AND unit must match one tenant before rent, tickets,
  lease or renewal are shown or changed; 3 failed tries -> locked + IDENTITY_FAILED
- guest -> listings and general questions only
- emergencies never wait for identity; the claim afterwards is linked to the report
- once identified, the conversation remembers it

The real pipeline graph runs with an in-memory checkpointer. The LLM, the MCP
tools and the personal departments are fakes; no network, no database.
"""
import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from langgraph.checkpoint.memory import MemorySaver

import app.department_nodes as dn
import app.identity as identity
import app.identity_gate as gate_mod
import app.orchestrator.nodes as onodes
import app.pipeline as pipeline
from app.core_workflows.maintenance.mcp_client import mcp_client

SARAH = {"tenant_id": "T-ID-1", "name": "Sarah Mitchell", "unit_id": "U-ID-12B", "property_id": "P-100",
         "unit_number": "Apt 12B"}
REGISTERED = "+15125550111"


# --- pure parts --------------------------------------------------------------

@pytest.mark.parametrize("text,name,unit", [
    ("Sarah Mitchell, Apt 12B", "Sarah Mitchell", "12B"),
    ("sarah mitchell 12b", "sarah mitchell", "12b"),
    ("I am Sarah Mitchell and I live in unit 12B", "Sarah Mitchell", "12B"),
    ("it's Sarah Mitchell, 12B. Thanks!", "Sarah Mitchell", "12B"),
    ("#204 Ali Khan", "Ali Khan", "204"),
    ("12B", None, "12B"),
    ("Sarah", "Sarah", None),
    ("Yes.", None, None),                          # 4.19: "Yes" is never a name
    ("Uh, there is a leak", None, None),           # P7-6: no stray unit "h"
    ("it has been leaking for 3 days", None, None),
])
def test_parse_claim_reply(text, name, unit):
    assert identity.parse_claim(text) == (name, unit)


def test_first_message_is_parsed_strictly():
    assert identity.parse_claim("Hi, my sink is leaking, I am Sarah Mitchell in Apt 12B", strict=True) == \
        ("Sarah Mitchell", "12B")
    assert identity.parse_claim("sarah mitchell 12b", strict=True) == (None, None)
    assert identity.parse_claim("the heater broke 2 days ago", strict=True) == (None, None)


@pytest.mark.parametrize("claimed,ok", [
    ("Sarah Mitchell", True), ("sarah MITCHELL", True), ("Sarah J. Mitchell", True), ("Dr Sarah Mitchell", True),
    ("Sarah", False), ("Mitchell", False), ("Sarah Smith", False), ("John Mitchell", False), ("", False),
])
def test_names_match_needs_first_and_last_name(claimed, ok):
    assert identity.names_match(claimed, "Sarah Mitchell (test)") is ok


@pytest.fixture
def units(monkeypatch):
    """tenants_on_unit fake: {unit: [tenants]}, plus every MCP call made."""
    table, calls = {"12B": [SARAH]}, []

    async def call_tool(name, args):
        calls.append((name, args))
        if name == "tenants_on_unit":
            return json.dumps({"tenants": table.get(args["unit"].upper(), [])})
        if name == "lookup_tenant":
            if args["phone_or_email"] == REGISTERED:
                return json.dumps({k: SARAH[k] for k in ("tenant_id", "name", "unit_id", "property_id")})
            return json.dumps({"error": "Tenant not found"})
        raise AssertionError(f"unexpected MCP call {name}")

    monkeypatch.setattr(mcp_client, "call_tool", call_tool)
    return SimpleNamespace(table=table, calls=calls)


@pytest.mark.asyncio
async def test_verify_claim(units):
    assert (await identity.verify_claim("Sarah Mitchell", "12B"))["tenant_id"] == "T-ID-1"
    assert await identity.verify_claim("John Smith", "12B") is None        # wrong name, right unit
    assert await identity.verify_claim("Sarah Mitchell", "99") is None     # right name, wrong unit
    assert await identity.verify_claim("Sarah", "12B") is None             # first name only
    assert await identity.verify_claim("Sarah Mitchell", None) is None
    units.table["12B"] = [SARAH, {**SARAH, "tenant_id": "T-ID-2"}]         # two people, same name: nobody
    assert await identity.verify_claim("Sarah Mitchell", "12B") is None


@pytest.mark.asyncio
async def test_lookup_error_fails_closed(monkeypatch):
    async def broken(name, args):
        raise RuntimeError("db down")
    monkeypatch.setattr(mcp_client, "call_tool", broken)
    assert await identity.verify_claim("Sarah Mitchell", "12B") is None


def test_claim_expires_but_registered_contact_does_not():
    old = (datetime.now(timezone.utc) - timedelta(hours=identity.CLAIM_VALID_HOURS + 1)).isoformat()
    assert identity.claim_expired({"verified_by": "claim", "verified_at": old})
    assert not identity.claim_expired({"verified_by": "claim", "verified_at": datetime.now(timezone.utc).isoformat()})
    assert not identity.claim_expired({"verified_by": "contact", "verified_at": old})


# --- the whole pipeline --------------------------------------------------------

class FakeLLM:
    """Classifier fake: intent by keyword."""
    async def ainvoke(self, prompt):
        text = prompt.split('"')[1].lower() if '"' in prompt else ""
        intent = ("rent_reminder" if "owe" in text or "rent" in text else
                  "rent_renewal" if "renew" in text else
                  "maintenance" if any(w in text for w in ("leak", "gas", "broken")) else
                  "faq" if "hours" in text or "apartment" in text else "general")
        return SimpleNamespace(content=json.dumps({"intent": intent, "urgency": "medium", "entities": {}}))


@pytest.fixture
def run(monkeypatch, units):
    seen = []

    def fake(dept):
        async def node(state, config=None):
            seen.append((dept, state["request"].raw_text, (state.get("user_profile") or {}).get("user_id")))
            return {"final_response": f"<{dept} reply>", "handled_by": dept, "active_department": None,
                    "department_result": None, "escalation": None}
        return node

    for name, dept in (("run_rent_reminder", "rent_reminder"), ("run_rent_renewal", "rent_renewal"),
                       ("run_faq", "faq"), ("run_ticket_status", "ticket_status")):
        monkeypatch.setattr(pipeline, name, fake(dept))

    async def maintenance(state, config=None):
        seen.append(("maintenance", state["request"].raw_text, (state.get("user_profile") or {}).get("user_id")))
        return {"final_response": "<maintenance reply>", "handled_by": "maintenance", "active_department": None,
                "department_result": None, "escalation": None}
    monkeypatch.setattr(pipeline, "run_maintenance", maintenance)
    monkeypatch.setattr(onodes, "get_llm", lambda: FakeLLM())
    import app.persona as persona_mod

    async def no_persona(profile, meta=None):
        return persona_mod.default_persona()
    monkeypatch.setattr(persona_mod, "persona_for", no_persona)
    graph = pipeline.build_pipeline_graph().compile(checkpointer=MemorySaver())

    async def turn(text, sender="+15125550999", channel="whatsapp"):
        cfg = pipeline.thread_config(channel, sender)
        req = pipeline.UnifiedRequest(channel=channel, user_id=sender, raw_text=text, channel_metadata={})
        out = await graph.ainvoke({"request": req, "escalation": None, "handled_by": None}, cfg)
        return SimpleNamespace(reply=out["final_response"], profile=out.get("user_profile") or {},
                               escalation=out.get("escalation"), pending=out.get("pending_identity"))

    return SimpleNamespace(turn=turn, seen=seen, graph=graph)


@pytest.mark.asyncio
async def test_registered_contact_is_identified_silently(run):
    t = await run.turn("How much rent do I owe?", sender=REGISTERED)
    assert t.reply == "<rent_reminder reply>"
    assert run.seen == [("rent_reminder", "How much rent do I owe?", "T-ID-1")]
    assert t.profile["verified_by"] == "contact"


@pytest.mark.asyncio
@pytest.mark.parametrize("text,dept", [
    ("How much rent do I owe?", "rent_reminder"),
    ("I want to renew my lease", "rent_renewal"),
    ("my sink is leaking", "maintenance"),
    ("any update on my ticket?", "ticket_status"),
])
async def test_unknown_sender_gets_no_personal_workflow_without_a_claim(run, text, dept):
    t = await run.turn(text)
    assert run.seen == []                                   # nothing personal ran
    assert "full name and unit number" in t.reply and "so I can pull up" in t.reply
    assert t.pending["department"] == dept and t.pending["text"] == text


@pytest.mark.asyncio
async def test_correct_claim_runs_the_kept_workflow_with_the_first_message(run, units):
    await run.turn("How much rent do I owe?")
    t = await run.turn("Sarah Mitchell, Apt 12B")
    assert run.seen == [("rent_reminder", "How much rent do I owe?", "T-ID-1")]
    assert t.reply == "Thanks, Sarah. <rent_reminder reply>"
    assert t.profile["status"] == "known" and t.profile["verified_by"] == "claim" and not t.pending
    # remembered: the next personal question asks nothing
    t = await run.turn("and do I owe anything for last month?")
    assert t.reply == "<rent_reminder reply>" and len(run.seen) == 2
    assert [c for c in units.calls if c[0] == "tenants_on_unit"] == [("tenants_on_unit", {"unit": "12B"})]


@pytest.mark.asyncio
async def test_claim_in_the_first_message_needs_no_question(run):
    t = await run.turn("Hi, I'm Sarah Mitchell in Apt 12B. How much rent do I owe?")
    assert t.reply == "Thanks, Sarah. <rent_reminder reply>"
    assert run.seen[0][2] == "T-ID-1"


@pytest.mark.asyncio
async def test_partial_claim_asks_only_for_the_missing_part(run):
    await run.turn("How much rent do I owe?")
    t = await run.turn("Sarah Mitchell")
    assert "Which unit" in t.reply and run.seen == []
    t = await run.turn("12B")   # the unit alone isn't enough: the name must come with it
    assert "full name" in t.reply and run.seen == []
    t = await run.turn("Sarah Mitchell 12B")
    assert t.reply.startswith("Thanks, Sarah.") and run.seen[0][2] == "T-ID-1"


@pytest.mark.asyncio
@pytest.mark.parametrize("claim", ["John Smith, Apt 12B", "Sarah Mitchell, Apt 99"])
async def test_wrong_name_or_wrong_unit_is_refused_without_saying_which(run, claim):
    await run.turn("How much rent do I owe?")
    t = await run.turn(claim)
    assert t.reply == identity.MISMATCH_REPLY and run.seen == []
    assert t.profile["status"] == "unknown" and t.profile["identity_attempts"] == 1
    assert "Mitchell" not in t.reply and "12B" not in t.reply


@pytest.mark.asyncio
async def test_three_failures_lock_the_conversation_and_alert_the_team(run):
    await run.turn("How much rent do I owe?")
    for claim in ("John Smith, Apt 12B", "Sarah Mitchell, Apt 99"):
        assert (await run.turn(claim)).reply == identity.MISMATCH_REPLY
    t = await run.turn("Sara Mitchel, 12B")
    assert t.reply == identity.LOCKED_REPLY
    assert t.escalation["reason"] == "IDENTITY_FAILED" and t.escalation["details"]["attempts"] == 3
    assert t.profile["identity_locked"] is True
    # locked: even the right details open nothing, and the team isn't alerted twice
    t = await run.turn("Sarah Mitchell, Apt 12B")
    assert run.seen == []
    assert t.reply == identity.LOCKED_REPLY and not t.escalation   # said again, not a guest greeting
    t = await run.turn("How much rent do I owe?")
    assert t.reply == identity.LOCKED_REPLY and run.seen == [] and not t.escalation


@pytest.mark.asyncio
async def test_guest_gets_listings_and_general_answers(run):
    t = await run.turn("Do you have any 2 bedroom apartments in Austin?")
    assert t.reply == "<faq reply>" and run.seen[0][0] == "faq"
    t = await run.turn("hi")
    assert "full name" not in t.reply and "couldn't find your contact" not in t.reply


@pytest.mark.asyncio
async def test_emergency_never_waits_for_identity(run):
    t = await run.turn("I smell gas in my kitchen!")
    assert run.seen[0][0] == "maintenance" and run.seen[0][2] == "+15125550999"   # a guest: contact, no tenant
    # even mid identity question
    await run.turn("How much rent do I owe?", sender="+15125550888")
    await run.turn("There is gas leaking, I can smell it", sender="+15125550888")
    assert run.seen[-1][0] == "maintenance"


@pytest.mark.asyncio
async def test_emergency_from_unknown_asks_identity_after_and_links_the_report(monkeypatch, units):
    """run_maintenance (real wrapper, fake subgraph) adds the identity question after the safety reply."""
    class Sub:
        async def ainvoke(self, inp, config):
            return {"escalation_record": {"issue": "gas smell", "unit": None, "ticket_id": None, "reason": "x"},
                    "final_response": "This sounds like an emergency. I'm alerting our property team now."}

    async def get_sub():
        return Sub()
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_sub)
    req = pipeline.UnifiedRequest(channel="whatsapp", user_id="+15125550999", raw_text="I smell gas", channel_metadata={})
    out = await dn.run_maintenance({"request": req, "user_profile": {"status": "unknown"}}, {})
    assert out["final_response"].startswith("This sounds like an emergency.")
    assert out["final_response"].endswith(identity.EMERGENCY_IDENTITY_ASK)
    assert out["escalation"]["reason"] == "EMERGENCY" and out["pending_identity"]["after_emergency"]

    linked = []

    class Repo:
        async def attach_tenant(self, esc_id, tenant_id, property_id):
            linked.append((esc_id, tenant_id, property_id))
            return True
    import database.escalation_repository as er
    monkeypatch.setattr(er, "escalation_repository", Repo())
    state = {"request": req.model_copy(update={"raw_text": "Sarah Mitchell, 12B"}),
             "user_profile": {"status": "unknown"},
             "pending_identity": {**out["pending_identity"], "escalation_id": 41}}
    cmd = await gate_mod.identity_gate(state)
    assert cmd.goto == "compose_response"
    assert cmd.update["final_response"] == identity.EMERGENCY_LINKED.format(first="Sarah")
    assert linked == [(41, "T-ID-1", "P-100")] and cmd.update["user_profile"]["user_id"] == "T-ID-1"


@pytest.mark.asyncio
async def test_known_tenant_emergency_adds_no_identity_question(monkeypatch):
    class Sub:
        async def ainvoke(self, inp, config):
            return {"escalation_record": {"issue": "gas", "ticket_id": "TKT-1", "reason": "x"},
                    "final_response": "This sounds like an emergency."}

    async def get_sub():
        return Sub()
    monkeypatch.setattr(dn, "_get_maintenance_graph", get_sub)
    req = pipeline.UnifiedRequest(channel="whatsapp", user_id=REGISTERED, raw_text="gas!", channel_metadata={})
    out = await dn.run_maintenance({"request": req, "user_profile": {"status": "known", "user_id": "T-ID-1"}}, {})
    assert out["final_response"] == "This sounds like an emergency." and "pending_identity" not in out


@pytest.mark.asyncio
@pytest.mark.parametrize("channel", ["whatsapp", "vapi", "email"])
async def test_same_rules_on_every_channel(run, channel):
    t = await run.turn("How much rent do I owe?", sender=f"caller-{channel}", channel=channel)
    assert "full name and unit number" in t.reply and run.seen == []
    t = await run.turn("Sarah Mitchell, Apt 12B", sender=f"caller-{channel}", channel=channel)
    assert t.reply.startswith("Thanks, Sarah.") and run.seen[0][2] == "T-ID-1"


@pytest.mark.asyncio
async def test_expired_claim_is_asked_again(run):
    await run.turn("How much rent do I owe?")
    await run.turn("Sarah Mitchell, Apt 12B")
    cfg = pipeline.thread_config("whatsapp", "+15125550999")
    values = (await run.graph.aget_state(cfg)).values
    old = (datetime.now(timezone.utc) - timedelta(hours=identity.CLAIM_VALID_HOURS + 1)).isoformat()
    await run.graph.aupdate_state(cfg, {"user_profile": {**values["user_profile"], "verified_at": old}},
                                  as_node="compose_response")
    t = await run.turn("How much rent do I owe now?")
    assert "full name and unit number" in t.reply and len(run.seen) == 1


@pytest.mark.asyncio
async def test_maintenance_no_longer_identifies_by_name_or_unit(monkeypatch, units):
    from app.core_workflows.maintenance.nodes.receptionist_node import receptionist_node
    from app.core_workflows.maintenance.nodes.request_builder_node import request_builder_node
    from langchain_core.messages import HumanMessage
    state = {"user_id": "+15125550999", "tenant_identity": "Sarah Mitchell", "property_unit": "12B",
             "messages": [HumanMessage(content="my AC is broken in Unit 12B, I'm Sarah Mitchell")]}
    assert await receptionist_node(state) == {}
    built = await request_builder_node(state)
    assert built["db_tenant_id"] is None and built["ticket_payload"]["tenant_id"] is None
    assert [c[0] for c in units.calls] == ["lookup_tenant"]   # only the registered contact
