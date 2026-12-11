"""P4-0 regression (found live in Phase 3): the Slack webhook URL -- a secret --
was written to the server log by httpx's INFO request line. A mock transport
stands in for Slack, so nothing is sent."""
import logging

import httpx

SECRET_URL = "https://alerts.invalid/services/T000/B000/SECRETPART123"


def test_alert_post_does_not_log_the_webhook_url(monkeypatch, caplog):
    import importlib

    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.NOTSET)
    from app.jobs import alerts
    alerts = importlib.reload(alerts)  # importing the module must quiet the HTTP client loggers

    transport = httpx.MockTransport(lambda request: httpx.Response(200, text="ok"))

    def fake_post(url, **kw):
        with httpx.Client(transport=transport) as client:
            return client.post(url, **kw)

    monkeypatch.setenv("TEAM_ALERT_WEBHOOK_URL", SECRET_URL)
    monkeypatch.setattr(httpx, "post", fake_post)
    caplog.set_level(logging.DEBUG)  # root at DEBUG: only the httpx logger level protects us

    status = alerts.AlertService._post_team_webhook("Renewal intent #1", {"lease_id": "L-1"})

    assert status == "DISPATCHED"
    assert "SECRETPART123" not in caplog.text


def test_configure_logging_quiets_http_clients():
    from app.logging_config import QUIET_HTTP_LOGGERS, configure_logging

    for name in QUIET_HTTP_LOGGERS:
        logging.getLogger(name).setLevel(logging.NOTSET)
    configure_logging()
    for name in QUIET_HTTP_LOGGERS:
        assert logging.getLogger(name).getEffectiveLevel() >= logging.WARNING
