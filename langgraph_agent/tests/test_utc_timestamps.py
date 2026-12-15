"""P4-13: timestamps leave the backend timezone-aware (UTC), so "x ago" is right
in any browser time zone. Read-only on the Neon dev branch."""
import os
import re
from datetime import date, datetime, timezone

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import app  # noqa: F401  (installs the loader)
from app.db_timestamps import install_utc_timestamps
from tests.auth_helpers import sign_in

needs_dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                               reason="needs the Neon dev branch (.env.test)")
AWARE = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$")


def test_importing_any_app_module_installs_the_loader():
    """A fresh process that only imports app.constants (as the MCP server does) gets UTC timestamps."""
    import subprocess
    import sys
    code = ("import app.constants, psycopg; "
            "print(psycopg.adapters.get_loader(psycopg.adapters.types['timestamp'].oid, psycopg.pq.Format.TEXT).__name__)")
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, env=os.environ, timeout=120)
    assert out.stdout.strip() == "UTCTimestampLoader", out.stderr[-500:]
    install_utc_timestamps(); install_utc_timestamps()  # idempotent


@needs_dev
@pytest.mark.parametrize("binary", [False, True])
def test_naive_columns_load_as_utc(binary):
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        cur = conn.cursor(binary=binary)
        cur.execute("select '2026-12-11 10:04:01'::timestamp, '2026-12-11 10:04:01+05'::timestamptz, "
                    "'2027-01-31'::date")
        ts, tstz, d = cur.fetchone()
    assert ts == datetime(2026, 12, 11, 10, 4, 1, tzinfo=timezone.utc)
    assert tstz.utcoffset() is not None and tstz == datetime(2026, 12, 11, 5, 4, 1, tzinfo=timezone.utc)
    assert d == date(2027, 1, 31) and not isinstance(d, datetime)


@needs_dev
@pytest.mark.asyncio
async def test_async_connections_too():
    async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as conn:
        cur = await conn.execute("select max(created_at) from human_escalations")
        (value,) = await cur.fetchone()
    assert value is None or value.tzinfo is timezone.utc


@needs_dev
def test_approvals_api_sends_times_with_an_offset(monkeypatch):
    from app.api.auth import AuthenticatedUser, require_auth
    from app.api.routers import approvals

    class NoPaused:  # the vendor-approval listing opens the checkpointer pool (M8): not needed here
        async def list_pending(self, *a, **k):
            return []
        def __getattr__(self, name):
            async def none(*a, **k):
                return []
            return none
    monkeypatch.setattr(approvals, "maintenance_approval_service", NoPaused())
    api = FastAPI()
    api.include_router(approvals.router)
    sign_in(api, AuthenticatedUser(key_identifier="t", role="admin"))
    body = TestClient(api).get("/api/v1/approvals").json()
    stamps = [v for item in body.get("escalations", []) + body.get("renewals", [])
              for k, v in item.items() if k.endswith("_at") and v]
    assert stamps, "dev branch should have open escalations to check"
    assert all(AWARE.match(str(s)) for s in stamps), stamps[:5]
