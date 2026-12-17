"""P6-8: POST /api/v1/faq/query (dashboard "Ask UnitRally") answers as one
company's tenants would be answered, with sources; says plainly when the
documents don't cover a question (no tenant hand-off is created for staff);
keeps a property search going through the returned context; needs sign-in."""
import os
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.api.routers import faq as fr


def client(signed_in=True):
    from app.api.auth import AuthenticatedUser, require_coordinator
    api = FastAPI()
    api.include_router(fr.router)
    if signed_in:  # P10-1: Ask UnitRally needs the coordinator role
        api.dependency_overrides[require_coordinator] = lambda: AuthenticatedUser(key_identifier="pytest", role="coordinator")
    return TestClient(api)


def test_needs_sign_in(monkeypatch):
    import app.api.auth as auth
    monkeypatch.setattr(auth, "is_auth_enabled", lambda: True)
    r = client(signed_in=False).post("/api/v1/faq/query", json={"query": "hi", "company_id": "C-DEMO-US"})
    assert r.status_code in (401, 403)


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
def test_answer_with_source_and_not_covered_note(monkeypatch):
    import app.department_nodes as dn
    raised = []
    monkeypatch.setattr(dn, "make_escalation", lambda *a, **k: raised.append(a))
    c = client()
    r = c.post("/api/v1/faq/query", json={"query": "How much is the pet deposit?", "company_id": "C-DEMO-US"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert "$400" in body["answer"] and body["would_hand_off"] is False
    assert body["sources"] and body["sources"][0]["title"] == "SAMPLE Pet Policy"
    r = c.post("/api/v1/faq/query", json={"query": "Is there a bike storage room?", "company_id": "C-DEMO-US"})
    body = r.json()
    assert body["would_hand_off"] is True and "would be handed to your team" in body["answer"]
    assert "passed your question" not in body["answer"] and "bike" not in body["answer"].lower()
    r = c.post("/api/v1/faq/query", json={"query": "How much is the pet deposit?", "company_id": "C-DEFAULT"})
    # C-DEFAULT has its own SAMPLE handbook on dev since 17 Dec: never C-DEMO-US's $400 deposit
    assert "$400" not in r.json()["answer"] and all(s["title"] != "SAMPLE Pet Policy" for s in r.json()["sources"])
    assert raised == []  # staff questions never raise a tenant hand-off
    assert c.post("/api/v1/faq/query", json={"query": "x", "company_id": "C-NOPE"}).status_code == 404


@dev
def test_property_search_keeps_context():
    c = client()
    a = c.post("/api/v1/faq/query", json={"query": "I want to rent a house in Austin", "company_id": "C-DEMO-US"}).json()
    assert "budget" in a["answer"].lower() and a["context"]["property_search"]["open"] is True
    b = c.post("/api/v1/faq/query", json={"query": "3k", "company_id": "C-DEMO-US", "context": a["context"]}).json()
    assert "$2,895/month" in b["answer"] and b["context"]["property_search"]["open"] is False, b["answer"]
