"""
rag_generate_node (P6-4): answers ONLY from the retrieved excerpts of the
tenant's own company documents, and says how much of the question they cover.

  full    -> the answer, then "(Source: <document>, <section>)" added by code
  partial -> the supported part, and the rest is handed to staff
  none    -> no answer at all: staff are asked (FAQ_HANDOFF)

The model never names sources itself, so a source in a reply is always a
document that was really retrieved.
"""
import logging
import re
from typing import Any, Dict, List

from app.core_workflows.faq.state import FAQState
from app.core_workflows.faq.schemas import GroundedAnswer
from app.core_workflows.faq.nodes.common import structured_call

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You answer a tenant's question for a property management company, using ONLY the
numbered excerpts from that company's own policy documents.

Rules:
- Use only facts the excerpts state. Do not use outside knowledge, laws, typical practice or assumptions.
- If the excerpts are only on a related topic and do not actually answer the question, coverage is "none".
  Example: a question about bike storage is NOT answered by an excerpt about parking spaces.
- If they answer part of the question, coverage is "partial": answer only that part and put the rest in not_covered.
- You may work out a simple result when an excerpt gives the rule (for example a late fee for a given day).
  Write the sum out first and the total after it, e.g. "$50 + $10 + $10 = $70", and check the total
  is that sum before you state it.
- Never promise exceptions, approvals or anything the excerpts don't say. Do not invent phone numbers, prices or dates.
- Write 1 to 4 short sentences in plain English, speaking to the tenant as "you".
- Do not mention "excerpts", and do not cite sources: the system adds the source.
- If the question could mean two things, answer each meaning the excerpts cover, briefly."""


def _context(chunks: List[Dict[str, Any]]) -> str:
    return "\n\n".join(f"[{i}] {c['source']}" + (f" - {c['section']}" if c.get("section") else "") + f"\n{c['text']}"
                       for i, c in enumerate(chunks, 1))


def source_line(sources: List[Dict[str, Any]]) -> str:
    names = []
    for s in sources:
        name = s["title"] + (f", {s['section']}" if s.get("section") else "")
        if name not in names:
            names.append(name)
    names = names[:2]
    return f"(Source{'s' if len(names) > 1 else ''}: {'; '.join(names)})" if names else ""


def _clean(text: str) -> str:
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"\s*\((?:source|sources)\s*:[^)]*\)\s*$", "", text.strip(), flags=re.IGNORECASE)
    return re.sub(r"\[\d+\]", "", text).strip()


async def rag_generate_node(state: FAQState) -> dict:
    query = state["user_query"]
    chunks = state.get("rag_context") or []
    prev = state.get("previous_question")
    question = f"(Earlier question, for context: {prev})\nQuestion: {query}" if prev else f"Question: {query}"

    result: GroundedAnswer = await structured_call(
        [{"role": "system", "content": SYSTEM_PROMPT},
         {"role": "user", "content": f"Excerpts:\n{_context(chunks)}\n\n{question}"}],
        GroundedAnswer,
    )
    answer = _clean(result.answer)
    used = [n for n in (result.excerpts_used or []) if 1 <= n <= len(chunks)]
    logger.info("[FAQ] coverage=%s used=%s for %r", result.coverage, used, query[:80])

    if result.coverage == "none" or not answer:
        return {"escalate": True, "coverage": "none", "knowledge_answer": None, "sources": [],
                "escalation_reason": "The company's documents don't answer this question."}
    if not used:  # an answer must rest on something that was retrieved
        used = [1]
    sources = [{"title": chunks[n - 1]["source"], "section": chunks[n - 1].get("section"),
                "doc_id": chunks[n - 1].get("doc_id")} for n in used]
    text = f"{answer} {source_line(sources)}".strip()
    out = {"knowledge_answer": text, "sources": sources, "coverage": result.coverage,
           "messages": [{"role": "assistant", "content": text}]}
    if result.coverage == "partial":
        out.update({"escalate": True, "not_covered": (result.not_covered or "").strip() or None,
                    "escalation_reason": "Only part of the question is answered by the company's documents."})
    else:
        out["escalate"] = False
    return out
