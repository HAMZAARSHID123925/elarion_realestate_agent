"""P11-4: the voice layer rewrites replies naturally but may not add facts or claim
actions; every required fact must still be there, otherwise the template is sent.
The model is a fake; no network."""
import asyncio
from types import SimpleNamespace

import pytest

from app import persona
from app import voice_layer as vl

TEMPLATE = ("Thanks, Sarah. I've logged this as ticket #TKT-9f3a21. It's on our maintenance board for a "
            "coordinator to assign a technician, and I'll message you here as soon as that's done.")
RENT = "Your rent of PKR 50,000 is due on 1 January 2027. Would you like the payment details?"
AVA = {"assistant_name": "Ava", "assistant_tone": "warm", "company_name": "Maple Ridge Properties"}


@pytest.fixture
def model(monkeypatch):
    monkeypatch.setenv("VOICE_LAYER_ENABLED", "true")
    state = SimpleNamespace(reply=None, error=None, delay=0, prompts=[])

    class LLM:
        async def ainvoke(self, text):
            state.prompts.append(text)
            if state.delay:
                await asyncio.sleep(state.delay)
            if state.error:
                raise state.error
            return SimpleNamespace(content=state.reply)

    async def persona_for(profile, meta=None):
        return AVA
    monkeypatch.setattr(vl, "_llm", lambda: LLM())
    monkeypatch.setattr(persona, "persona_for", persona_for)
    return state


def _polish(text, **kw):
    kw.setdefault("channel", "whatsapp")
    kw.setdefault("profile", {"status": "known", "name": "Sarah Mitchell"})
    return asyncio.run(vl.polish(text, **kw))


def test_a_faithful_rewrite_is_used(model):
    model.reply = ("Thanks Sarah! Your ticket #TKT-9f3a21 is logged and on our maintenance board, so a coordinator "
                   "can assign a technician. I'll message you here once that's done.")
    assert _polish(TEMPLATE) == model.reply
    p = model.prompts[0]
    assert "Ava" in p and "Maple Ridge Properties" in p and "warm" in p and "Do not add" in p


@pytest.mark.parametrize("bad,why", [
    ("Thanks Sarah! Your request is logged and a coordinator will assign a technician soon.", "dropped ticket"),
    ("Thanks Sarah! Ticket #TKT-9f3a21 is logged; a technician will come at 3pm.", "new time"),
    ("Thanks Sarah! Ticket #TKT-9f3a21 is logged and a technician is scheduled for you.", "claims an action"),
    ("Thanks Sarah! Ticket #TKT-9f3a21 is logged and it'll be fixed tomorrow.", "promise + time"),
    ("Thanks Sarah! Ticket #TKT-9f3a21 is on our board. Anything else I can help with?", "new question"),
    ("", "empty"),
    ("**Ticket #TKT-9f3a21** logged on our maintenance board for a coordinator to assign.", "markdown"),
    # P11-8, found in the S1 transcript: a greeting mid-conversation, and "arrives" slipping past "arrive"
    ("Hi Sarah, thanks! Ticket #TKT-9f3a21 is logged and on our maintenance board for a coordinator.", "added greeting"),
    ("Thanks Sarah! Ticket #TKT-9f3a21 is logged and the technician arrives soon.", "claims arrival"),
])
def test_unsafe_rewrites_fall_back_to_the_template(model, bad, why):
    model.reply = bad
    assert _polish(TEMPLATE) == TEMPLATE, why


def test_amounts_dates_and_questions_must_survive(model):
    model.reply = "Your rent of PKR 50,000 is due on 1 January 2027. Want me to send the payment details?"
    assert _polish(RENT) == model.reply
    for bad in ["Your rent of PKR 5,000 is due on 1 January 2027. Want the payment details?",      # wrong amount
                "Your rent of $50,000 is due on 1 January 2027. Want the payment details?",        # currency changed
                "Your rent of PKR 50,000 is due on 1 February 2027. Want the payment details?",    # date changed
                "Your rent of PKR 50,000 is due on 1 January 2027."]:                              # question dropped
        model.reply = bad
        assert _polish(RENT) == RENT, bad


def test_model_errors_and_slowness_keep_the_template(model, monkeypatch):
    model.error = RuntimeError("rate limited")
    assert _polish(TEMPLATE) == TEMPLATE
    model.error, model.delay, model.reply = None, 0.3, TEMPLATE.replace("Thanks,", "Thank you,")
    monkeypatch.setenv("VOICE_LAYER_TIMEOUT", "0.05")
    assert _polish(TEMPLATE) == TEMPLATE


def test_never_rewritten(model, monkeypatch):
    model.reply = "something else entirely, 911"
    emergency = "This sounds like an emergency. I'm alerting our property team now. If you smell gas, leave and call 911."
    assert _polish(emergency, escalation={"reason": "EMERGENCY"}) == emergency
    assert _polish("Pet deposit is $400 (Source: SAMPLE Pet Policy).", department="faq") == \
        "Pet deposit is $400 (Source: SAMPLE Pet Policy)."
    assert _polish("Thanks, Sarah.") == "Thanks, Sarah."            # too short to bother
    monkeypatch.setenv("VOICE_LAYER_ENABLED", "false")
    assert _polish(TEMPLATE) == TEMPLATE
    monkeypatch.setenv("VOICE_LAYER_ENABLED", "true")
    monkeypatch.setenv("VOICE_LAYER_CHANNELS", "whatsapp")
    assert _polish(TEMPLATE, channel="vapi") == TEMPLATE
    assert model.prompts == []


def test_voice_must_stay_short(model):
    model.reply = TEMPLATE + " We really appreciate your patience and we're always here for you, day or night."
    assert _polish(TEMPLATE, channel="vapi") == TEMPLATE
    assert "spoken on a phone call" in vl.prompt(TEMPLATE, AVA, "vapi", "Sarah")


def test_facts_found_in_a_template():
    f = vl.facts("ticket #TKT-9f3a21, PKR 50,000 on 1 January 2027; call 1122 or a@b.com")
    for need in ("TKT-9f3a21", "50,000", "1122", "PKR", "a@b.com", "January"):
        assert any(need in x for x in f), need
