"""P4-9: GET /api/v1/leasing/overview for the live Leasing page. Read-only on
the dev branch: L-TEST-01 (ends within 90 days) is listed, L-TEST-02 (201 days)
is not."""
import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import leasing_overview
from app.api.auth import AuthenticatedUser, require_auth
from app.api.routers import leasing as leasing_router
from tests.auth_helpers import sign_in

needs_dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                               reason="needs the Neon dev branch (.env.test)")


@needs_dev
@pytest.mark.asyncio
async def test_overview_reads_the_dev_branch():
    data = await leasing_overview.overview()
    assert set(data) == {"expiring", "reminders", "intents", "decisions", "counts"}
    ids = [e["lease_id"] for e in data["expiring"]]
    assert "L-TEST-01" in ids and "L-TEST-02" not in ids
    row = next(e for e in data["expiring"] if e["lease_id"] == "L-TEST-01")
    assert row["tenant_name"] == "Test Tenant One" and isinstance(row["days_left"], int)
    assert isinstance(row["monthly_rent"], float)
    assert all(e["days_left"] <= 90 for e in data["expiring"])
    assert data["counts"]["expiring"] == len(data["expiring"])


def test_endpoint(monkeypatch):
    async def fake(limit=50):
        return {"expiring": [], "reminders": [], "intents": [], "decisions": [], "counts": {"expiring": 0}}

    monkeypatch.setattr(leasing_router.leasing_overview, "overview", fake)
    app = FastAPI()
    app.include_router(leasing_router.router)
    sign_in(app, AuthenticatedUser(key_identifier="t", role="admin"))
    r = TestClient(app).get("/api/v1/leasing/overview")
    assert r.status_code == 200 and r.json()["counts"]["expiring"] == 0


def test_naive_timestamps_are_sent_as_utc():
    """P4-11 regression: naive DB timestamps (GMT server) go out with +00:00."""
    from datetime import date, datetime
    row = leasing_overview._row({"sent_at": datetime(2026, 12, 11, 10, 4, 1), "lease_end_date": date(2027, 1, 31),
                                 "monthly_rent": 55000, "metadata": '{"mode": "text"}'})
    assert row["sent_at"] == "2026-12-11T10:04:01+00:00"
    assert row["lease_end_date"] == "2027-01-31"
    assert row["monthly_rent"] == 55000.0 and row["metadata"] == {"mode": "text"}
