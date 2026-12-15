"""P5-7 (H2): the rent path reads and writes only Neon. No SQLite / elarion.db,
the tenants API shows rent from the ledger, and the in-process daily scan is
off unless RENT_SCHEDULER_ENABLED=1."""
import asyncio
import os
import pathlib
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

import psycopg
import pytest
from tests.auth_helpers import sign_in

ROOT = pathlib.Path(__file__).resolve().parents[1]
RENT_PATH = [*(ROOT / "app/core_workflows/rent_reminder").glob("*.py"), ROOT / "app/department_nodes.py",
             ROOT / "app/api/routers/tenants.py", ROOT / "app/api/routers/rent.py", ROOT / "app/api/routers/workflows.py",
             ROOT / "app/jobs/registry.py", ROOT.parent / "database/tenant_repository.py"]


def test_no_sqlite_in_the_rent_path():
    assert not (ROOT.parent / "database/rent_models.py").exists()
    for f in RENT_PATH:
        code = f.read_text(encoding="utf-8")
        for bad in ("sqlite", "elarion.db", "rent_models", "get_unpaid_overdue_tenants", "reminder_30_sent_at"):
            assert bad not in code.lower(), (f, bad)


def test_scan_job_is_the_neon_service():
    from app.core_workflows.rent_reminder.service import run_rent_scan
    from app.jobs.registry import JOB_REGISTRY
    assert JOB_REGISTRY["rent_reminder_scan"]["handler"] is run_rent_scan


def test_daily_scheduler_is_off_by_default(monkeypatch):
    from app.core_workflows.rent_reminder import daily
    monkeypatch.delenv("RENT_SCHEDULER_ENABLED", raising=False)
    assert daily.RentScanScheduler().start() is False
    tz = ZoneInfo("Asia/Karachi")
    assert daily.seconds_until_next_run(datetime(2026, 12, 11, 7, 0, tzinfo=tz)) == 3600
    assert daily.seconds_until_next_run(datetime(2026, 12, 11, 9, 0, tzinfo=tz)) == 23 * 3600


@pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")
def test_tenants_api_shows_ledger_rent():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.api.auth import AuthenticatedUser, require_auth
    from app.api.routers import tenants

    url = os.environ["DATABASE_URL"]
    tag = uuid.uuid4().hex[:6]
    lease, tenant = f"L-PYTEST-{tag}", f"T-PYTEST-{tag}"
    with psycopg.connect(url) as c:
        c.execute("INSERT INTO tenants (tenant_id, phone_or_email, name) VALUES (%s, %s, 'Pytest Tenant')",
                  (tenant, f"pytest-{tag}@example.com"))
        c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, lease_start_date, lease_end_date, monthly_rent, "
                  "status) VALUES (%s, %s, 'P-TEST-01', '2026-06-01', '2027-05-31', 900, 'active')", (lease, tenant))
        c.execute("INSERT INTO rent_charges (lease_id, tenant_id, property_id, company_id, due_date, amount, amount_paid, "
                  "status, currency) VALUES (%s, %s, 'P-TEST-01', 'C-DEFAULT', '2026-11-01', 900, 300, 'PARTIALLY_PAID', 'USD')",
                  (lease, tenant))
    try:
        api = FastAPI()
        api.include_router(tenants.router)
        sign_in(api, AuthenticatedUser(key_identifier="t", role="admin"))
        client = TestClient(api)
        overdue = client.get("/api/v1/tenants?overdue_only=true&ref_date=2026-12-11&limit=100")
        assert overdue.status_code == 200, overdue.text
        row = next(t for t in overdue.json() if t["tenant_id"] == tenant)
        assert row["rent_amount"] == 600 and row["currency"] == "USD" and row["payment_status"] == "partially_paid"
        assert row["rent_due_date"] == "2026-11-01"
        assert all(t["tenant_id"] != tenant for t in
                   client.get("/api/v1/tenants?overdue_only=true&ref_date=2026-10-01&limit=100").json())
        d = client.get(f"/api/v1/tenants/{tenant}").json()
        assert d["rent_amount"] == 600 and d["rent_escalated"] is False and "reminder_30_sent_at" not in d
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM rent_charges WHERE lease_id = %s", (lease,))
            c.execute("DELETE FROM leases WHERE lease_id = %s", (lease,))
            c.execute("DELETE FROM tenants WHERE tenant_id = %s", (tenant,))
