"""P5-1: migration 016 (rent ledger, companies) is applied on the dev branch.
Read-only."""
import os

import psycopg
import pytest

pytestmark = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                                reason="needs the Neon dev branch (.env.test)")


def _cols(cur, table):
    cur.execute("select column_name from information_schema.columns where table_name=%s", (table,))
    return {r[0] for r in cur.fetchall()}


def test_ledger_tables_and_columns():
    with psycopg.connect(os.environ["DATABASE_URL"]) as c, c.cursor() as cur:
        assert {"currency", "timezone", "rent_settings", "payment_methods"} <= _cols(cur, "companies")
        assert {"company_id", "currency"} <= _cols(cur, "properties")
        assert {"lease_id", "due_date", "amount", "currency", "amount_paid", "status", "on_hold",
                "pre_due_reminder_at", "due_reminder_at", "last_followup_at", "followup_count",
                "escalated_at", "escalation_id"} <= _cols(cur, "rent_charges")
        assert {"charge_id", "amount", "status", "source", "decided_by", "decision_note"} <= _cols(cur, "rent_payments")
        assert {"charge_id", "kind", "status", "mode", "template"} <= _cols(cur, "rent_reminders")
        cur.execute("select count(*) from properties where company_id is null")
        assert cur.fetchone()[0] == 0


def test_status_check_constraint():
    with psycopg.connect(os.environ["DATABASE_URL"]) as c, c.cursor() as cur:
        with pytest.raises(psycopg.errors.CheckViolation):
            cur.execute("insert into rent_charges (lease_id, tenant_id, due_date, amount, currency, status) "
                        "values ('L-TEST-01', 'T-TEST-01', '2099-01-01', 1, 'PKR', 'MAYBE')")
        c.rollback()
