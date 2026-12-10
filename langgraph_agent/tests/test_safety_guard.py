"""
H10 regression: the renewal channel reads the WhatsApp token at call time,
and the test guard stops real sends and main-database connections.
"""
import os
import sys
from unittest.mock import patch

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import safety_guard  # noqa: E402
from app.core_workflows.rent_renewal.renewal_reminder import channels  # noqa: E402


@pytest.mark.asyncio
async def test_token_is_read_at_call_time_not_import():
    # Token added AFTER import: the dispatcher must see it and try to send,
    # and the guard must stop that send.
    with patch.dict(os.environ, {"WHATSAPP_ACCESS_TOKEN": "x", "WHATSAPP_PHONE_NUMBER_ID": "1", "OUTBOUND_ALLOWLIST": ""}):
        res = await channels.dispatch_reminder("+923001234567", "s", "b", channel="whatsapp")
    assert res["status"] == "FAILED"
    assert "blocked in tests" in res["error"]


@pytest.mark.asyncio
async def test_token_removed_after_import_means_mock():
    with patch.dict(os.environ, {}, clear=True):
        res = await channels.dispatch_reminder("+923001234567", "s", "b", channel="whatsapp")
    assert res["status"] == "MOCKED"


@pytest.mark.asyncio
async def test_resend_key_read_at_call_time():
    with patch.dict(os.environ, {"RESEND_API_KEY": "x", "OUTBOUND_ALLOWLIST": ""}):
        res = await channels.dispatch_reminder("t@example.com", "s", "b", channel="email")
    assert res["status"] == "FAILED" and "blocked in tests" in res["error"]


def test_messaging_hosts_are_blocked():
    import httpx
    import requests

    for url in ("https://graph.facebook.com/v25.0/1/messages",
                "https://hooks.slack.com/services/x", "https://api.resend.com/emails"):
        with pytest.raises(safety_guard.BlockedInTests):
            httpx.post(url, json={})
        with pytest.raises(safety_guard.BlockedInTests):
            requests.post(url, json={})
    webhook = os.getenv("TEAM_ALERT_WEBHOOK_URL")
    if webhook:
        with pytest.raises(safety_guard.BlockedInTests):
            requests.post(webhook, json={"text": "test"})


def test_smtp_blocked():
    import smtplib

    with pytest.raises(safety_guard.BlockedInTests):
        smtplib.SMTP("smtp.gmail.com", 587, timeout=1)


def test_main_database_is_blocked_and_not_configured():
    import psycopg

    if not safety_guard.main_host:
        pytest.skip("no .env main database configured on this machine")
    assert safety_guard.main_host not in os.getenv("DATABASE_URL", "")
    with pytest.raises(safety_guard.BlockedInTests):
        psycopg.connect(f"postgresql://u:p@{safety_guard.main_host}/db", connect_timeout=1)


def test_dev_branch_flag_matches_environment():
    if os.getenv("ELARION_TEST_BRANCH_GUARD") == "1":
        assert os.getenv("DATABASE_URL")
    else:
        assert not os.getenv("DATABASE_URL")
