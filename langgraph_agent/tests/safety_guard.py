"""
Test safety guard, installed by both conftest.py files (langgraph_agent/tests
and the root tests/) before any test module is imported.

1. Environment: loads langgraph_agent/.env.test over the process environment.
   Tests never use .env (the main database / live channels). Without a valid
   .env.test, DATABASE_URL is removed so database tests skip.
2. Database: any psycopg connection to the host named in .env (main) raises.
3. Outbound messages: HTTP calls to messaging hosts (WhatsApp Graph API,
   Resend, Slack and the team-alert webhook, VAPI) and SMTP connections raise
   instead of sending. LLM, embedding and vector-store calls are allowed.

ELARION_TEST_BRANCH_GUARD=1 is set only when the dev branch is in use; live
database tests check it before they run.
"""
from __future__ import annotations

import os
from urllib.parse import urlparse

AGENT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MAIN_ENV = os.path.join(AGENT_DIR, ".env")
TEST_ENV = os.path.join(AGENT_DIR, ".env.test")

BLOCKED_HTTP_HOSTS = {
    "graph.facebook.com",
    "api.resend.com",
    "hooks.slack.com",
    "api.vapi.ai",
}

_installed = False
main_host = ""


class BlockedInTests(RuntimeError):
    """Raised when a test tries to reach the main database or send a message."""


def _host(url: str | None) -> str:
    try:
        return (urlparse(url or "").hostname or "").lower()
    except ValueError:
        return ""


def _endpoint_id(host: str) -> str:
    return host.split(".")[0].replace("-pooler", "") if host else ""


def _load_environment() -> None:
    global main_host
    from dotenv import dotenv_values

    main = dotenv_values(MAIN_ENV) if os.path.exists(MAIN_ENV) else {}
    test = dotenv_values(TEST_ENV) if os.path.exists(TEST_ENV) else {}
    main_host = _host(main.get("DATABASE_URL"))
    test_host = _host(test.get("DATABASE_URL"))

    for key, value in test.items():
        if value is not None:
            os.environ[key] = value

    main_id = _endpoint_id(main_host)
    dev_ok = bool(test_host) and test_host != main_host and (not main_id or main_id not in test_host)
    if dev_ok:
        os.environ["ELARION_TEST_BRANCH_GUARD"] = "1"
    else:
        os.environ.pop("ELARION_TEST_BRANCH_GUARD", None)
        os.environ.pop("DATABASE_URL", None)

    webhook = _host(os.environ.get("TEAM_ALERT_WEBHOOK_URL"))
    if webhook:
        BLOCKED_HTTP_HOSTS.add(webhook)


def _guard_database() -> None:
    import psycopg

    main_id = _endpoint_id(main_host)

    def check(conninfo, kwargs):
        text = f"{conninfo or ''} {kwargs.get('host', '')}"
        if main_id and main_id in text:
            raise BlockedInTests("tests may not connect to the main database (.env)")

    orig_sync = psycopg.Connection.connect.__func__
    orig_async = psycopg.AsyncConnection.connect.__func__

    def sync_connect(cls, conninfo="", **kw):
        check(conninfo, kw)
        return orig_sync(cls, conninfo, **kw)

    async def async_connect(cls, conninfo="", **kw):
        check(conninfo, kw)
        return await orig_async(cls, conninfo, **kw)

    psycopg.Connection.connect = classmethod(sync_connect)
    psycopg.AsyncConnection.connect = classmethod(async_connect)
    psycopg.connect = psycopg.Connection.connect


def is_blocked_url(url) -> bool:
    host = _host(str(url))
    return any(host == h or host.endswith("." + h) for h in BLOCKED_HTTP_HOSTS)


def _guard_httpx_like(mod) -> None:
    orig_send = mod.Client.send
    orig_asend = mod.AsyncClient.send

    def send(self, request, *a, **kw):
        if is_blocked_url(request.url):
            raise BlockedInTests(f"outbound message to {request.url.host} blocked in tests")
        return orig_send(self, request, *a, **kw)

    async def asend(self, request, *a, **kw):
        if is_blocked_url(request.url):
            raise BlockedInTests(f"outbound message to {request.url.host} blocked in tests")
        return await orig_asend(self, request, *a, **kw)

    mod.Client.send = send
    mod.AsyncClient.send = asend


def _guard_outbound() -> None:
    import httpx

    _guard_httpx_like(httpx)
    # The OpenAI SDK (3.x) ships its own fork, httpx2: without this, OpenAI calls (and
    # anything else on httpx2) bypassed the blocked-host list.
    try:
        import httpx2
    except ImportError:  # pragma: no cover
        httpx2 = None
    if httpx2 is not None:
        _guard_httpx_like(httpx2)

    try:
        import requests

        orig_rsend = requests.Session.send

        def rsend(self, request, *a, **kw):
            if is_blocked_url(request.url):
                raise BlockedInTests(f"outbound message to {_host(request.url)} blocked in tests")
            return orig_rsend(self, request, *a, **kw)

        requests.Session.send = rsend
    except ImportError:  # pragma: no cover
        pass

    import smtplib

    def no_smtp(self, *a, **kw):
        raise BlockedInTests("SMTP connections are blocked in tests")

    smtplib.SMTP.connect = no_smtp


def install() -> None:
    global _installed
    if _installed:
        return
    _installed = True
    _load_environment()
    _guard_database()
    _guard_outbound()
