"""Meta delivery statuses arriving on the webhook are logged, one line each."""
import logging
import sys

from fastapi.testclient import TestClient

import input_channels.whatsapp_server  # noqa: F401
ws = sys.modules["input_channels.whatsapp_server"]


def test_status_lines(monkeypatch, caplog):
    monkeypatch.setattr(ws, "VALIDATE_META_SIGNATURE", False)
    payload = {"entry": [{"changes": [{"value": {"statuses": [
        {"id": "wamid.A", "status": "delivered", "recipient_id": "923710151072"},
        {"id": "wamid.B", "status": "failed", "recipient_id": "923245096264",
         "errors": [{"code": 131047, "title": "Re-engagement message"}]},
    ]}}]}]}
    with caplog.at_level(logging.INFO, logger=ws.logger.name):
        r = TestClient(ws.app).post("/whatsapp/webhook", json=payload)  # no lifespan: not used as context manager
    assert r.status_code == 200
    lines = [m for m in caplog.messages if m.startswith("[META STATUS]")]
    assert lines[0] == "[META STATUS] id=wamid.A status=delivered to=923710151072 error_code=-"
    assert "id=wamid.B status=failed" in lines[1] and "error_code=131047" in lines[1]
    assert "Re-engagement message" in lines[1]


def test_bad_status_entry_never_raises():
    ws._log_meta_status({"errors": [None]})
