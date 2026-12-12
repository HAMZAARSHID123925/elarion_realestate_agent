"""Phase 5 data step (user decision 2026-12-12): a second company C-DEMO-US
(USD, America/Chicago, default rules, clearly-marked sample payment methods)
and the demo property P-100 moved to it. C-DEFAULT and every other property
are left alone. Idempotent; audited; prints companies and properties after.

    python database/scripts/phase5_demo_us_company.py <env file> [--apply]

Without --apply it only shows what it would change. Needs migration 016.
"""
import json
import sys

import psycopg
from dotenv import dotenv_values
from psycopg.rows import dict_row

COMPANY = {"company_id": "C-DEMO-US", "name": "Demo company (US)", "currency": "USD", "timezone": "America/Chicago",
           "payment_methods": [{"method": "Online portal (sample)", "details": "Sample only, not a real portal"},
                               {"method": "Bank transfer (sample)", "details": "Sample only, not a real account"}]}
PROPERTY = "P-100"
ACTOR = "admin:phase5-setup"


def main(env_file: str, apply: bool) -> None:
    url = dotenv_values(env_file).get("DATABASE_URL")
    if not url:
        sys.exit(f"No DATABASE_URL in {env_file}")
    with psycopg.connect(url, row_factory=dict_row) as c:
        c.execute("SET TIME ZONE 'UTC'")
        if not c.execute("SELECT to_regclass('public.companies') AS t").fetchone()["t"]:
            sys.exit("companies table missing: apply migration 016 first")
        have = c.execute("SELECT * FROM companies WHERE company_id = %s", (COMPANY["company_id"],)).fetchone()
        prop = c.execute("SELECT property_id, company_id FROM properties WHERE property_id = %s", (PROPERTY,)).fetchone()
        if not prop:
            sys.exit(f"{PROPERTY} not found")
        open_charges = c.execute("SELECT count(*) AS n FROM rent_charges WHERE property_id = %s AND status <> 'PAID'",
                                 (PROPERTY,)).fetchone()["n"]
        print(f"plan: company {COMPANY['company_id']} {'exists' if have else 'will be created'}; "
              f"{PROPERTY} company {prop['company_id']} -> {COMPANY['company_id']}; unpaid charges on it: {open_charges}")
        if open_charges:
            sys.exit("Unpaid rent charges on P-100 carry their old currency; stopping so you can decide.")
        if apply:
            if not have:
                c.execute("INSERT INTO companies (company_id, name, currency, timezone, payment_methods) "
                          "VALUES (%s, %s, %s, %s, %s::jsonb)",
                          (COMPANY["company_id"], COMPANY["name"], COMPANY["currency"], COMPANY["timezone"],
                           json.dumps(COMPANY["payment_methods"])))
                c.execute("INSERT INTO audit_logs (action, details, actor, before_state, after_state) VALUES "
                          "('RENT_SETTINGS_CHANGED', %s, %s, NULL, %s::jsonb)",
                          (f"Company {COMPANY['company_id']} created (USD, America/Chicago, default rules, sample "
                           f"payment methods)", ACTOR, json.dumps(COMPANY)))
            if prop["company_id"] != COMPANY["company_id"]:
                c.execute("UPDATE properties SET company_id = %s WHERE property_id = %s", (COMPANY["company_id"], PROPERTY))
                c.execute("INSERT INTO audit_logs (action, details, actor, before_state, after_state) VALUES "
                          "('PROPERTY_COMPANY_CHANGED', %s, %s, %s::jsonb, %s::jsonb)",
                          (f"{PROPERTY} moved to {COMPANY['company_id']}", ACTOR,
                           json.dumps({"company_id": prop["company_id"]}), json.dumps({"company_id": COMPANY["company_id"]})))
            c.commit()
            print("applied")
        print("\ncompanies:")
        for r in c.execute("SELECT company_id, name, currency, timezone, rent_settings, payment_methods FROM companies ORDER BY 1"):
            print(" ", json.dumps(r, default=str))
        print("properties:")
        for r in c.execute("SELECT p.property_id, p.title, p.city, p.country, p.company_id, p.currency AS property_currency, "
                           "COALESCE(NULLIF(p.currency, ''), co.currency) AS effective_currency, co.timezone, "
                           "(SELECT count(*) FROM leases l WHERE l.property_id = p.property_id AND l.status = 'active') AS active_leases "
                           "FROM properties p LEFT JOIN companies co ON co.company_id = p.company_id ORDER BY 1"):
            print(" ", json.dumps(r, default=str))


if __name__ == "__main__":
    main(sys.argv[1], "--apply" in sys.argv[2:])
