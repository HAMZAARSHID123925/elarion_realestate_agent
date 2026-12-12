"""P5-13: each company manages its own payment methods from the Rent page.
Admin only, validated, audited with before/after; the overview tells the page
whether to show the editors. Runs on the dev branch with a throwaway company."""
import json
import os
import uuid

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.routers import rent as rent_router

pytestmark = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


def _client(role):
    from app.api.auth import AuthenticatedUser, require_admin, require_auth
    from fastapi import HTTPException
    user = AuthenticatedUser(key_identifier=f"pytest-{role}", role=role)
    api = FastAPI()
    api.include_router(rent_router.router)
    api.dependency_overrides[require_auth] = lambda: user

    def admin_only():
        if role != "admin":
            raise HTTPException(status_code=403, detail="admin only")
        return user
    api.dependency_overrides[require_admin] = admin_only
    return TestClient(api)


@pytest.fixture
def company():
    url = os.environ["DATABASE_URL"]
    cid = f"C-PYTEST-{uuid.uuid4().hex[:6]}"
    with psycopg.connect(url) as c:
        c.execute("INSERT INTO companies (company_id, name, currency, timezone) VALUES (%s, 'Pytest Co', 'USD', 'America/Chicago')",
                  (cid,))
    yield {"id": cid, "url": url}
    with psycopg.connect(url) as c:
        c.execute("DELETE FROM audit_logs WHERE action = 'RENT_SETTINGS_CHANGED' AND details LIKE %s", (f"%{cid}%",))
        c.execute("DELETE FROM companies WHERE company_id = %s", (cid,))


def test_admin_sets_methods_audited(company):
    admin = _client("admin")
    path = f"/api/v1/rent/settings/{company['id']}"
    body = {"payment_methods": [{"method": " Online portal (sample) ", "details": "pay.example.com (sample)"},
                                {"method": "Bank transfer (sample)", "details": "  "}]}
    r = admin.put(path, json=body)
    assert r.status_code == 200, r.text
    assert r.json()["payment_methods"] == [
        {"method": "Online portal (sample)", "details": "pay.example.com (sample)"},
        {"method": "Bank transfer (sample)", "details": None}]
    with psycopg.connect(company["url"]) as c:
        row = c.execute("SELECT actor, details, before_state, after_state FROM audit_logs WHERE action = "
                        "'RENT_SETTINGS_CHANGED' AND details LIKE %s ORDER BY log_id DESC LIMIT 1",
                        (f"%{company['id']}%",)).fetchone()
    actor, details, before, after = row
    before = before if isinstance(before, dict) else json.loads(before)
    after = after if isinstance(after, dict) else json.loads(after)
    assert "pytest-admin" in actor and details.endswith("payment methods")
    assert before["payment_methods"] == [] and len(after["payment_methods"]) == 2
    # other companies untouched; clearing works
    assert admin.put(path, json={"payment_methods": []}).json()["payment_methods"] == []


def test_bad_methods_refused(company):
    admin = _client("admin")
    path = f"/api/v1/rent/settings/{company['id']}"
    dup = {"payment_methods": [{"method": "Cash"}, {"method": "cash "}]}
    assert admin.put(path, json=dup).status_code == 422
    assert admin.put(path, json={"payment_methods": [{"method": "   "}]}).status_code == 422
    assert admin.put(path, json={"payment_methods": [{"method": f"M{i}"} for i in range(11)]}).status_code == 422


def test_non_admin_cannot_edit_and_page_knows(company):
    staff = _client("staff")
    assert staff.put(f"/api/v1/rent/settings/{company['id']}", json={"payment_methods": [{"method": "Cash"}]}).status_code == 403
    assert staff.get("/api/v1/rent/overview?limit=1").json()["can_edit_settings"] is False
    assert _client("admin").get("/api/v1/rent/overview?limit=1").json()["can_edit_settings"] is True
