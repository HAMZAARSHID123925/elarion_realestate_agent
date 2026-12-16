"""P10-1: dashboard JWT login, logout, change password, and role-based API access
(viewer read-only; coordinator day-to-day; manager money and records; admin settings,
payment methods, knowledge base, automations, jobs)."""
import pytest
from fastapi import FastAPI, Security
from fastapi.testclient import TestClient

import app.api.auth as auth
from app.api.auth import AuthenticatedUser
from app.services.auth_service import auth_service


@pytest.fixture
def auth_on(monkeypatch):
    monkeypatch.setattr(auth, "is_auth_enabled", lambda: True)


def token(role, sub="USR-T1"):
    return auth_service.create_access_token({"sub": sub, "role": role})


def bearer(role):
    return {"Authorization": f"Bearer {token(role)}"}


# ── role checks ──────────────────────────────────────────────────────────────

def _guard_app():
    api = FastAPI()
    for name in ("viewer", "coordinator", "manager", "admin"):
        dep = getattr(auth, f"require_{name}")
        api.add_api_route(f"/{name}", (lambda d: (lambda user=Security(d): {"role": user.role}))(dep))
    api.add_api_route("/workflow", lambda user=Security(auth.require_manager_or_service): {"role": user.role})
    api.add_api_route("/any", lambda user=Security(auth.require_auth): {"role": user.role})
    return TestClient(api)


@pytest.mark.parametrize("role,allowed", [
    ("viewer", {"viewer"}),
    ("coordinator", {"viewer", "coordinator"}),
    ("manager", {"viewer", "coordinator", "manager"}),
    ("admin", {"viewer", "coordinator", "manager", "admin"}),
])
def test_each_role_includes_the_lower_ones(auth_on, role, allowed):
    c = _guard_app()
    for level in ("viewer", "coordinator", "manager", "admin"):
        r = c.get(f"/{level}", headers=bearer(role))
        assert r.status_code == (200 if level in allowed else 403), (role, level, r.text)
    assert c.get("/any", headers=bearer(role)).status_code == 200


def test_legacy_read_only_is_a_viewer(auth_on):
    c = _guard_app()
    assert c.get("/viewer", headers=bearer("read_only")).json() == {"role": "viewer"}
    assert c.get("/coordinator", headers=bearer("read_only")).status_code == 403


