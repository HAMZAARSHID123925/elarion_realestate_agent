"""P5-2: currency formatting, rules and due dates (pure), charge generation and
tenant account on the dev branch (throwaway lease, deleted afterwards)."""
import os
import uuid
from datetime import date

import psycopg
import pytest

from app.core_workflows.rent_reminder import ledger
from app.money import format_money, resolve_currency


@pytest.mark.parametrize("amount,cur,text", [
    (55000, "PKR", "PKR 55,000"), (1250.5, "USD", "$1,250.50"), (900, "gbp", "£900"),
    (100, "AED", "AED 100"), (12.5, None, "12.50"), (None, "USD", "—"), ("75000.00", "PKR", "PKR 75,000"),
])
def test_format_money(amount, cur, text):
    assert format_money(amount, cur) == text


def test_resolve_currency_property_overrides_company():
    assert resolve_currency("usd", "PKR") == "USD"
    assert resolve_currency(None, "GBP") == "GBP"
    assert resolve_currency(None, None) is None


def test_rules_defaults_and_overrides():
    r = ledger.rules_for({"escalate_after_days": 10, "unknown_key": 1, "grace_period_days": None})
    assert r["escalate_after_days"] == 10 and r["reminder_days_before"] == 3 and r["grace_period_days"] == 0
    assert "unknown_key" not in r


def test_due_dates_clamp_to_month_end_and_respect_start_and_lookahead():
    assert ledger.due_date_in_month(2027, 2, 31) == date(2027, 2, 28)
    today = date(2027, 2, 26)
    ds = ledger.candidate_due_dates(today, date(2026, 1, 31), None, None, 3, None)
    assert ds == [date(2027, 1, 31), date(2027, 2, 28)]           # March 31 is beyond the lookahead
    ds = ledger.candidate_due_dates(date(2026, 12, 11), date(2026, 3, 1), None, 1, 3, date(2026, 12, 11))
    assert ds == []                                                # Dec 1 is before the ledger start; Jan 1 too far
    ds = ledger.candidate_due_dates(date(2026, 12, 29), date(2026, 3, 1), None, 1, 3, date(2026, 12, 11))
    assert ds == [date(2027, 1, 1)]


needs_dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                               reason="needs the Neon dev branch (.env.test)")


@needs_dev
@pytest.mark.asyncio
async def test_charge_generation_and_account_on_dev():
    lease_id = f"L-PYTEST-{uuid.uuid4().hex[:6]}"
    url = os.environ["DATABASE_URL"]
    async with await psycopg.AsyncConnection.connect(url) as c:
        await c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, unit_id, lease_start_date, lease_end_date, "
                        "monthly_rent, status) VALUES (%s, 'T-TEST-02', 'P-TEST-02', NULL, '2026-01-15', '2027-06-30', "
                        "1234.5, 'active')", (lease_id,))
        await c.commit()
    try:
        async with await psycopg.AsyncConnection.connect(url) as c:
            out = await ledger.ensure_charges(date(2027, 1, 13), conn=c, lease_ids=[lease_id])
            again = await ledger.ensure_charges(date(2027, 1, 13), conn=c, lease_ids=[lease_id])
        mine = [x for x in out["created"] if x["lease_id"] == lease_id]
        # Dec 15 and Jan 15 (Feb 15 is beyond the 3-day lookahead; Nov 15 is before the dev ledger start)
        assert [x["due_date"] for x in mine] == ["2026-12-15", "2027-01-15"] and len(out["created"]) == 2
        assert not [x for x in again["created"] if x["lease_id"] == lease_id]
        charge = await ledger.get_charge(mine[0]["charge_id"])
        assert charge["currency"] == "PKR" and charge["balance"] == 1234.5 and charge["status"] == "DUE"
        assert charge["claim_pending"] is False and charge["rules"]["escalate_after_days"] == 5
    finally:
        async with await psycopg.AsyncConnection.connect(url) as c:
            await c.execute("DELETE FROM rent_charges WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM leases WHERE lease_id = %s", (lease_id,))
            await c.commit()
