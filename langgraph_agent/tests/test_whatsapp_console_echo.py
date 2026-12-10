"""N4: a reply containing characters the console can't encode must still be sent."""
import io
import sys

import pytest

import input_channels.whatsapp_server as wa


@pytest.mark.asyncio
async def test_reply_is_sent_even_if_console_cannot_encode_it(monkeypatch):
    reply = "Pets are allowed with approval; office hours are 9 am–5 pm. \U0001F431"
    sent = []

    async def fake_handle_request(**kwargs):
        return reply

    monkeypatch.setattr(wa, "handle_request", fake_handle_request)
    monkeypatch.setattr(wa, "_send_whatsapp_message", lambda to, body: sent.append((to, body)))
    cp1252_console = io.TextIOWrapper(io.BytesIO(), encoding="cp1252", errors="strict")
    monkeypatch.setattr(sys, "stdout", cp1252_console)

    await wa._process_and_reply("923000000000", "Can I keep a cat?", "wamid.test", "Test")

    assert sent == [("923000000000", reply)]  # full, unmodified reply goes to WhatsApp
    cp1252_console.flush()
    assert b"[WhatsApp -> 923000000000]" in cp1252_console.buffer.getvalue()


def test_console_echo_never_raises(monkeypatch):
    class Broken:
        encoding = "cp1252"
        def write(self, _):
            raise OSError("console gone")
        def flush(self):
            pass
    monkeypatch.setattr(sys, "stdout", Broken())
    wa._console_echo("hello  ")  # must not raise
