"""P5-6: staff confirm / reject a payment claim, mark a charge paid, hold it;
the tenant is told the outcome. Texts and validation are pure; the flow runs on
the dev branch through the API with sends faked and throwaway rows deleted."""
import os
import uuid

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routers import rent as rent_router
from app.core_workflows.rent_reminder import decisions

CTX = {"first_name": "Ali", "currency": "GBP", "amount": 900.0, "balance": 0.0, "place": "Flat 2"}


def test_outcome_texts_never_overstate():
    t = decisions.outcome_texts("confirm", CTX, None)
    assert t["text"] == "Hi Ali, we have confirmed your payment of £900. You have no rent outstanding. Thank you!"
    t = decisions.outcome_texts("confirm", {**CTX, "amount": 500.0, "balance": 400.0}, None)
    assert "Your remaining balance is £400." in t["text"]
    t = decisions.outcome_texts("reject", {**CTX, "balance": 900.0}, "No transfer with that reference.")
    assert t["text"] == ("Hi Ali, we could not confirm the payment of £900 you told us about, so your balance is still "
                         "£900. Note from our team: No transfer with that reference.")
    assert "confirmed your" not in t["text"]
    assert "\n" not in t["update"]  # a WhatsApp template variable cannot hold new lines


def test_outcome_texts_without_an_amount():
    """P5-11: 'payment done' has no amount; the texts must still read well."""
    t = decisions.outcome_texts("reject", {**CTX, "amount": None, "balance": 900.0}, "No transfer yet.")
    assert t["text"].startswith("Hi Ali, we could not confirm the payment you told us about, so your balance is still £900.")
    assert "payment of your payment" not in t["text"]
    t = decisions.outcome_texts("confirm", {**CTX, "amount": None}, None)
    assert t["text"].startswith("Hi Ali, we have confirmed your payment. You have no rent outstanding.")


def test_rule_validation():
    assert rent_router.validate_rules({"escalate_after_days": 7, "remind_on_due_date": 0, "due_day": None}) == {
        "escalate_after_days": 7, "remind_on_due_date": False, "due_day": None}
    for bad in ({"escalate_after_days": 0}, {"followup_every_days": "2"}, {"surprise": 1}, {"grace_period_days": True}):
        with pytest.raises(ValueError):
            rent_router.validate_rules(bad)


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@pytest.fixture
def world(monkeypatch):
    """Throwaway tenant (email contact), lease and two charges on dev; fake sends."""
    from app.api.auth import AuthenticatedUser, require_admin, require_auth
    from app.jobs.alerts import alert_service
    import app.outbound as outbound
    sent = []

    async def fake_send(channel, to, text, subject=""):
        sent.append({"channel": channel, "to": to, "text": text, "subject": subject})
        return {"success": True, "status": "SENT"}
    monkeypatch.setattr(outbound, "send_message", fake_send)
    monkeypatch.setattr(alert_service, "_post_team_webhook", lambda m, meta: "DISPATCHED")

    url = os.environ["DATABASE_URL"]
    tag = uuid.uuid4().hex[:6]
    lease, tenant, email = f"L-PYTEST-{tag}", f"T-PYTEST-{tag}", f"pytest-{tag}@example.com"
    with psycopg.connect(url) as c:
        c.execute("INSERT INTO tenants (tenant_id, phone_or_email, name) VALUES (%s, %s, 'Pytest Tenant')", (tenant, email))
        c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, lease_start_date, lease_end_date, monthly_rent, "
                  "status) VALUES (%s, %s, 'P-TEST-01', '2026-06-01', '2027-05-31', 900, 'active')", (lease, tenant))
        ids = [c.execute("INSERT INTO rent_charges (lease_id, tenant_id, property_id, company_id, due_date, amount, currency) "
                         "VALUES (%s, %s, 'P-TEST-01', 'C-DEFAULT', %s, 900, 'PKR') RETURNING charge_id",
                         (lease, tenant, d)).fetchone()[0] for d in ("2026-11-01", "2026-12-01")]
    api = FastAPI()
    api.include_router(rent_router.router)
    admin = AuthenticatedUser(key_identifier="pytest", role="admin")
    api.dependency_overrides[require_auth] = lambda: admin
    api.dependency_overrides[require_admin] = lambda: admin
    yield {"client": TestClient(api), "lease": lease, "tenant": tenant, "email": email, "charges": ids, "sent": sent,
           "url": url}
    with psycopg.connect(url) as c:
        c.execute("DELETE FROM audit_logs WHERE details LIKE %s OR after_state::text LIKE %s", (f"%{lease}%", f"%{lease}%"))
        c.execute("DELETE FROM rent_payments WHERE lease_id = %s", (lease,))
        c.execute("DELETE FROM rent_charges WHERE lease_id = %s", (lease,))
        c.execute("DELETE FROM leases WHERE lease_id = %s", (lease,))
        c.execute("DELETE FROM tenants WHERE tenant_id = %s", (tenant,))


