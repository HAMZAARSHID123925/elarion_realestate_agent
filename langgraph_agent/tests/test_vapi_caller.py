"""H5 regression: the VAPI adapter identifies the caller by call.customer.number
(normalized to E.164) and keeps the call id as the conversation thread key."""
import pytest
from fastapi.testclient import TestClient

import input_channels.vapi_server as vapi
from app.pipeline import TurnResult

SECRET = "test-vapi-secret"


def turn(text="ok", emergency=False):
    return TurnResult(final_response=text, intent=None, department=None, active_department=None,
                      conversation_id="c", tenant_id=None, escalation_id=None, awaiting_approval=False,
                      escalation_reason="EMERGENCY" if emergency else None, emergency=emergency)


@pytest.fixture
def captured(monkeypatch):
    calls = []

    async def fake_detailed(**kwargs):
        calls.append(kwargs)
        return turn()

    monkeypatch.setenv("VAPI_WEBHOOK_SECRET", SECRET)
    monkeypatch.setattr(vapi, "handle_request_detailed", fake_detailed)
    return calls


def _post(body):
    client = TestClient(vapi.app)  # no lifespan: no MCP subprocess
    return client.post("/vapi/chat/completions", json=body, headers={"Authorization": f"Bearer {SECRET}"})


def test_caller_number_is_user_id_and_call_id_is_thread(captured):
    r = _post({"messages": [{"role": "user", "content": "my sink leaks"}],
               "call": {"id": "call-abc", "customer": {"number": "+92 371 0151072"}}})
    assert r.status_code == 200
    kw = captured[0]
    assert kw["user_id"] == "+923710151072"
    assert kw["thread_key"] == "call-abc"
    assert kw["channel"] == "vapi"
    assert kw["raw_text"] == "my sink leaks"


def test_top_level_customer_number_is_used(captured):
    _post({"messages": [{"role": "user", "content": "hi"}],
           "call": {"id": "call-2"}, "customer": {"number": "923245096264"}})
    assert captured[0]["user_id"] == "+923245096264"


def test_withheld_number_falls_back_to_call_id(captured):
    _post({"messages": [{"role": "user", "content": "hi"}],
           "call": {"id": "call-3", "customer": {"number": "anonymous"}}})
    assert captured[0]["user_id"] == "call-3"
    assert captured[0]["thread_key"] == "call-3"


def test_caller_number_helper():
    assert vapi.caller_number({"call": {"customer": {"number": "03710151072"}}}) == "+923710151072"
    assert vapi.caller_number({}) is None
