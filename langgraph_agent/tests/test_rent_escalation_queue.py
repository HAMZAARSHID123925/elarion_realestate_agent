"""P5-4: a rent escalation from the scan lands in the Approvals queue with the
tenant and lease, and the team alert names the lease and the amount in its
currency. Dev branch; the throwaway lease/charge/escalation are deleted."""
import os
import uuid
from datetime import date, datetime, timezone

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from tests.auth_helpers import sign_in

pytestmark = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                                reason="needs the Neon dev branch (.env.test)")


@pytest.mark.asyncio
async def test_rent_escalation_reaches_the_approvals_queue(monkeypatch):
    from app.core_workflows.rent_reminder import ledger, rules, service
    from app.jobs.alerts import alert_service

    alerts = []
    monkeypatch.setattr(alert_service, "_post_team_webhook", lambda msg, meta: alerts.append((msg, meta)) or "DISPATCHED")
    url = os.environ["DATABASE_URL"]
    lease_id = f"L-PYTEST-{uuid.uuid4().hex[:6]}"
    async with await psycopg.AsyncConnection.connect(url) as c:
        await c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, lease_start_date, lease_end_date, "
                        "monthly_rent, status) VALUES (%s, 'T-TEST-01', 'P-TEST-01', '2026-06-01', '2027-05-31', "
                        "777, 'active')", (lease_id,))
        cur = await c.execute("INSERT INTO rent_charges (lease_id, tenant_id, property_id, company_id, due_date, amount, "
                              "currency, due_reminder_at) VALUES (%s, 'T-TEST-01', 'P-TEST-01', 'C-DEFAULT', '2026-12-01', "
                              "777, 'GBP', now()) RETURNING charge_id", (lease_id,))
        charge_id = (await cur.fetchone())[0]
        await c.commit()
    escalation_id = None
    try:
        charge = await ledger.get_charge(charge_id)
        d = rules.decide(charge, date(2026, 12, 8))
        assert d.action == rules.ESCALATE
        escalation_id = await service.escalate(charge, d)
        assert escalation_id

        from app.api.auth import AuthenticatedUser, require_auth
        from app.api.routers import approvals

        class NoPaused:
            async def list_pending(self, *a, **k):
                return []
        monkeypatch.setattr(approvals, "maintenance_approval_service", NoPaused())
        api = FastAPI()
        api.include_router(approvals.router)
        sign_in(api, AuthenticatedUser(key_identifier="t", role="admin"))
        body = TestClient(api).get("/api/v1/approvals").json()
        item = next(e for e in body["escalations"] if e["escalation_id"] == escalation_id)
        assert item["escalation_reason"] == "RENT_OVERDUE"
        assert item["tenant_id"] == "T-TEST-01" and item["lease_id"] == lease_id and item["property_id"] == "P-TEST-01"
        assert "£777" in item["description"] and "7 days overdue" in item["description"]
        msg = alerts[-1][0]
        assert f"Escalation #{escalation_id}" in msg and f"lease {lease_id}" in msg and "£777" in msg
        assert (await ledger.get_charge(charge_id))["escalation_id"] == escalation_id
    finally:
        async with await psycopg.AsyncConnection.connect(url) as c:
            if escalation_id:
                await c.execute("DELETE FROM escalation_audit_logs WHERE escalation_id = %s", (escalation_id,))
                await c.execute("DELETE FROM human_escalations WHERE escalation_id = %s", (escalation_id,))
            await c.execute("DELETE FROM rent_charges WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM leases WHERE lease_id = %s", (lease_id,))
            await c.commit()
