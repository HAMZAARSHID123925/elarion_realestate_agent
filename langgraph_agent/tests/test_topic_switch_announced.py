"""P11-17 (live WhatsApp, 17 Dec): with yesterday's leak request still open (waiting on
"is it OK for them to let themselves in?"), "I have some questions about policy" was
read as part of the leak request and got "Where in your home is it...?". A message that
only announces a question now leaves the open workflow for the FAQ, without the LLM."""
import pytest

import app.topic_switch as ts

PERM_Q = "Thanks. If you're out when the technician comes, is it OK for them to let themselves in?"


class NoLLM:
    async def ainvoke(self, *a, **k):
        raise AssertionError("the LLM must not be called for this message")


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.setattr(ts, "_llm", lambda: NoLLM())


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["I have some questions about policy", "yaa i how some questions about policy",
                                  "can I ask you something?", "I have a question about parking",
                                  "quick question about the gym"])
async def test_announced_question_leaves_maintenance_for_faq(text):
    d = await ts.classify_against_workflow("maintenance", PERM_Q, text)
    assert d.switch and d.topic == "faq"


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["I have a question about the leak", "I need help with maintenance",
                                  "quick question about the repair"])
async def test_announced_repair_topic_keeps_the_open_request(text):
    assert not (await ts.classify_against_workflow("maintenance", PERM_Q, text)).switch


@pytest.mark.asyncio
async def test_announced_rent_question_stays_in_rent():
    assert not (await ts.classify_against_workflow("rent_reminder", "Your balance is PKR 55,000.",
                                                    "I have a question about my rent")).switch


@pytest.mark.asyncio
async def test_policy_word_switches_to_faq():
    d = await ts.classify_against_workflow("maintenance", PERM_Q, "what is your policy on painting the walls")
    assert d.switch and d.topic == "faq"


@pytest.mark.asyncio
async def test_real_answers_still_continue():
    for text in ("yes they can come in", "no", "it's in the kitchen since yesterday"):
        assert not (await ts.classify_against_workflow("maintenance", PERM_Q, text)).switch
