"""P11-19..P11-22, from the live WhatsApp retest on 17 Dec (16 hours after the
leaking-sink chat). The exact transcript:

  1. "I have some questions about policy"          -> was: "Where in your home is it...?" (stale leak flow)
  2. "No I have maintenance issue my kitchen sink is leaking" -> was: "And when did it start?" (no acknowledgement)
  3. "I need a technician, can you confirm it" (sent twice)  -> took ~2 minutes
  4. "No have some questions about policy"         -> was: FAQ search, escalation, leak request closed

No network, no LLM: the graph is a fake that records what the workflow would get."""
from datetime import datetime, timedelta, timezone

import pytest

import app.pipeline as pipeline
import app.topic_switch as ts
from tests.test_topic_switch import FakeGraph, NoLLM, PROFILE, _run

LEAK = {"issue_category": "plumbing", "issue_description": "kitchen sink leaking", "issue_location": "kitchen",
        "urgency": "high", "last_asked_slot": "permission_to_enter"}
PERM_Q = "Yes, I'll put in a request for a plumber. Quick question first: if you're out when the technician comes, is it OK for them to let themselves in?"


def _leak_thread(hours_ago: float, **extra):
    at = (datetime.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()
    values = {"active_department": "maintenance", "department_result": dict(LEAK), "final_response": PERM_Q,
              "user_profile": PROFILE, **extra}
    return FakeGraph(values, created_at=at)


# --- A + B + C: turn 1, 16 hours later ---------------------------------------

@pytest.mark.asyncio
async def test_turn1_policy_question_16h_later_is_fresh_not_the_leak_flow(monkeypatch):
    g = _leak_thread(16)
    result = await _run(monkeypatch, g, "I have some questions about policy")
    sent = g.invoked[0]
    assert sent["active_department"] is None and sent["department_result"] is None   # the leak flow did not consume it
    assert sent["parked_request"]["summary"] == "plumber request for your kitchen sink"  # D: kept, not closed
    assert "should I keep the plumber request for your kitchen sink open?" in result["final_response"]
    assert "closed it" not in result["final_response"]


def test_two_hours_of_silence_makes_a_workflow_stale():
    now = datetime(2026, 12, 17, 10, tzinfo=timezone.utc)
    assert ts.draft_expired("maintenance", (now - timedelta(hours=2, minutes=1)).isoformat(), now)
    assert not ts.draft_expired("maintenance", (now - timedelta(minutes=90)).isoformat(), now)
    assert ts.draft_expired("faq", (now - timedelta(hours=3)).isoformat(), now)
    assert not ts.draft_expired("rent_renewal", (now - timedelta(days=3)).isoformat(), now)


@pytest.mark.asyncio
async def test_stale_leak_with_an_ambiguous_message_asks_if_it_is_still_an_issue(monkeypatch):
    g = _leak_thread(16)

    class Continues:
        async def ainvoke(self, *a, **k):
            from types import SimpleNamespace
            return SimpleNamespace(content='{"continues": true, "topic": "maintenance"}')
    result = await _run(monkeypatch, g, "the water is on the floor again", llm=Continues())
    assert not g.invoked                       # nothing consumed by the stale workflow
    assert "Last time (16 hours ago) you mentioned kitchen sink leaking. Is that still an issue?" in result["final_response"]
    assert {"draft_prompt_pending": True} in g.updates


@pytest.mark.asyncio
async def test_yes_after_still_an_issue_carries_on_with_the_last_question(monkeypatch):
    g = _leak_thread(16, draft_prompt_pending=True)
    result = await _run(monkeypatch, g, "yes still leaking")
    assert result["final_response"] == f"OK, let's carry on with that request. {PERM_Q}"


@pytest.mark.asyncio
async def test_stale_workflow_without_a_reported_issue_is_simply_dropped(monkeypatch):
    g = _leak_thread(5)
    g.values["department_result"] = {"last_asked_slot": "issue_description"}
    result = await _run(monkeypatch, g, "I have some questions about policy")
    assert g.invoked[0]["active_department"] is None and "parked_request" not in g.invoked[0]
    assert "keep" not in result["final_response"]


# --- D: turn 4, a topic change never closes a real issue ----------------------

@pytest.mark.asyncio
async def test_turn4_policy_question_mid_leak_parks_the_request(monkeypatch):
    g = _leak_thread(0.05)
    result = await _run(monkeypatch, g, "No have some questions about policy")
    assert g.invoked[0]["active_department"] is None
    assert g.invoked[0]["parked_request"]["result"]["issue_description"] == "kitchen sink leaking"
    assert result["final_response"].endswith("Also, should I keep the plumber request for your kitchen sink open? Just reply keep or close.")


@pytest.mark.asyncio
async def test_keep_restores_the_parked_request_and_reasks(monkeypatch):
    parked = {"department": "maintenance", "result": dict(LEAK), "summary": "plumber request for your kitchen sink",
              "question": PERM_Q, "asked": True}
    g = FakeGraph({"active_department": None, "parked_request": parked, "final_response": "x", "user_profile": PROFILE})
    result = await _run(monkeypatch, g, "yes")
    assert result["final_response"].startswith("OK, I'll keep the plumber request for your kitchen sink open")
    assert PERM_Q in result["final_response"]
    assert g.updates[0]["active_department"] == "maintenance" and g.updates[0]["parked_request"] is None
    assert not g.invoked


@pytest.mark.asyncio
async def test_close_closes_only_when_the_tenant_says_so(monkeypatch):
    parked = {"department": "maintenance", "result": dict(LEAK), "summary": "plumber request for your kitchen sink",
              "question": PERM_Q, "asked": True}
    g = FakeGraph({"active_department": None, "parked_request": parked, "final_response": "x", "user_profile": PROFILE})
    result = await _run(monkeypatch, g, "close it")
    assert result["final_response"].startswith("OK, I've closed the plumber request for your kitchen sink")
    assert g.updates == [{"parked_request": None}]


@pytest.mark.asyncio
async def test_bare_yes_later_does_not_restore_the_parked_request(monkeypatch):
    parked = {"department": "maintenance", "result": dict(LEAK), "summary": "plumber request for your kitchen sink",
              "question": PERM_Q, "asked": False}
    g = FakeGraph({"active_department": None, "parked_request": parked, "final_response": "x", "user_profile": PROFILE})
    await _run(monkeypatch, g, "yes")
    assert g.invoked and not g.updates          # handled as a normal message, parked request untouched


@pytest.mark.asyncio
async def test_other_message_after_the_question_keeps_it_parked_but_stops_bare_yes(monkeypatch):
    parked = {"department": "maintenance", "result": dict(LEAK), "summary": "plumber request for your kitchen sink",
              "question": PERM_Q, "asked": True}
    g = FakeGraph({"active_department": None, "parked_request": parked, "final_response": "x", "user_profile": PROFILE})
    await _run(monkeypatch, g, "what is the pet policy")
    assert g.invoked[0]["parked_request"]["asked"] is False


# --- F: turn 2 is acknowledged -------------------------------------------------

def test_turn2_follow_up_question_acknowledges_what_the_tenant_said():
    from app.core_workflows.maintenance.nodes.validation_node import _with_request_ack
    out = _with_request_ack("And when did it start?", {"issue_location": "kitchen"},
                            "No I have maintenance issue my kitchen sink is leaking", first=False)
    assert out == "Thanks, I've noted it's in the kitchen. When did it start?"
    assert _with_request_ack("And when did it start?", {}, "ok", first=False) == "And when did it start?"


# --- E: the same text twice is answered once; latency target ------------------

def test_turn3_same_text_twice_is_answered_once():
    import input_channels.whatsapp_server as wa
    wa._recent_texts.clear()
    text = "I need a technician, can you confirm it"
    assert not wa._repeat_of_recent("923710151072", text)
    assert wa._repeat_of_recent("923710151072", text + "?")          # first still being handled
    wa._mark_text("923710151072", text, "answered")
    assert wa._repeat_of_recent("923710151072", text)                  # answered moments ago
    assert not wa._repeat_of_recent("923245096264", text)              # another tenant


def test_repeat_after_a_failed_first_attempt_is_handled():
    import input_channels.whatsapp_server as wa
    wa._recent_texts.clear()
    text = "I need a technician, can you confirm it"
    assert not wa._repeat_of_recent("923710151072", text)
    wa._mark_text("923710151072", text, "failed")
    assert not wa._repeat_of_recent("923710151072", text)


def test_repeat_window_expires():
    import input_channels.whatsapp_server as wa
    wa._recent_texts.clear()
    wa._recent_texts[wa._text_key("923710151072", "hi there friend")] = {"at": 0, "state": "answered"}
    assert not wa._repeat_of_recent("923710151072", "hi there friend")
    assert wa.REPLY_TARGET_SECONDS == 5.0


def test_combined_reask_never_says_and_and():
    """A/B baseline run, 17 Dec: "Is it still leaking right now? And and when did it start?"."""
    from app.core_workflows.maintenance.nodes.validation_node import _recheck_and_next
    out = _recheck_and_next({"issue_location": "kitchen", "issue_description": "kitchen sink leaking"}, "leak", "issue_since")
    assert "And and" not in out and out.endswith("And when did it start?")
