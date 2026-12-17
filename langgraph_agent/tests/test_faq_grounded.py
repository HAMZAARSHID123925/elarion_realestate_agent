"""P6-4: FAQ answers come only from the asking tenant's company documents and
name their source; nothing relevant or not supported -> no guess, a hand-off
(FAQ_HANDOFF) instead; per-turn FAQ state never leaks into the next turn."""
import asyncio
import os

import pytest

from app.core_workflows.faq.nodes import compose_response_node as compose
from app.core_workflows.faq.nodes import rag_generate_node as gen
from app.core_workflows.faq.nodes import rag_retrieve_node as ret
from app.core_workflows.faq.schemas import GroundedAnswer

CHUNKS = [{"text": "Each pet requires a refundable pet deposit of $400 and monthly pet rent of $35.",
           "source": "SAMPLE Pet Policy", "section": "2. Pet fees", "doc_id": 27, "score": 0.74},
          {"text": "Up to two pets are allowed per apartment.", "source": "SAMPLE Pet Policy",
           "section": "1. Pets allowed", "doc_id": 27, "score": 0.67}]


def run(coro):
    return asyncio.run(coro)


def test_retrieve_hands_off_when_company_has_no_documents(monkeypatch):
    async def search(company, q, top_k=6):
        return []

    async def live(company):
        return {}
    monkeypatch.setattr(ret.store, "search", search)
    monkeypatch.setattr(ret.store, "live_versions", live)
    out = run(ret.rag_retrieve_node({"user_query": "Where do guests park?", "company_id": "C-DEFAULT"}))
    assert out["escalate"] and out["coverage"] == "no_documents"


def test_retrieve_hands_off_below_threshold_and_passes_above(monkeypatch):
    seen = {}

    async def search(company, q, top_k=6):
        seen["company"], seen["q"] = company, q
        return [{**CHUNKS[0], "score": 0.40}]
    monkeypatch.setattr(ret.store, "search", search)
    out = run(ret.rag_retrieve_node({"user_query": "capital of France?", "company_id": "C-DEMO-US"}))
    assert out["escalate"] and out["coverage"] == "not_found" and seen["company"] == "C-DEMO-US"

    async def search_ok(company, q, top_k=6):
        seen["q"] = q
        return CHUNKS
    monkeypatch.setattr(ret.store, "search", search_ok)
    out = run(ret.rag_retrieve_node({"user_query": "and for cats?", "company_id": "C-DEMO-US",
                                     "previous_question": "How much is the pet deposit for a dog?"}))
    assert out["escalate"] is False and seen["q"] == "How much is the pet deposit for a dog? and for cats?"


def _fake_answer(monkeypatch, answer: GroundedAnswer):
    async def call(messages, schema):
        assert schema is GroundedAnswer
        return answer
    monkeypatch.setattr(gen, "structured_call", call)


def test_full_answer_names_the_retrieved_source(monkeypatch):
    _fake_answer(monkeypatch, GroundedAnswer(coverage="full", answer="The pet deposit is $400 per pet. (Source: made up)",
                                             excerpts_used=[1]))
    out = run(gen.rag_generate_node({"user_query": "pet deposit?", "rag_context": CHUNKS}))
    assert out["escalate"] is False
    assert out["knowledge_answer"] == "The pet deposit is $400 per pet. (Source: SAMPLE Pet Policy, 2. Pet fees)"


def test_answer_without_named_excerpt_still_cites_what_was_retrieved(monkeypatch):
    _fake_answer(monkeypatch, GroundedAnswer(coverage="full", answer="Up to two pets.", excerpts_used=[9]))
    out = run(gen.rag_generate_node({"user_query": "how many pets?", "rag_context": CHUNKS}))
    assert out["knowledge_answer"].endswith("(Source: SAMPLE Pet Policy, 2. Pet fees)")


def test_unsupported_answer_is_not_given(monkeypatch):
    _fake_answer(monkeypatch, GroundedAnswer(coverage="none", answer="Probably yes.", excerpts_used=[]))
    out = run(gen.rag_generate_node({"user_query": "Can I keep a snake?", "rag_context": CHUNKS}))
    assert out["escalate"] and out["knowledge_answer"] is None and out["coverage"] == "none"
    reply = compose.compose_response_node({**out})["final_response"]
    assert reply == compose.HANDOFF_REPLY and "Probably" not in reply


def test_partial_answer_keeps_the_supported_part_and_hands_off_the_rest(monkeypatch):
    _fake_answer(monkeypatch, GroundedAnswer(coverage="partial", answer="The pet deposit is $400 per pet.",
                                             excerpts_used=[1], not_covered="whether the pet park is fenced"))
    out = run(gen.rag_generate_node({"user_query": "pet deposit and is the pet park fenced?", "rag_context": CHUNKS}))
    assert out["escalate"] and out["coverage"] == "partial"
    reply = compose.compose_response_node(out)["final_response"]
    assert reply.startswith("The pet deposit is $400 per pet. (Source: SAMPLE Pet Policy, 2. Pet fees)")
    assert "the rest (whether the pet park is fenced)" in reply and "passed that part to our team" in reply


