"""P11-12: a message that only announces a question ("I have some questions about
policy") gets an open question back: no document search, no escalation. A real
question the documents don't cover gets ONE request to rephrase; only a second
miss goes to staff (with both wordings)."""
import pytest

import app.department_nodes as dn
from app.core_workflows.faq.topic_only import open_question, topic_only
from app.escalations import FAQ_HANDOFF
from app.orchestrator.schemas import UnifiedRequest


@pytest.mark.parametrize("text,topic", [
    ("yaa i how some questions about policy", "policy"),          # the live WhatsApp message (typo included)
    ("okay , will i ask some questions ?", ""),                    # the earlier live message
    ("I have some questions about policy", "policy"),
    ("I have a question", ""),
    ("i have few questions regarding my lease", "my lease"),
    ("We've got a couple of queries about parking", "parking"),
    ("Can I ask you something?", ""),
    ("can i ask a few questions about the rules", "the rules"),
    ("I want to ask something about rent", "rent"),
    ("I need help with maintenance", "maintenance"),
    ("i need some help", ""),
    ("Quick question about pets", "pets"),
    ("hi, question", ""),
])
def test_topic_only_messages(text, topic):
    assert topic_only(text) == topic


@pytest.mark.parametrize("text", [
    "Are pets allowed?",
    "I have a question: are cats allowed in the building?",
    "I have a problem with my sink",
    "I want to know about the pet policy",
    "Can I ask for an extension on my lease until March?",
    "What is the late fee for rent?",
    "my sink is leaking",
    "I need help, water is pouring from the ceiling",
    "Do you have any 2 bedroom apartments in Lahore?",
    "I have some questions about the parking rules because my car was towed yesterday from bay 4",
])
def test_real_messages_are_not_caught(text):
    assert topic_only(text) is None


def test_open_question_wording():
    assert open_question("") == "Sure, go ahead. What would you like to know?"
    assert open_question("policy") == "Sure, go ahead. What would you like to know about our policies?"
    assert open_question("my lease") == "Sure, go ahead. What would you like to know about your lease?"
    assert "What's the problem?" in open_question("maintenance")


class _Graph:
    def __init__(self, result):
        self.result, self.calls = result, 0

    async def ainvoke(self, sub_input, config):
        self.calls += 1
        return {**self.result, "user_query": sub_input["user_query"]}


def _req(text):
    return UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text=text, channel_metadata={})


@pytest.fixture
def graph(monkeypatch):
    g = _Graph({})

    async def get_graph():
        return g

    async def ctx(state):
        return {"company_id": "C-DEFAULT", "company_name": "Default company", "currency": "PKR"}
    monkeypatch.setattr(dn, "_get_faq_graph", get_graph)
    monkeypatch.setattr(dn, "faq_context", ctx)
    return g


MISS = {"escalate": True, "coverage": "not_found", "final_response": "I couldn't find the answer ... won't guess."}


@pytest.mark.asyncio
async def test_topic_only_is_not_searched_and_not_escalated(graph):
    out = await dn.run_faq({"request": _req("yaa i how some questions about policy")}, {})
    assert graph.calls == 0
    assert out["escalation"] is None
    assert out["final_response"] == "Sure, go ahead. What would you like to know about our policies?"
    assert out["department_result"]["awaiting_question"] is True


@pytest.mark.asyncio
async def test_first_miss_asks_to_rephrase_second_miss_escalates(graph):
    graph.result = MISS
    first = await dn.run_faq({"request": _req("Can I paint the walls purple?")}, {})
    assert first["escalation"] is None
    assert first["final_response"] == dn.REPHRASE_REPLY
    assert first["department_result"]["rephrase_asked"] is True

    second = await dn.run_faq({"request": _req("Am I allowed to repaint my flat?"),
                               "department_result": first["department_result"]}, {})
    esc = second["escalation"]
    assert esc["reason"] == FAQ_HANDOFF
    assert "Am I allowed to repaint my flat? (asked first as: Can I paint the walls purple?)" in esc["summary"]
    assert second["final_response"] == MISS["final_response"]
    assert second["department_result"]["rephrase_asked"] is False


