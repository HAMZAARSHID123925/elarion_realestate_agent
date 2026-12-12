"""P6-10: a malformed structured-output call (Groq tool_use_failed) no longer
turns an answerable or hand-off question into "I can't look that up right now".
A misnamed field holding a valid value is repaired; anything else is asked once
more with a reminder; nothing is guessed."""
import asyncio

import pytest

from app.core_workflows.faq.nodes import common
from app.core_workflows.faq.schemas import GroundedAnswer, IntentClassification

REAL_ERROR = ("Error code: 400 - {'error': {'message': \"Tool call validation failed: tool call validation failed: "
              "parameters for tool GroundedAnswer did not match schema: errors: [missing properties: 'coverage']\", "
              "'type': 'invalid_request_error', 'code': 'tool_use_failed', 'failed_generation': '{\"name\": "
              "\"GroundedAnswer\", \"arguments\": {\\n  \"answer\": \"\",\\n  \"full\": \"none\",\\n  "
              "\"excerpts_used\": []\\n}}'}}")


def test_failed_generation_is_read_from_the_real_error():
    assert common._failed_generation(Exception(REAL_ERROR)) == {"answer": "", "full": "none", "excerpts_used": []}
    assert common._failed_generation(Exception("rate limited")) is None


def test_misnamed_field_is_repaired_only_with_an_allowed_value():
    fixed = common.repair_arguments({"answer": "", "full": "none", "excerpts_used": []}, GroundedAnswer)
    assert fixed.coverage == "none" and fixed.answer == ""
    assert common.repair_arguments({"answer": "x", "full": "maybe"}, GroundedAnswer) is None      # not an option
    assert common.repair_arguments({"answer": "x", "a": "full", "b": "none"}, GroundedAnswer) is None  # ambiguous


class FakeLLM:
    def __init__(self, outcomes):
        self.outcomes, self.seen = list(outcomes), []

    def with_structured_output(self, schema):
        return self

    async def ainvoke(self, messages):
        self.seen.append(messages)
        out = self.outcomes.pop(0)
        if isinstance(out, Exception):
            raise out
        return out


@pytest.fixture
def no_queue(monkeypatch):
    monkeypatch.setattr(common, "HAS_GROQ_QUEUE", False)


def test_repair_needs_no_second_call(monkeypatch, no_queue):
    llm = FakeLLM([Exception(REAL_ERROR)])
    monkeypatch.setattr(common, "get_llm", lambda: llm)
    out = asyncio.run(common.structured_call([{"role": "user", "content": "bike room?"}], GroundedAnswer))
    assert out.coverage == "none" and len(llm.seen) == 1


def test_no_tool_call_is_asked_again_with_a_reminder(monkeypatch, no_queue):
    err = Exception("Error code: 400 - {'error': {'message': 'Tool choice is required, but model did not call a tool', "
                    "'type': 'invalid_request_error', 'code': 'tool_use_failed', 'failed_generation': 'Sure, we can focus on apartments.'}}")
    llm = FakeLLM([err, IntentClassification(intent="PROPERTY")])
    monkeypatch.setattr(common, "get_llm", lambda: llm)
    out = asyncio.run(common.structured_call([{"role": "user", "content": "what about apartments instead?"}], IntentClassification))
    assert out.intent == "PROPERTY" and len(llm.seen) == 2
    assert "IntentClassification tool" in llm.seen[1][-1]["content"]


def test_other_errors_are_not_retried(monkeypatch, no_queue):
    llm = FakeLLM([RuntimeError("connection reset")])
    monkeypatch.setattr(common, "get_llm", lambda: llm)
    with pytest.raises(RuntimeError):
        asyncio.run(common.structured_call([{"role": "user", "content": "x"}], IntentClassification))