def test_no_token_is_401_and_bad_token_is_401(auth_on):
    c = _guard_app()
    assert c.get("/viewer").status_code == 401
    assert c.get("/viewer", headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_a_login_token_cannot_claim_service_or_an_unknown_role(auth_on):
    c = _guard_app()
    assert c.get("/workflow", headers=bearer("service")).status_code == 401
    assert c.get("/viewer", headers=bearer("superuser")).status_code == 401


def test_service_key_passes_only_where_allowed(auth_on, monkeypatch):
    monkeypatch.setenv("API_KEYS_SERVICE", "svc-key-123")
    c = _guard_app()
    h = {"X-API-Key": "svc-key-123"}
    assert c.get("/workflow", headers=h).status_code == 200
    assert c.get("/any", headers=h).status_code == 200
    assert c.get("/manager", headers=h).status_code == 403
    assert c.get("/admin", headers=h).status_code == 403


def test_auth_off_is_a_dev_admin():
    assert auth.is_auth_enabled() is False      # .env.test default for the suite
    assert _guard_app().get("/admin").json() == {"role": "admin"}


# ── every dashboard API has the intended role ───────────────────────────────

ADMIN = {
    ("PUT", "/api/v1/rent/settings/{company_id}"),                 # payment methods / rent settings
    ("PUT", "/api/v1/assistant/persona/{company_id}"),             # P11-3 assistant name and tone
    ("POST", "/api/v1/knowledge/documents"), ("DELETE", "/api/v1/knowledge/documents/{doc_id}"),
    ("PATCH", "/api/v1/dashboard/automations/{automation_id}"), ("POST", "/api/v1/dashboard/automations"),
    ("DELETE", "/api/v1/dashboard/automations/{automation_id}"),
    ("POST", "/api/v1/jobs/{job_name}/run"), ("GET", "/api/v1/jobs/dead-letter"), ("GET", "/metrics"),
}
ADMIN_OR_SERVICE = {("POST", "/api/v1/pipeline/message")}
MANAGER = {
    ("POST", "/api/v1/approvals/renewals/{notification_id}/decision"),
    ("POST", "/api/v1/rent/payments/{payment_id}/decision"), ("POST", "/api/v1/rent/charges/{charge_id}/mark-paid"),
    ("POST", "/api/v1/rent/charges/{charge_id}/hold"),
    ("POST", "/api/v1/properties"), ("PATCH", "/api/v1/properties/{property_id}"),
    ("PATCH", "/api/v1/properties/{property_id}/status"), ("DELETE", "/api/v1/properties/{property_id}"),
    ("POST", "/api/v1/tenants"), ("PATCH", "/api/v1/tenants/{tenant_id}"),
}
MANAGER_OR_SERVICE = {
    ("POST", "/api/v1/tenants/{tenant_id}/hold"), ("POST", "/api/v1/workflows/rent-reminder/run"),
    ("POST", "/api/v1/workflows/rent-reminder/evaluate"), ("POST", "/api/v1/workflows/lease-expiry/scan"),
    ("POST", "/api/v1/workflows/renewal-reminder/scan"),
}
COORDINATOR = {
    ("POST", "/api/v1/approvals/maintenance/decision"), ("POST", "/api/v1/approvals/escalations/{escalation_id}/decision"),
    ("POST", "/api/v1/dashboard/conversations/{conversation_id}/review"),
    ("PATCH", "/api/v1/escalations/{escalation_id}/resolve"), ("POST", "/api/v1/faq/query"),
    ("POST", "/api/v1/maintenance/tickets"), ("PATCH", "/api/v1/maintenance/tickets/{ticket_id}"),
}
OPEN = {("GET", "/health"), ("GET", "/ready"), ("POST", "/api/v1/auth/login")}
ANY_USER_WRITES = {("POST", "/api/v1/auth/logout"), ("POST", "/api/v1/auth/change-password")}


def _route_guards():
    from app.server import app as server_app
    from fastapi.routing import APIRoute
    out = {}
    for route in server_app.routes:
        if not isinstance(route, APIRoute):
            continue
        names = set()
        stack = list(route.dependant.dependencies)
        while stack:
            d = stack.pop()
            names.add(getattr(d.call, "__name__", ""))
            stack.extend(d.dependencies)
        for method in route.methods:
            out[(method, route.path)] = {n for n in names if n.startswith("require_")}
    return out


def test_every_route_has_the_intended_role():
    expected_guard = {}
    for keys, guard in ((ADMIN, "require_admin"), (ADMIN_OR_SERVICE, "require_admin_or_service"),
                        (MANAGER, "require_manager"), (MANAGER_OR_SERVICE, "require_manager_or_service"),
                        (COORDINATOR, "require_coordinator"), (ANY_USER_WRITES, "require_auth")):
        for k in keys:
            expected_guard[k] = guard
    wrong = []
    for key, guards in _route_guards().items():
        method, path = key
        if key in OPEN:
            if guards:
                wrong.append((key, guards, "should be open"))
            continue
        want = expected_guard.get(key) or ("require_auth" if method == "GET" else None)
        if want is None:
            wrong.append((key, guards, "write route missing from the role matrix"))
        elif guards != {want}:
            wrong.append((key, guards, want))
    assert wrong == []


def test_viewer_cannot_write_anywhere():
    for (method, path), guards in _route_guards().items():
        if method != "GET" and (method, path) not in OPEN | ANY_USER_WRITES:
            assert guards and guards != {"require_auth"}, (method, path)


# ── login / logout / me / change password ───────────────────────────────────

class _Users:
    def __init__(self):
        self.rows = {}
        self.logins = []

    def add(self, email, password, role="admin", active=True, name="Dev Admin"):
        uid = f"USR-{len(self.rows) + 1}"
        self.rows[uid] = {"user_id": uid, "email": email, "name": name, "role": role, "active": active,
                          "password_hash": auth_service.get_password_hash(password)}
        return uid

    async def get_user_by_email(self, email):
        return next((dict(r) for r in self.rows.values() if r["email"].lower() == email.lower()), None)

    async def get_user_by_id(self, uid):
        return dict(self.rows[uid]) if uid in self.rows else None

    async def record_login(self, uid):
        self.logins.append(uid)

    async def update_password(self, uid, password_hash):
        self.rows[uid]["password_hash"] = password_hash
        return True


@pytest.fixture
def users(monkeypatch, auth_on):
    import app.api.routers.auth as auth_router
    fake = _Users()
    audits = []

    async def audit(action, actor, details):
        audits.append(action)
    monkeypatch.setattr(auth_router, "user_repository", fake)
    monkeypatch.setattr(auth_router, "_audit", audit)
    auth_router._failures.clear()
    api = FastAPI()
    api.include_router(auth_router.router)
    fake.client, fake.audits = TestClient(api), audits
    return fake


def login(users, email, password):
    return users.client.post("/api/v1/auth/login", data={"username": email, "password": password})


def test_login_gives_a_token_with_the_role_and_me_shows_the_name(users):
    uid = users.add("admin@elarion.local", "correct horse battery")
    r = login(users, "Admin@Elarion.local", "correct horse battery")
    assert r.status_code == 200
    tok = r.json()["access_token"]
    assert auth_service.verify_access_token(tok)["role"] == "admin" and users.logins == [uid]
    me = users.client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok}"}).json()
    assert me["name"] == "Dev Admin" and me["role"] == "admin" and me["auth_enabled"] is True
    assert "AUTH_LOGIN_SUCCESS" in users.audits


