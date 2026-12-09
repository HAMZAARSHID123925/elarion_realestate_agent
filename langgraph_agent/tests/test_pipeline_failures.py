"""H7 regression: when a department raises, the turn is still logged, the
tenant gets a safe reply, and a hand-off escalation is raised."""
import pytest

from app.escalations import FAQ_HANDOFF, WORKFLOW_ERROR
from app.orchestrator.schemas import UnifiedRequest


def _req(text):
    return UnifiedRequest(channel="whatsapp", user_id="923710151072", raw_text=text, channel_metadata={})


@pytest.fixture
def captured(monkeypatch):
    import app.pipeline as pipeline
    import database.conversation_repository as cr
    raised, logged = [], []

    async def fake_raise(escalation, **kw):
        raised.append((escalation, kw))
        return 1

    class Repo:
        async def record_turn_and_update_state(self, **kw):
            logged.append(kw)

    monkeypatch.setattr(pipeline, "raise_escalation", fake_raise)
    monkeypatch.setattr(cr, "conversation_repository", Repo())
    return raised, logged


@pytest.mark.asyncio
async def test_crash_is_logged_with_safe_reply_and_handoff(monkeypatch, captured):
    import app.pipeline as pipeline
    raised, logged = captured

    async def boom(*_a, **_k):
        raise RuntimeError("GOOGLE_API_KEY is not set")

    async def state_after(*_a, **_k):
        return {"user_profile": {"status": "known", "user_id": "T-TEST-01"}, "intent": "faq"}

    monkeypatch.setattr(pipeline, "invoke_pipeline", boom)
    monkeypatch.setattr(pipeline, "_state_after_failure", state_after)
    reply = await pipeline.handle_request("whatsapp", "923710151072", "Where can my guests park?")

    assert reply == pipeline.SAFE_ERROR_REPLY
    assert len(logged) == 1
    assert logged[0]["tenant_text"] == "Where can my guests park?"
    assert logged[0]["ai_response"] == pipeline.SAFE_ERROR_REPLY
    assert logged[0]["escalated"] is True
    esc, kw = raised[0]
    assert esc["reason"] == WORKFLOW_ERROR and esc["details"]["error_type"] == "RuntimeError"
    assert kw["user_profile"]["user_id"] == "T-TEST-01"


@pytest.mark.asyncio
async def test_faq_failure_answers_gracefully(monkeypatch):
    import app.department_nodes as dn

    class Broken:
        async def ainvoke(self, *_a, **_k):
            raise ValueError("GOOGLE_API_KEY is not set")

    async def get_graph():
        return Broken()

    monkeypatch.setattr(dn, "_get_faq_graph", get_graph)
    out = await dn.run_faq({"request": _req("Where can my guests park?")}, {})
    assert out["final_response"] == dn.FAQ_UNAVAILABLE_REPLY
    assert out["escalation"]["reason"] == FAQ_HANDOFF
    assert out["active_department"] is None
