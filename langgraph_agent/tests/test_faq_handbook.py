"""10 tenant questions answered from the SAMPLE tenant handbooks (database/samples/knowledge/
c-sample-us and c-sample-uk), on the dev branch with the real index and LLM: each answer must
state the handbook's fact and name the handbook section. Plus: each company only ever gets its
own handbook (no LLM needed)."""
import asyncio
import os
import re

import pytest

dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")
US, UK = "C-SAMPLE-US", "C-SAMPLE-UK"

QUESTIONS = [
    # (company, question, facts that must appear (regex, any order), section that must be cited)
    (US, "When is my rent due, and when does it count as late?", [r"\b1st\b|first", r"\b5th\b|fifth"], r"(1\. Rent amount|3\. Late fees)"),
    (US, "If I pay my rent on the 8th, how much is the late fee?", [r"\$70\b"], r"3\. Late fees"),
    (US, "Can I pay rent with a credit card?", [r"2\.5\s?%"], r"2\. Payment methods"),
    (US, "How much is the security deposit?", [r"(one|1) month['’]?s rent"], r"4\. Security deposit"),
    (US, "Can I keep a dog in my apartment?", [r"50\s?(lb|pounds?)", r"\$300|\$25"], r"5\. Pets"),
    (US, "What are the quiet hours?", [r"10(:00)?\s?pm", r"7(:00)?\s?am"], r"7\. Noise"),
    (US, "Can I smoke on my balcony?", [r"\bno\b|not allowed|smoke-free|isn'?t allowed|not permitted"], r"9\. Smoking"),
    (US, "How much notice do you give before entering my apartment?", [r"24\s?hours?"], r"11\. Landlord entry"),
    (UK, "How much is the tenancy deposit?", [r"five weeks|5 weeks"], r"4\. Tenancy deposit"),
    (UK, "What happens if my rent is late?", [r"3\s?%", r"14 days"], r"3\. Late rent"),
]
RESULTS = []


def _ask(company, text):
    from app.core_workflows.faq.graph import build_faq_graph
    import app.department_nodes as dn
    state = {**dn.FAQ_TURN_RESET, "messages": [], "user_query": text, "company_id": company,
             "company_name": None, "currency": None}
    return asyncio.run(build_faq_graph().ainvoke(state, {"configurable": {"thread_id": f"pytest-hb-{company}-{text[:24]}"}}))


@dev
@pytest.mark.parametrize("company,question,facts,section", QUESTIONS, ids=[q[1][:40] for q in QUESTIONS])
def test_handbook_question(company, question, facts, section):
    import time
    time.sleep(float(os.getenv("FAQ_TEST_PAUSE", "0")))  # Groq free tier: ~8k tokens a minute
    out = _ask(company, question)
    reply = out.get("final_response") or ""
    RESULTS.append((company, question, reply))
    print(f"\n[{company}] {question}\n  -> {reply}")
    assert out.get("escalate") is False, reply
    for f in facts:
        assert re.search(f, reply, re.IGNORECASE), f"missing {f!r}: {reply}"
    assert re.search(r"\(Sources?: SAMPLE Tenant", reply), reply
    assert re.search(section, reply), f"section {section!r} not cited: {reply}"


@dev
def test_each_company_only_searches_its_own_handbook():
    from app.knowledge import store

    async def run():
        us = await store.search(US, "How much is the pet fee for a dog?", top_k=5)
        uk = await store.search(UK, "How much is the pet fee for a dog?", top_k=5)
        default = await store.search("C-DEFAULT", "How much is the pet fee for a dog?", top_k=5)
        return us, uk, default
    us, uk, default = asyncio.run(run())
    assert us and all(c["source"] == "SAMPLE Tenant Policy Handbook (US)" for c in us)
    assert uk and all(c["source"] == "SAMPLE Tenant Handbook (UK)" for c in uk)
    assert not any("$300" in c["text"] for c in uk)
    # C-DEFAULT has its own copy of the US handbook (dev, 17 Dec), never C-DEMO-US's documents
    assert default and all(c["source"] == "SAMPLE Tenant Policy Handbook (US)" for c in default)
