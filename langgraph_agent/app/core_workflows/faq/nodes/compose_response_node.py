"""
compose_response_node: the single merge point every path goes through.

P6-4: an unanswered question is never guessed at. The reply says so and that
staff will answer (run_faq raises the FAQ_HANDOFF escalation and alert); a
partly answered question keeps the supported part and hands off the rest.
"""
from app.core_workflows.faq.state import FAQState

HANDOFF_REPLY = ("I couldn't find the answer to that in our policy documents, so I won't guess. I've passed your "
                 "question to our team, and someone will reply to you here.")
PARTIAL_SUFFIX = ("I couldn't find {what} in our policy documents, so I've passed that part to our team, and "
                  "someone will reply to you here.")
# kept for older imports
ESCALATION_TEMPLATE = HANDOFF_REPLY


def compose_response_node(state: FAQState) -> dict:
    parts = []
    if state.get("knowledge_answer"):
        parts.append(state["knowledge_answer"])
        if state.get("coverage") == "partial":
            what = state.get("not_covered")
            parts.append(PARTIAL_SUFFIX.format(what=f"the rest ({what.rstrip('.?')})" if what else "the rest"))
    elif state.get("escalate") and state.get("coverage") != "search_failed":
        parts.append(HANDOFF_REPLY)

    if state.get("recommendation_text"):
        parts.append(state["recommendation_text"])
    # a property question still missing a detail is asked even after a policy answer (MIXED)
    if state.get("clarify_question") and (not parts or state.get("missing_property_fields")):
        parts.append(state["clarify_question"])

    final_response = "\n\n".join(parts) if parts else "Sorry, I wasn't able to process that. Could you rephrase?"
    return {"final_response": final_response, "messages": [{"role": "assistant", "content": final_response}]}
