"""H5 regression: the VAPI adapter identifies the caller by call.customer.number
(normalized to E.164) and keeps the call id as the conversation thread key."""
import pytest
from fastapi.testclient import TestClient

import input_channels.vapi_server as vapi


@pytest.fixture
def captured(monkeypatch):
    calls = []

    async def fake_handle_request(**kwargs):
        calls.append(kwargs)
        return "ok"

    monkeypatch.setattr(vapi, "handle_request", fake_handle_request)
    return calls


def _post(body):
    with TestClient(vapi.app) as client:
        return client.post("/vapi/chat/completions", json=body)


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
           "call": {"id": "call-2"}, "customer": {"number": "923119051194"}})
    assert captured[0]["user_id"] == "+923119051194"


def test_withheld_number_falls_back_to_call_id(captured):
    _post({"messages": [{"role": "user", "content": "hi"}],
           "call": {"id": "call-3", "customer": {"number": "anonymous"}}})
    assert captured[0]["user_id"] == "call-3"
    assert captured[0]["thread_key"] == "call-3"


def test_caller_number_helper():
    assert vapi.caller_number({"call": {"customer": {"number": "03710151072"}}}) == "+923710151072"
    assert vapi.caller_number({}) is None