def test_wrong_password_unknown_email_inactive_and_lockout(users):
    users.add("a@x.local", "right-password-1")
    users.add("off@x.local", "right-password-2", active=False)
    assert login(users, "a@x.local", "nope").status_code == 401
    assert login(users, "nobody@x.local", "nope").status_code == 401
    assert login(users, "off@x.local", "right-password-2").status_code == 403
    for _ in range(4):
        login(users, "a@x.local", "nope")
    assert login(users, "a@x.local", "right-password-1").status_code == 429   # locked after 5 failures


def test_legacy_read_only_user_logs_in_as_viewer(users):
    users.add("v@x.local", "viewer-password", role="read_only")
    tok = login(users, "v@x.local", "viewer-password").json()["access_token"]
    assert auth_service.verify_access_token(tok)["role"] == "viewer"


def test_logout_needs_a_token_and_is_audited(users):
    users.add("a@x.local", "right-password-1")
    tok = login(users, "a@x.local", "right-password-1").json()["access_token"]
    assert users.client.post("/api/v1/auth/logout").status_code == 401
    assert users.client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {tok}"}).status_code == 204
    assert "AUTH_LOGOUT" in users.audits


def test_change_password(users):
    users.add("a@x.local", "old-password-123")
    h = {"Authorization": f"Bearer {login(users, 'a@x.local', 'old-password-123').json()['access_token']}"}
    post = lambda cur, new: users.client.post("/api/v1/auth/change-password", headers=h,  # noqa: E731
                                              json={"current_password": cur, "new_password": new})
    assert post("wrong", "brand-new-password").status_code == 400
    assert post("old-password-123", "short").status_code == 400
    assert post("old-password-123", "old-password-123").status_code == 400
    assert post("old-password-123", "brand-new-password").status_code == 204
    assert login(users, "a@x.local", "old-password-123").status_code == 401
    assert login(users, "a@x.local", "brand-new-password").status_code == 200


def test_me_for_a_deactivated_user_is_401(users):
    uid = users.add("a@x.local", "right-password-1")
    tok = login(users, "a@x.local", "right-password-1").json()["access_token"]
    users.rows[uid]["active"] = False
    assert users.client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


# ── create_dashboard_user.py refuses unsafe use ─────────────────────────────

def test_user_script_refuses_an_output_file_inside_the_repo(tmp_path, monkeypatch, capsys):
    import os
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), "scripts"))
    import create_dashboard_user as script
    repo_file = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "login.txt")
    monkeypatch.setattr(sys, "argv", ["x", "--email", "a@x.local", "--name", "A", "--role", "admin", "--out", repo_file])
    assert script.main() == 2 and not os.path.exists(repo_file)
    monkeypatch.setattr(sys, "argv", ["x", "--email", "a@x.local", "--name", "A", "--role", "admin",
                                      "--out", str(tmp_path / "l.txt"), "--env-file", ".env"])
    assert script.main() == 2 and not (tmp_path / "l.txt").exists()   # main needs --confirm-main
