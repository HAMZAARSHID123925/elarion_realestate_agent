"""P4-8: the agent never claims it received a document it didn't. Attachments
and "I've sent my documents" get a fixed honest reply; questions about how to
send documents are answered normally. No network, no database."""
import sys

import pytest
from fastapi.testclient import TestClient

from app.documents_guard import CLAIM_REPLY, claims_document_sent, document_guard_result


@pytest.mark.parametrize("text", [
    "I've sent my CNIC",
    "I have attached the signed agreement",
    "uploaded my salary slip yesterday",
    "documents bhej diye hain",
    "Here is my bank statement",
    "I emailed the lease papers to you",
])
def test_claims_are_recognised(text):
    assert claims_document_sent(text)
    out = document_guard_result(text, {})
    assert out["final_response"] == CLAIM_REPLY
    assert "nothing has been received" in out["final_response"]
    assert out["escalation"] is None and out["active_department"] is None


@pytest.mark.parametrize("text", [
    "How do I send my CNIC?",
    "Where should I upload the documents?",
    "my sink is leaking",
    "yes I want to renew",
    "I sent a photo of the leak",   # a repair photo is not a document claim
    "can you lower the rent?",
])
def test_ordinary_messages_pass_through(text):
    assert document_guard_result(text, {}) is None


@pytest.mark.parametrize("kind,word", [("image", "photos"), ("document", "files or documents"), ("video", "videos")])
def test_attachments_get_an_honest_reply(kind, word):
    out = document_guard_result(f"[{kind} attachment]", {"attachment_type": kind})
    assert f"can't receive {word} in this chat yet" in out["final_response"]
    assert "haven't received this one" in out["final_response"]
    assert "received your" not in out["final_response"].lower()


def test_voice_note_reply():
    out = document_guard_result("[audio attachment]", {"attachment_type": "audio"})
    assert "can't listen to voice messages" in out["final_response"]


def test_no_reply_text_claims_receipt():
    from app.core_workflows.rent_renewal.document_tracking.checker import format_missing_documents_request
    text = format_missing_documents_request("Ali", "1 Test St", ["cnic_copy"], "2027-01-31")
    assert "attaching" not in text and "tenant portal" not in text
    assert "can't be received in this chat yet" in text


def test_whatsapp_media_is_passed_on_not_dropped(monkeypatch):
    import input_channels.whatsapp_server  # noqa: F401
    ws = sys.modules["input_channels.whatsapp_server"]
    calls = []

    async def fake_process(**kw):
        calls.append(kw)

    monkeypatch.setattr(ws, "VALIDATE_META_SIGNATURE", False)
    monkeypatch.setattr(ws, "_process_and_reply", fake_process)
    monkeypatch.setattr(ws, "_is_rate_limited", lambda n: False)
    payload = {"entry": [{"changes": [{"value": {"messages": [
        {"from": "923710151072", "id": "wamid.M1", "type": "document",
         "document": {"caption": "my CNIC", "filename": "cnic.pdf"}},
        {"from": "923710151072", "id": "wamid.M2", "type": "sticker", "sticker": {}},
    ]}}]}]}
    r = TestClient(ws.app).post("/whatsapp/webhook", json=payload)
    assert r.status_code == 200
    assert len(calls) == 1
    assert calls[0]["attachment_type"] == "document"
    assert calls[0]["body_text"] == "[document attachment] my CNIC"


@pytest.mark.asyncio
async def test_pipeline_answers_a_claim_without_running_the_workflow(monkeypatch):
    from types import SimpleNamespace

    import app.pipeline as pipeline

    class FakeGraph:
        async def aget_state(self, config):
            return SimpleNamespace(values={"user_profile": {"status": "known", "user_id": "T-TEST-01"},
                                           "active_department": "rent_renewal"}, interrupts=(), next=())

        async def ainvoke(self, *a, **k):
            raise AssertionError("the workflow must not run for a document claim")

    async def get_graph():
        return FakeGraph()

    monkeypatch.setattr(pipeline, "get_pipeline_graph", get_graph)
    result, _ = await pipeline.invoke_pipeline("whatsapp", "923710151072", "I've sent my CNIC on email")
    assert result["final_response"] == CLAIM_REPLY
    assert result["user_profile"]["user_id"] == "T-TEST-01"
    assert result["handled_by"] == "documents_guard"