@pytest.mark.asyncio
async def test_answer_after_rephrase_is_not_escalated(graph):
    graph.result = MISS
    first = await dn.run_faq({"request": _req("Can I paint the walls purple?")}, {})
    graph.result = {"escalate": False, "coverage": "full", "final_response": "Yes, with written approval."}
    second = await dn.run_faq({"request": _req("Am I allowed to repaint?"),
                               "department_result": first["department_result"]}, {})
    assert second["escalation"] is None and second["final_response"] == "Yes, with written approval."


@pytest.mark.asyncio
@pytest.mark.parametrize("coverage", ["partial", "search_failed"])
async def test_no_rephrase_when_it_cannot_help(graph, coverage):
    graph.result = {"escalate": True, "coverage": coverage, "final_response": "Passed to the team."}
    out = await dn.run_faq({"request": _req("Are pets allowed?")}, {})
    assert out["escalation"]["reason"] == FAQ_HANDOFF
    assert out["final_response"] == "Passed to the team."


@pytest.mark.asyncio
async def test_topic_only_after_a_rephrase_request_keeps_counting_fresh(graph):
    """An open question in between does not leave a stale rephrase flag behind."""
    graph.result = MISS
    first = await dn.run_faq({"request": _req("Can I paint the walls purple?")}, {})
    mid = await dn.run_faq({"request": _req("I have another question"), "department_result": first["department_result"]}, {})
    assert mid["escalation"] is None and not mid["department_result"].get("rephrase_asked")
    third = await dn.run_faq({"request": _req("Is there a gym?"), "department_result": mid["department_result"]}, {})
    assert third["escalation"] is None and third["final_response"] == dn.REPHRASE_REPLY


# P11-18 (live WhatsApp, 17 Dec): "No have some questions about policy" (no "I") went to
# the document search and was escalated straight away.
@pytest.mark.parametrize("text,topic", [("No have some questions about policy", "policy"),
                                        ("have a few questions", ""), ("got some queries about parking", "parking")])
def test_missing_subject_is_still_topic_only(text, topic):
    assert topic_only(text) == topic


def test_missing_subject_with_real_content_is_not_caught():
    assert topic_only("have some questions about why my deposit was not refunded after I moved out last year ok") is None



# P11-26: answer rule -- a miss says so honestly and OFFERS to ask the team.
@pytest.mark.asyncio
async def test_no_documents_offers_the_team_instead_of_handing_off(graph, monkeypatch):
    async def ctx(state):
        return {"company_id": "C-DEFAULT", "company_name": "Default company"}
    monkeypatch.setattr(dn, "faq_context", ctx)
    graph.result = {"escalate": True, "coverage": "no_documents", "final_response": "Passed to the team."}
    first = await dn.run_faq({"request": _req("i have a dog ,, and he want to living with me ???")}, {})
    assert first["escalation"] is None and first["final_response"] == dn.NO_DOCS_REPLY
    assert first["active_department"] == "faq"               # the answer to the offer comes back to the FAQ
    yes = await dn.run_faq({"request": _req("yes please"), "department_result": first["department_result"]}, {})
    assert yes["escalation"]["reason"] == FAQ_HANDOFF and yes["final_response"] == dn.ASKED_TEAM_REPLY
    assert "i have a dog" in yes["escalation"]["summary"] and "tenant asked for the team" in yes["escalation"]["summary"]
    assert yes["active_department"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("answer", ["no thanks", "No", "never mind"])
async def test_declining_the_offer_raises_nothing(graph, answer):
    graph.result = MISS
    first = await dn.run_faq({"request": _req("Can I paint the walls purple?")}, {})
    assert first["final_response"] == dn.REPHRASE_REPLY and "shall I ask our team" in first["final_response"]
    out = await dn.run_faq({"request": _req(answer), "department_result": first["department_result"]}, {})
    assert out["escalation"] is None and out["final_response"] == dn.DECLINED_REPLY


@pytest.mark.parametrize("text", ["yes", "ok", "ask the team", "please ask them", "haan ji", "go ahead"])
def test_offer_yes_words(text):
    assert dn._OFFER_YES.match(text)


@pytest.mark.parametrize("text", ["yes I have a dog", "can I ask about parking", "what about cats"])
def test_a_real_question_is_not_a_yes(text):
    assert not dn._OFFER_YES.match(text)