class _CaptureGraph:
    def __init__(self, result):
        self.result, self.inputs = result, []

    async def ainvoke(self, sub_input, config):
        self.inputs.append(sub_input)
        return self.result


def _req(text):
    from app.orchestrator.schemas import UnifiedRequest
    return UnifiedRequest(channel="whatsapp", user_id="+15550001", raw_text=text, channel_metadata={})


def test_run_faq_resets_turn_keys_and_hands_off_with_details(monkeypatch):
    import app.department_nodes as dn
    g = _CaptureGraph({"escalate": True, "coverage": "none", "final_response": compose.HANDOFF_REPLY,
                       "rag_context": CHUNKS})

    async def get_graph():
        return g

    async def ctx(state):
        return {"company_id": "C-DEMO-US", "company_name": "Demo company (US)", "currency": "USD"}
    monkeypatch.setattr(dn, "_get_faq_graph", get_graph)
    monkeypatch.setattr(dn, "faq_context", ctx)
    state = {"request": _req("Can I keep a snake?"),
             # P11-12: the tenant was already asked to rephrase once, so this miss goes to staff
             "department_result": {"faq_turn": True, "user_query": "How much is the pet deposit?", "rephrase_asked": True}}
    out = run(dn.run_faq(state, {}))
    sent = g.inputs[0]
    assert sent["knowledge_answer"] is None and sent["recommendation_text"] is None and sent["sources"] == []
    assert sent["company_id"] == "C-DEMO-US" and sent["previous_question"] == "How much is the pet deposit?"
    esc = out["escalation"]
    assert esc["reason"] == "FAQ_HANDOFF" and "Demo company (US)" in esc["summary"]
    assert "(asked first as: How much is the pet deposit?)" in esc["summary"]
    assert esc["details"]["company_id"] == "C-DEMO-US" and esc["details"]["coverage"] == "none"
    assert esc["details"]["closest_document"].startswith("SAMPLE Pet Policy / 2. Pet fees")
    assert out["department_result"]["faq_turn"] is True and out["active_department"] is None


def test_long_message_is_not_treated_as_follow_up():
    import app.department_nodes as dn
    state = {"department_result": {"faq_turn": True, "user_query": "pet deposit?"}}
    assert dn.faq_previous_question(state, "What are the quiet hours in the building on weekends please?") is None
    assert dn.faq_previous_question({"department_result": {"renewal_status": "X"}}, "and cats?") is None


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


def _graph_turn(company, text):
    from app.core_workflows.faq.graph import build_faq_graph
    import app.department_nodes as dn
    g = build_faq_graph()
    state = {**dn.FAQ_TURN_RESET, "messages": [], "user_query": text, "company_id": company,
             "company_name": None, "currency": None}
    return asyncio.run(g.ainvoke(state, {"configurable": {"thread_id": f"pytest-{company}-{text[:20]}"}}))


@dev
def test_real_answer_from_the_sample_documents():
    out = _graph_turn("C-DEMO-US", "How much is the pet deposit?")
    assert out["escalate"] is False and "$400" in out["final_response"]
    assert "(Source: SAMPLE Pet Policy" in out["final_response"]


@dev
def test_real_question_not_in_documents_is_handed_off():
    out = _graph_turn("C-DEMO-US", "Is there a bike storage room?")
    assert out["escalate"] is True and out["final_response"] == compose.HANDOFF_REPLY


@dev
def test_other_company_never_gets_these_documents():
    # C-DEFAULT has its own SAMPLE handbook on dev since 17 Dec (pet FEE $300, no pet deposit);
    # it must never get C-DEMO-US's "$400 pet deposit".
    out = _graph_turn("C-DEFAULT", "How much is the pet deposit?")
    assert "$400" not in out["final_response"] and "SAMPLE Pet Policy" not in out["final_response"]
    assert all(s["title"] != "SAMPLE Pet Policy" for s in out.get("sources") or [])


def test_llm_has_room_to_reason_and_answer():
    from app.core_workflows.faq.nodes import common
    assert common.get_llm().max_tokens >= 1200   # P6-12: 400 cut longer answers off mid-JSON


@dev
def test_real_partly_covered_question_is_not_cut_off():
    from app.department_nodes import FAQ_UNAVAILABLE_REPLY
    out = _graph_turn("C-DEMO-US", "How much is the pet deposit, and can I keep a pet snake?")
    assert out["final_response"] != FAQ_UNAVAILABLE_REPLY and "$400" in out["final_response"]
    assert "(Source" in out["final_response"]
