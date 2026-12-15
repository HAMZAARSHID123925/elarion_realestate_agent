"""P5-9: GET /api/v1/rent/overview, the Rent page's data, on the dev branch
(throwaway rows deleted afterwards)."""
import os
import uuid

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from tests.auth_helpers import sign_in

pytestmark = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


def test_overview_lists_owing_claims_and_reminders():
    from app.api.auth import AuthenticatedUser, require_auth
    from app.api.routers import rent

    url = os.environ["DATABASE_URL"]
    tag = uuid.uuid4().hex[:6]
    lease, tenant = f"L-PYTEST-{tag}", f"T-PYTEST-{tag}"
    with psycopg.connect(url) as c:
        c.execute("INSERT INTO tenants (tenant_id, phone_or_email, name) VALUES (%s, %s, 'Pytest Tenant')",
                  (tenant, f"pytest-{tag}@example.com"))
        c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, lease_start_date, lease_end_date, monthly_rent, "
                  "status) VALUES (%s, %s, 'P-TEST-01', '2026-06-01', '2027-05-31', 900, 'active')", (lease, tenant))
        cid = c.execute("INSERT INTO rent_charges (lease_id, tenant_id, property_id, company_id, due_date, amount, currency, "
                        "due_reminder_at, on_hold, hold_reason) VALUES (%s, %s, 'P-TEST-01', 'C-DEFAULT', '2026-11-01', 900, "
                        "'GBP', now(), TRUE, 'payment plan') RETURNING charge_id", (lease, tenant)).fetchone()[0]
        c.execute("INSERT INTO rent_payments (charge_id, lease_id, tenant_id, amount, currency, status, source, claim_text, "
                  "channel) VALUES (%s, %s, %s, 900, 'GBP', 'CLAIMED', 'tenant_claim', 'I paid', 'email')", (cid, lease, tenant))
        c.execute("INSERT INTO rent_reminders (charge_id, lease_id, tenant_id, kind, channel, status, mode) "
                  "VALUES (%s, %s, %s, 'DUE', 'email', 'SENT', 'email')", (cid, lease, tenant))
    try:
        api = FastAPI()
        api.include_router(rent.router)
        sign_in(api, AuthenticatedUser(key_identifier="t", role="admin"))
        r = TestClient(api).get("/api/v1/rent/overview")
        assert r.status_code == 200, r.text
        body = r.json()
        row = next(o for o in body["owing"] if o["charge_id"] == cid)
        assert row["balance"] == 900 and row["currency"] == "GBP" and row["on_hold"] and row["claim_pending"]
        assert row["days_overdue"] > 0 and row["next_step"]["action"] == "NONE"
        assert any(c["lease_id"] == lease and c["claim_text"] == "I paid" for c in body["claims"])
        assert any(x["lease_id"] == lease and x["status"] == "SENT" for x in body["reminders"])
        assert body["counts"]["outstanding_by_currency"]["GBP"] >= 900
        assert body["companies"][0]["rules"]["escalate_after_days"] >= 1
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM rent_reminders WHERE lease_id = %s", (lease,))
            c.execute("DELETE FROM rent_payments WHERE lease_id = %s", (lease,))
            c.execute("DELETE FROM rent_charges WHERE lease_id = %s", (lease,))
            c.execute("DELETE FROM leases WHERE lease_id = %s", (lease,))
            c.execute("DELETE FROM tenants WHERE tenant_id = %s", (tenant,))
