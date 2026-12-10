"""C2 regression: phone numbers from every channel resolve to the same tenant."""
import json
import os
import sys

import pytest

from app.utils.phone import normalize_contact, normalize_phone

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)


@pytest.mark.parametrize("raw", [
    "+923710151072",        # stored form / VAPI customer.number
    "923710151072",         # WhatsApp Cloud API `from`
    "03710151072",          # national
    "+92 371 0151072",      # spaces
    "+92-371-0151072",      # dashes
    "0092 371 0151072",     # 00 prefix
    "(0371) 015-1072",      # brackets
    " whatsapp:+923710151072 ",
])
def test_all_formats_normalize_to_e164(raw):
    assert normalize_phone(raw) == "+923710151072"
    assert normalize_contact(raw) == "+923710151072"


@pytest.mark.parametrize("raw", [None, "", "abc", "12345", "call_8f2c1e", "+1234567890123456"])
def test_non_phone_values_are_not_phones(raw):
    assert normalize_phone(raw) is None


def test_contact_keeps_emails_and_ids():
    assert normalize_contact("  Tenant@Example.COM ") == "tenant@example.com"
    assert normalize_contact("call_8f2c1e") == "call_8f2c1e"
    assert normalize_contact(None) is None


def test_other_country_codes_are_kept():
    assert normalize_phone("+44 20 7946 0958") == "+442079460958"
    assert normalize_phone("14155550123") == "+14155550123"


def test_tenant_repository_normalizes_before_writing():
    from database.tenant_repository import _normalize_contacts
    out = _normalize_contacts({"phone_or_email": "0371-0151072", "tenant_phone": "92 371 0151072",
                               "tenant_name": "X"})
    assert out["phone_or_email"] == "+923710151072"
    assert out["tenant_phone"] == "+923710151072"
    assert out["tenant_name"] == "X"


# ── Integration: the real lookup_tenant tool against the dev branch ──────────

def _dev_db_ready() -> bool:
    url = os.getenv("DATABASE_URL", "")
    return bool(url) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_lookup_tenant_matches_every_format():
    import mcp_server
    try:
        first = json.loads(await mcp_server.lookup_tenant("+923710151072"))
        if first.get("error"):
            pytest.skip("test tenant T-TEST-01 not seeded on this branch")
        for raw in ["923710151072", "03710151072", "+92 371 0151072", "+92-371-0151072",
                    "0092 371 0151072"]:
            result = json.loads(await mcp_server.lookup_tenant(raw))
            assert result.get("tenant_id") == "T-TEST-01", (raw, result)
        two = json.loads(await mcp_server.lookup_tenant("923245096264"))
        assert two.get("tenant_id") == "T-TEST-02", two
        unknown = json.loads(await mcp_server.lookup_tenant("923000000099"))
        assert unknown.get("error") == "Tenant not found"
    finally:
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