def charge(w, i):
    with psycopg.connect(w["url"]) as c:
        return c.execute("SELECT status, amount_paid::float, on_hold FROM rent_charges WHERE charge_id = %s",
                         (w["charges"][i],)).fetchone()


async def claim(w, text):
    from app.core_workflows.rent_reminder import conversation
    return await conversation.answer({"status": "known", "user_id": w["tenant"], "name": "Pytest Tenant"}, text,
                                     "email", w["email"])


@dev
@pytest.mark.asyncio
async def test_confirm_claim_pays_the_oldest_charge_and_tells_the_tenant(world):
    out = await claim(world, "I paid 900 by bank transfer, ref PYT-1")
    r = world["client"].post(f"/api/v1/rent/payments/{out['payment_id']}/decision", json={"decision": "confirm"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "CONFIRMED" and body["applied"][0]["charge_id"] == world["charges"][0]
    assert charge(world, 0) == ("PAID", 900.0, False) and charge(world, 1)[0] == "DUE"
    msg = world["sent"][-1]
    assert msg["to"] == world["email"] and msg["subject"] == "Update on your rent payment"
    assert "we have confirmed your payment of PKR 900. Your remaining balance is PKR 900." in msg["text"]
    assert body["tenant_notice"]["status"] == "SENT"
    # decided once
    r = world["client"].post(f"/api/v1/rent/payments/{out['payment_id']}/decision", json={"decision": "reject", "note": "x"})
    assert r.status_code == 409


@dev
@pytest.mark.asyncio
async def test_reject_claim_needs_a_reason_and_changes_nothing(world):
    out = await claim(world, "payment done")
    url = f"/api/v1/rent/payments/{out['payment_id']}/decision"
    assert world["client"].post(url, json={"decision": "reject"}).status_code == 422
    r = world["client"].post(url, json={"decision": "reject", "note": "No transfer received yet."})
    assert r.status_code == 200 and r.json()["status"] == "REJECTED"
    assert charge(world, 0) == ("DUE", 0.0, False)
    assert "could not confirm the payment" in world["sent"][-1]["text"] and "still PKR 1,800" in world["sent"][-1]["text"]
    from app.core_workflows.rent_reminder import ledger
    c = await ledger.get_charge(world["charges"][0])
    assert c["claim_pending"] is False  # reminders resume


@dev
def test_mark_paid_partial_then_hold(world):
    cid = world["charges"][1]
    r = world["client"].post(f"/api/v1/rent/charges/{cid}/mark-paid", json={"amount": 400, "method": "cash"})
    assert r.status_code == 200, r.text
    assert charge(world, 1) == ("PARTIALLY_PAID", 400.0, False)
    assert "confirmed your payment of PKR 400. Your remaining balance is PKR 1,400." in world["sent"][-1]["text"]
    assert world["client"].post(f"/api/v1/rent/charges/{cid}/hold", json={"on_hold": True}).status_code == 422
    assert world["client"].post(f"/api/v1/rent/charges/{cid}/hold",
                                json={"on_hold": True, "reason": "payment plan agreed"}).status_code == 200
    assert charge(world, 1)[2] is True
    world["client"].post(f"/api/v1/rent/charges/{cid}/hold", json={"on_hold": False})
    assert charge(world, 1)[2] is False
    assert world["client"].post("/api/v1/rent/charges/999999999/mark-paid", json={}).status_code == 404


@dev
@pytest.mark.asyncio
async def test_mark_paid_confirms_an_open_claim_instead_of_double_counting(world):
    out = await claim(world, "I have paid the rent")
    r = world["client"].post(f"/api/v1/rent/charges/{world['charges'][0]}/mark-paid", json={})
    assert r.status_code == 200 and r.json()["payment_id"] == out["payment_id"]
    with psycopg.connect(world["url"]) as c:
        n = c.execute("SELECT count(*) FROM rent_payments WHERE lease_id = %s AND status = 'CONFIRMED'",
                      (world["lease"],)).fetchone()[0]
    assert n == 1 and charge(world, 0)[0] == "PAID"


@dev
def test_settings_read_and_validate(world):
    r = world["client"].get("/api/v1/rent/settings")
    assert r.status_code == 200
    co = next(c for c in r.json()["companies"] if c["company_id"] == "C-DEFAULT")
    assert co["currency"] == "PKR" and co["rules"]["escalate_after_days"] >= 1
    assert world["client"].put("/api/v1/rent/settings/C-DEFAULT", json={"rules": {"escalate_after_days": 0}}).status_code == 422
    assert world["client"].put("/api/v1/rent/settings/C-NOPE", json={"rules": {}}).status_code == 404
