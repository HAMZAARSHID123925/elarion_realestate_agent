"""OUTBOUND_ALLOWLIST: during a live test, real sends go only to listed recipients."""
import asyncio
import importlib
import sys

from app.utils.send_allowlist import send_allowed

channels = importlib.import_module("app.core_workflows.rent_renewal.renewal_reminder.channels")


def test_unset_allows_everything(monkeypatch):
    monkeypatch.delenv("OUTBOUND_ALLOWLIST", raising=False)
    assert send_allowed("+15550001111")


def test_formats_match(monkeypatch):
    monkeypatch.setenv("OUTBOUND_ALLOWLIST", "+92 371 0151072, 923245096264, me@example.com")
    assert send_allowed("923710151072")
    assert send_allowed("+923245096264")
    assert send_allowed("0092-324-5096264")
    assert send_allowed("ME@example.com")
    assert not send_allowed("+15550002222")
    assert not send_allowed("other@example.com")
    assert not send_allowed(None)


def test_dispatch_blocks_before_any_http(monkeypatch):
    monkeypatch.setenv("OUTBOUND_ALLOWLIST", "+923710151072")
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "x")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "1")

    class Boom:
        def __init__(self, *a, **k):
            raise AssertionError("HTTP client must not be created for a blocked recipient")

    monkeypatch.setattr(channels.httpx, "AsyncClient", Boom)
    wa = asyncio.run(channels.dispatch_reminder("+15550001111", "s", "b", channel="whatsapp"))
    em = asyncio.run(channels.dispatch_reminder("x@example.com", "s", "b", channel="email"))
    assert wa["status"] == em["status"] == "BLOCKED"
    assert not wa["success"]


def test_whatsapp_server_reply_blocked(monkeypatch):
    monkeypatch.setenv("OUTBOUND_ALLOWLIST", "+923710151072")
    import input_channels.whatsapp_server as ws
    ws = sys.modules["input_channels.whatsapp_server"]
    posts = []
    monkeypatch.setattr(ws, "WHATSAPP_ACCESS_TOKEN", "x")
    monkeypatch.setattr(ws, "WHATSAPP_PHONE_NUMBER_ID", "1")
    monkeypatch.setattr(ws.requests, "post", lambda *a, **k: posts.append(k) or None)
    ws._send_whatsapp_message("15550001111", "hi")
    assert posts == []
