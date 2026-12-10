"""
H3 regression: vendors are ranked contracted -> same category + service area
(property, then city) -> general pool, instead of an exact
service_area = property_id filter that matched nothing outside P-100.
"""
import json
import os
import sys
import uuid

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.utils.vendor_ranking import rank_vendors  # noqa: E402


def v(vid, cat, area, contracted_for=None, emergency=True, cap=5, jobs=0, active=True):
    return {"vendor_id": vid, "name": vid, "phone": "+920000000000", "category": cat,
            "service_area": area, "is_contracted": bool(contracted_for),
            "contracted_property_id": contracted_for, "accepts_emergency": emergency,
            "capacity": cap, "active_jobs": jobs, "active": active}


def winner(vendors, **kw):
    for t in rank_vendors(vendors, **kw):
        if t.best:
            return t.tier, t.best["vendor_id"]
    return "EXHAUSTED", None


KW = dict(property_id="P-1", category="plumbing", is_emergency=False, property_city="Lahore")


def test_contracted_vendor_wins():
    vs = [v("CITY", "plumbing", "Lahore"), v("PROP", "plumbing", "P-1"),
          v("CONTRACT", "plumbing", "P-9", contracted_for="P-1")]
    assert winner(vs, **KW) == ("CONTRACTED", "CONTRACT")


def test_property_area_before_city_area():
    vs = [v("CITY", "plumbing", "lahore "), v("PROP", "plumbing", "P-1", jobs=3)]
    assert winner(vs, **KW) == ("LOCATION_BASED", "PROP")


def test_city_area_matches_case_insensitively():
    vs = [v("CITY", "plumbing", " LAHORE"), v("ELSEWHERE", "plumbing", "Karachi")]
    assert winner(vs, **KW) == ("LOCATION_BASED", "CITY")


def test_wrong_category_never_wins_location_tier():
    vs = [v("ELEC", "electrical", "P-1")]
    assert winner(vs, **KW) == ("EXHAUSTED", None)


def test_general_pool_general_vendor_at_property_then_on_call():
    vs = [v("POOL", "general", "FALLBACK_POOL"), v("GEN", "general", "P-1")]
    assert winner(vs, **KW) == ("FALLBACK_POOL", "GEN")
    vs = [v("POOLGEN", "general", "FALLBACK_POOL"), v("POOLPLB", "plumbing", "FALLBACK_POOL", jobs=4)]
    assert winner(vs, **KW) == ("FALLBACK_POOL", "POOLPLB")


def test_old_bug_plumbing_at_other_property_falls_back_to_general_pool():
    # Before H3: P-TEST-01 plumbing found nothing because the on-call pool vendor is "general".
    vs = [v("V-100", "plumbing", "P-100", contracted_for="P-100"), v("V-105", "general", "FALLBACK_POOL")]
    assert winner(vs, **KW) == ("FALLBACK_POOL", "V-105")


def test_capacity_and_emergency_filters():
    vs = [v("FULL", "plumbing", "P-1", cap=2, jobs=2), v("NOEMG", "plumbing", "P-1", emergency=False),
          v("OK", "plumbing", "Lahore")]
    assert winner(vs, **KW) == ("LOCATION_BASED", "NOEMG")
    assert winner(vs, **{**KW, "is_emergency": True}) == ("LOCATION_BASED", "OK")
    tiers = rank_vendors(vs, **{**KW, "is_emergency": True})
    loc = [t for t in tiers if t.tier == "LOCATION_BASED"][0]
    assert {s["skip_reason"] for s in loc.skipped} == {"at capacity", "does not take emergency jobs"}


def test_least_busy_first_within_tier():
    vs = [v("BUSY", "plumbing", "P-1", jobs=4), v("FREE", "plumbing", "P-1", jobs=0)]
    assert winner(vs, **KW) == ("LOCATION_BASED", "FREE")


# ── Integration: the real assign_vendor tool on the dev branch ───────────────

def _dev_db_ready() -> bool:
    return bool(os.getenv("DATABASE_URL")) and os.getenv("ELARION_TEST_BRANCH_GUARD") == "1"


@pytest.mark.skipif(not _dev_db_ready(), reason="needs the guarded dev-branch test environment")
@pytest.mark.asyncio
async def test_assign_vendor_for_test_properties_on_dev_branch():
    import psycopg
    import mcp_server

    url = os.environ["DATABASE_URL"]
    with psycopg.connect(url) as c:
        have = {r[0] for r in c.execute("SELECT vendor_id FROM vendors WHERE vendor_id LIKE 'V-TEST-%' AND active")}
    if not {"V-TEST-01P", "V-TEST-02P", "V-TEST-02G"} <= have:
        pytest.skip("test vendors not seeded on the dev branch")

    cases = [("P-TEST-01", "T-TEST-01", "U-TEST-01", "plumbing", "medium", "CONTRACTED", "V-TEST-01P"),
             ("P-TEST-02", "T-TEST-02", "U-TEST-02", "plumbing", "emergency", "LOCATION_BASED", "V-TEST-02P"),
             ("P-TEST-02", "T-TEST-02", "U-TEST-02", "general", "low", "LOCATION_BASED", "V-TEST-02G"),
             ("P-TEST-01", "T-TEST-01", "U-TEST-01", "electrical", "low", "FALLBACK_POOL", "V-TEST-01G")]
    ids = []
    try:
        with psycopg.connect(url) as c:
            for prop, tenant, unit, cat, urg, *_ in cases:
                tid = f"TKT-PYT-{uuid.uuid4().hex[:8]}"
                ids.append(tid)
                c.execute("""INSERT INTO maintenance_tickets (ticket_id, tenant_id, property_id, unit_id, category,
                             description, urgency, status, source_channel, created_by, idempotency_key)
                             VALUES (%s,%s,%s,%s,%s,'pytest H3',%s,'CLOSED','api','pytest',%s)""",
                          (tid, tenant, prop, unit, cat, urg, tid))
            c.commit()
        for tid, (prop, _t, _u, cat, urg, tier, vendor) in zip(ids, cases):
            out = json.loads(await mcp_server.assign_vendor(tid, cat, prop, urg))
            assert out["status"] == "matched", out
            assert (out["strategy"], out["vendor"]["vendor_id"]) == (tier, vendor)
        with psycopg.connect(url) as c:
            n = c.execute("SELECT count(*) FROM assignment_attempts WHERE ticket_id = ANY(%s) AND result='MATCHED'",
                          (ids,)).fetchone()[0]
            assert n == 4
    finally:
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM assignment_attempts WHERE ticket_id = ANY(%s)", (ids,))
            c.execute("DELETE FROM maintenance_tickets WHERE ticket_id = ANY(%s)", (ids,))
            c.commit()
        if mcp_server.pool is not None:
            await mcp_server.pool.close()
            mcp_server.pool = None
