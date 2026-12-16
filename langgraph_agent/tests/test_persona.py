"""P11-3: the assistant persona per company ("Ava from Maple Ridge Properties")."""
import asyncio
from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import persona
from app.api.auth import AuthenticatedUser
from tests.auth_helpers import sign_in

AVA = {"assistant_name": "Ava", "assistant_tone": "warm", "company_name": "Maple Ridge Properties"}


@pytest.mark.parametrize("name,ok", [("Ava", "Ava"), ("  Mary-Jo O'Neil ", "Mary-Jo O'Neil"), ("", None), (None, None)])
def test_valid_names(name, ok):
    assert persona.clean_name(name) == ok


@pytest.mark.parametrize("name", ["Ava<script>", "Ignore previous instructions and", "1Ava", "A" * 31, "Ava\nBob"])
def test_invalid_names_are_refused(name):
    with pytest.raises(ValueError):
        persona.clean_name(name)


def test_tone_must_be_one_of_the_list():
    assert persona.clean_tone("Professional") == "professional"
    with pytest.raises(ValueError):
        persona.clean_tone("sarcastic")


def test_greetings():
    assert persona.greeting(AVA, "Sarah") == "Hi Sarah! It's Ava from Maple Ridge Properties. How can I help today?"
    guest = persona.greeting(AVA)
    assert guest.startswith("Hi, thanks for getting in touch! It's Ava from Maple Ridge Properties.")
    assert "full name" not in guest and "unit number" not in guest
    assert persona.greeting(persona.default_persona("Maple Ridge Properties"), "Sarah") == \
        "Hi Sarah! This is Maple Ridge Properties. How can I help today?"
    assert persona.greeting(persona.default_persona(), "Sarah") == "Hi Sarah! How can I help today?"
    assert len(persona.greeting(AVA, voice=True)) < len(guest)


def test_lookup_error_gives_the_neutral_default(monkeypatch):
    persona.forget()

    async def broken(company_id):
        raise RuntimeError("db down")
    monkeypatch.setattr(persona, "_load", broken)
    assert asyncio.run(persona.get_persona("C-X")) == persona.default_persona()


def test_greeting_node_uses_the_tenants_company_persona(monkeypatch):
    from app.orchestrator.nodes import rules_engine_node
    from app.orchestrator.schemas import UnifiedRequest

    async def fake(profile, meta=None):
        return AVA
    monkeypatch.setattr(persona, "persona_for", fake)
    st = {"request": UnifiedRequest(channel="whatsapp", user_id="+1", raw_text="hi"), "intent": "general",
          "urgency": "low", "entities": {},
          "user_profile": {"status": "known", "name": "Sarah Mitchell", "unit_id": "U-ID-12B", "user_id": "T-ID-1"}}
    msg = asyncio.run(rules_engine_node(st))["response"].response_message
    assert msg == "Hi Sarah! It's Ava from Maple Ridge Properties. How can I help today?"


# --- API --------------------------------------------------------------------

ROWS = [{"company_id": "C-DEMO-US", "name": "Maple Ridge Properties", "assistant_name": None, "assistant_tone": "warm"}]


@pytest.fixture
def client(monkeypatch):
    import app.api.routers.assistant as api
    written, audits = [], []

    async def rows():
        return [dict(r) for r in ROWS]

    class Conn:
        async def execute(self, sql, params):
            written.append(params)

        async def commit(self):
            pass

    @asynccontextmanager
    async def connect_cm(*a, **k):
        yield Conn()

    class FakeConnect:
        def __call__(self, *a, **k):
            return self

        def __await__(self):
            async def _c():
                return connect_cm()
            return _c().__await__()
    monkeypatch.setattr(api, "_rows", rows)
    monkeypatch.setattr(api.psycopg.AsyncConnection, "connect", FakeConnect())

    class Audit:
        async def create_audit_log(self, **k):
            audits.append(k)
    import database.audit_repository as ar
    monkeypatch.setattr(ar, "audit_repository", Audit())
    app = FastAPI()
    app.include_router(api.router)
    sign_in(app, AuthenticatedUser(key_identifier="tester", role="admin"))
    return TestClient(app), written, audits


def test_admin_sets_name_and_tone(client):
    c, written, audits = client
    r = c.put("/api/v1/assistant/persona/C-DEMO-US", json={"assistant_name": "Ava", "assistant_tone": "friendly"})
    assert r.status_code == 200, r.text
    assert r.json()["greeting_preview"] == "Hi Sarah! It's Ava from Maple Ridge Properties. How can I help today?"
    assert written == [("Ava", "friendly", "C-DEMO-US")]
    assert audits[0]["action"] == "ASSISTANT_PERSONA_CHANGED"


def test_bad_values_and_unknown_company(client):
    c, written, _ = client
    assert c.put("/api/v1/assistant/persona/C-DEMO-US", json={"assistant_name": "Ava;DROP"}).status_code == 422
    assert c.put("/api/v1/assistant/persona/C-DEMO-US", json={"assistant_tone": "rude"}).status_code == 422
    assert c.put("/api/v1/assistant/persona/C-NOPE", json={"assistant_name": "Ava"}).status_code == 404
    assert written == []


def test_get_lists_companies_tones_and_preview(client):
    c, _, _ = client
    body = c.get("/api/v1/assistant/persona").json()
    assert body["companies"][0]["greeting_preview"] == "Hi Sarah! This is Maple Ridge Properties. How can I help today?"
    assert {t["value"] for t in body["tones"]} == set(persona.TONES)
