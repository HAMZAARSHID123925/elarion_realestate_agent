"""Rebuild the Neon DEV/testing branch (.env.test): pending migrations + all dev test data.

    cd langgraph_agent
    ../elarion_realestate/Scripts/python.exe scripts/seed_dev.py [--no-migrate] [--no-docs]
            [--admin-out C:/Users/<you>/Documents/elarion_dev_admin_login.txt] [--reset-admin]

Refuses to run on main: the database must come from .env.test, its host must differ
from .env's (main), and the test safety guard must accept it. Idempotent: run it
again any time (e.g. after a branch is reset or recreated).

What it does
 1. Migrations main doesn't have yet: 017 (knowledge + listings), 018 (dashboard
    roles), 019 (assistant persona). All are safe to re-run.
 2. Companies: C-DEFAULT (PKR) and C-DEMO-US (USD, America/Chicago, SAMPLE payment
    methods); P-100 belongs to C-DEMO-US.
 3. PK test data (C-DEFAULT, Lahore): P-TEST-01/02, U-TEST-01 "T1-101" / U-TEST-02
    "T2-202", T-TEST-01 "Test Tenant One" +923710151072, T-TEST-02 "Test Tenant Two"
    +923245096264, L-TEST-01 (PKR 55,000, ends 2027-01-31), L-TEST-02 (PKR 75,000,
    ends 2027-06-30).
 4. US test data (C-DEMO-US, P-100): T-TEST-US1 "Test Tenant US" +15125550101 in
    U-TEST-US1 "Apt 7C (test)", L-TEST-US1 ($1,950); T-TEST-ID1 "Sarah Mitchell"
    +15125550111 in U-TEST-ID1 "Apt 12B", L-TEST-ID1 ($1,950).
 5. Test vendors for the vendor-ranking tiers: V-TEST-01P (contracted plumber for
    P-TEST-01), V-TEST-02P (Lahore plumber, emergencies), V-TEST-02G (Lahore
    general), V-TEST-01G (general for P-TEST-01). Vendor WhatsApp numbers are the
    two allowed test numbers.
 6. Rent charges for the test leases (rent ledger).
 7. Listings: C-DEFAULT (PKR, from database/seed.sql) and C-DEMO-US SAMPLE (USD).
 8. SAMPLE policy documents for C-DEMO-US (database/samples/knowledge/c-demo-us),
    ingested into the -dev Pinecone namespace (the old -dev vectors are cleared first).
 9. Dashboard admin admin@elarion.local: created when missing (or with --reset-admin),
    login written only to --admin-out, outside the repo.
"""
import argparse
import asyncio
import glob
import json
import os
import subprocess
import sys
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = os.path.dirname(HERE)
ROOT = os.path.dirname(AGENT)
sys.path[:0] = [os.path.join(AGENT, "tests"), AGENT, ROOT]

MIGRATIONS = ["017_knowledge_and_listings.sql", "018_dashboard_roles.sql", "019_assistant_persona.sql"]
DEFAULT_ADMIN_OUT = os.path.join(os.path.expanduser("~"), "Documents", "elarion_dev_admin_login.txt")
ALLOWED = ("+923710151072", "+923245096264")

PROPERTIES = [
    # id, title, address, city, country, company, currency
    ("P-TEST-01", "Test Property One", "1 Test Street, Lahore", "Lahore", "PK", "C-DEFAULT", "PKR"),
    ("P-TEST-02", "Test Property Two", "2 Test Street, Lahore", "Lahore", "PK", "C-DEFAULT", "PKR"),
]
UNITS = [("U-TEST-01", "P-TEST-01", "T1-101"), ("U-TEST-02", "P-TEST-02", "T2-202"),
         ("U-TEST-US1", "P-100", "Apt 7C (test)"), ("U-TEST-ID1", "P-100", "Apt 12B")]
TENANTS = [
    # id, phone, name, unit, address, rent, property, joined
    ("T-TEST-01", "+923710151072", "Test Tenant One", "U-TEST-01", "1 Test Street, Lahore", 55000, "P-TEST-01", "2026-02-01"),
    ("T-TEST-02", "+923245096264", "Test Tenant Two", "U-TEST-02", "2 Test Street, Lahore", 75000, "P-TEST-02", "2026-01-15"),
    ("T-TEST-US1", "+15125550101", "Test Tenant US", "U-TEST-US1", "Demo Property (US), Austin", 1950, "P-100", "2026-06-12"),
    ("T-TEST-ID1", "+15125550111", "Sarah Mitchell", "U-TEST-ID1", "Demo Property (US), Austin", 1950, "P-100", "2026-03-01"),
]
LEASES = [
    ("L-TEST-01", "T-TEST-01", "P-TEST-01", "U-TEST-01", "2026-02-01", "2027-01-31", 55000),
    ("L-TEST-02", "T-TEST-02", "P-TEST-02", "U-TEST-02", "2026-01-15", "2027-06-30", 75000),
    ("L-TEST-US1", "T-TEST-US1", "P-100", "U-TEST-US1", "2026-06-12", "2027-06-11", 1950),
    ("L-TEST-ID1", "T-TEST-ID1", "P-100", "U-TEST-ID1", "2026-03-01", "2027-02-28", 1950),
]
VENDORS = [
    # id, name, phone, category, service_area, contracted, contracted property, emergencies
    ("V-TEST-01P", "Test Plumbing One", ALLOWED[0], "plumbing", "P-TEST-01", True, "P-TEST-01", True),
    ("V-TEST-02P", "Test Plumbing Lahore", ALLOWED[1], "plumbing", "Lahore", False, None, True),
    ("V-TEST-02G", "Test General Lahore", ALLOWED[1], "general", "Lahore", False, None, False),
    ("V-TEST-01G", "Test Handyman One", ALLOWED[0], "general", "P-TEST-01", False, None, False),
]
DEMO_US = {"company_id": "C-DEMO-US", "name": "Demo company (US)", "currency": "USD", "timezone": "America/Chicago",
           "payment_methods": [{"method": "Online portal (sample)", "details": "Sample only, not a real portal"},
                               {"method": "Bank transfer (sample)", "details": "Sample only, not a real account"}]}


def _host(url):
    return (urlparse(url or "").hostname or "").lower()


def guard() -> str:
    """The dev database URL, or exit. Never main."""
    from dotenv import dotenv_values
    main_url = dotenv_values(os.path.join(AGENT, ".env")).get("DATABASE_URL")
    test_url = dotenv_values(os.path.join(AGENT, ".env.test")).get("DATABASE_URL")
    if not test_url:
        sys.exit("Refusing: no DATABASE_URL in .env.test.")
    if main_url and _host(main_url) == _host(test_url):
        sys.exit("Refusing: .env.test points at the main database host.")
    import safety_guard
    safety_guard.install()                       # loads .env.test and refuses main
    if os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1" or _host(os.environ["DATABASE_URL"]) != _host(test_url):
        sys.exit("Refusing: the safety guard did not confirm the dev branch.")
    if main_url and _host(os.environ["DATABASE_URL"]) == _host(main_url):
        sys.exit("Refusing: that is the main database.")
    return os.environ["DATABASE_URL"]


def migrate(c) -> None:
    for name in MIGRATIONS:
        with open(os.path.join(ROOT, "database", "migrations", name), encoding="utf-8") as f:
            c.execute(f.read())
        c.commit()
        print(f"  migration {name}: applied")


def seed_rows(c) -> None:
    c.execute("""INSERT INTO companies (company_id, name, currency, timezone, payment_methods)
                 VALUES ('C-DEFAULT', 'Default company', 'PKR', 'Asia/Karachi', '[]'::jsonb)
                 ON CONFLICT (company_id) DO NOTHING""")
    c.execute("""INSERT INTO companies (company_id, name, currency, timezone, payment_methods)
                 VALUES (%(company_id)s, %(name)s, %(currency)s, %(timezone)s, %(pm)s::jsonb)
                 ON CONFLICT (company_id) DO UPDATE SET currency = EXCLUDED.currency, timezone = EXCLUDED.timezone,
                     payment_methods = EXCLUDED.payment_methods, updated_at = now()""",
              {**DEMO_US, "pm": json.dumps(DEMO_US["payment_methods"])})
    c.execute("UPDATE properties SET company_id = 'C-DEMO-US', currency = 'USD' WHERE property_id = 'P-100'")
    for pid, title, addr, city, country, company, cur in PROPERTIES:
        c.execute("""INSERT INTO properties (property_id, title, address, city, property_type, status, units_count,
                     country, company_id, currency)
                     VALUES (%s, %s, %s, %s, 'apartment', 'Active', 1, %s, %s, %s)
                     ON CONFLICT (property_id) DO UPDATE SET title = EXCLUDED.title, address = EXCLUDED.address,
                         city = EXCLUDED.city, country = EXCLUDED.country, company_id = EXCLUDED.company_id,
                         currency = EXCLUDED.currency, status = 'Active'""",
                  (pid, title, addr, city, country, company, cur))
    for uid, pid, number in UNITS:
        c.execute("""INSERT INTO units (unit_id, property_id, unit_number) VALUES (%s, %s, %s)
                     ON CONFLICT (unit_id) DO UPDATE SET property_id = EXCLUDED.property_id,
                         unit_number = EXCLUDED.unit_number""", (uid, pid, number))
    for tid, phone, name, uid, addr, rent, pid, joined in TENANTS:
        c.execute("""INSERT INTO tenants (tenant_id, phone_or_email, name, unit_id, property_address, rent_amount,
                     property_id, tenant_name, tenant_phone, joining_date, manual_hold)
                     VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, false)
                     ON CONFLICT (tenant_id) DO UPDATE SET phone_or_email = EXCLUDED.phone_or_email,
                         name = EXCLUDED.name, unit_id = EXCLUDED.unit_id, property_address = EXCLUDED.property_address,
                         rent_amount = EXCLUDED.rent_amount, property_id = EXCLUDED.property_id,
                         tenant_name = EXCLUDED.tenant_name, tenant_phone = EXCLUDED.tenant_phone,
                         joining_date = EXCLUDED.joining_date, manual_hold = false""",
                  (tid, phone, name, uid, addr, rent, pid, name, phone, joined))
    for lid, tid, pid, uid, start, end, rent in LEASES:
        c.execute("""INSERT INTO leases (lease_id, tenant_id, property_id, unit_id, lease_start_date, lease_end_date,
                     monthly_rent, status)
                     VALUES (%s, %s, %s, %s, %s, %s, %s, 'active')
                     ON CONFLICT (lease_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id,
                         property_id = EXCLUDED.property_id, unit_id = EXCLUDED.unit_id,
                         lease_start_date = EXCLUDED.lease_start_date, lease_end_date = EXCLUDED.lease_end_date,
                         monthly_rent = EXCLUDED.monthly_rent, status = 'active'""",
                  (lid, tid, pid, uid, start, end, rent))
    for vid, name, phone, cat, area, contracted, cprop, emerg in VENDORS:
        assert phone in ALLOWED
        c.execute("""INSERT INTO vendors (vendor_id, name, phone, category, service_area, is_contracted,
                     contracted_property_id, accepts_emergency, capacity, active_jobs, active)
                     VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 5, 0, true)
                     ON CONFLICT (vendor_id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone,
                         category = EXCLUDED.category, service_area = EXCLUDED.service_area,
                         is_contracted = EXCLUDED.is_contracted, contracted_property_id = EXCLUDED.contracted_property_id,
                         accepts_emergency = EXCLUDED.accepts_emergency, capacity = 5, active_jobs = 0, active = true""",
                  (vid, name, phone, cat, area, contracted, cprop, emerg))
    c.commit()
    print(f"  {len(PROPERTIES)} test properties, {len(UNITS)} units, {len(TENANTS)} tenants, {len(LEASES)} leases, "
          f"{len(VENDORS)} vendors, companies C-DEFAULT + C-DEMO-US")


def seed_listings(c) -> None:
    sys.path.insert(0, os.path.join(ROOT, "database", "scripts"))
    import seed_listings
    rows = seed_listings.pk_rows() + seed_listings.us_rows()
    for r in rows:
        c.execute(seed_listings.UPSERT, r)
    c.commit()
    print(f"  {len(rows)} listings")


async def seed_charges() -> None:
    from app.core_workflows.rent_reminder import ledger
    out = await ledger.ensure_charges(lease_ids=[lid for lid, *_ in LEASES])
    print(f"  rent charges: {out}")


async def seed_documents() -> None:
    from app.knowledge import store
    ns = store.namespace_for("C-DEMO-US")
    assert ns.endswith("-dev"), ns
    try:
        store._index().delete(delete_all=True, namespace=ns)
        print(f"  cleared Pinecone namespace {ns}")
    except Exception as e:   # an empty / missing namespace is fine
        print(f"  namespace {ns} not cleared ({type(e).__name__}); continuing")
    for path in sorted(glob.glob(os.path.join(ROOT, "database", "samples", "knowledge", "c-demo-us", "*.txt"))):
        with open(path, "rb") as f:
            data = f.read()
        out = await store.ingest_document("C-DEMO-US", os.path.basename(path), data, uploaded_by="admin:seed_dev",
                                          content_type="text/plain")
        doc = out["document"]
        print(f"  ingested {doc.get('title')!r} ({doc.get('chunk_count', '?')} chunks)")


def seed_admin(c, out: str, reset: bool) -> None:
    exists = c.execute("SELECT active FROM users WHERE lower(email) = 'admin@elarion.local'").fetchone()
    if exists and not reset:
        print("  dev admin admin@elarion.local already exists (use --reset-admin for a new password)")
        return
    r = subprocess.run([sys.executable, os.path.join(HERE, "create_dashboard_user.py"), "--email", "admin@elarion.local",
                        "--name", "Dev Admin", "--role", "admin", "--out", out], cwd=AGENT, capture_output=True, text=True)
    print("  " + (r.stdout.strip() or r.stderr.strip()).replace("\n", "\n  "))
    if r.returncode != 0:
        sys.exit("Creating the dev admin failed.")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--no-migrate", action="store_true")
    ap.add_argument("--no-docs", action="store_true", help="skip the SAMPLE documents (Gemini + Pinecone)")
    ap.add_argument("--admin-out", default=DEFAULT_ADMIN_OUT)
    ap.add_argument("--reset-admin", action="store_true")
    args = ap.parse_args()

    url = guard()
    print(f"Dev branch: {_host(url)}")
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    import psycopg
    with psycopg.connect(url) as c:
        if not args.no_migrate:
            migrate(c)
        seed_rows(c)
        seed_listings(c)
    asyncio.run(seed_charges())
    if not args.no_docs:
        asyncio.run(seed_documents())
    with psycopg.connect(url) as c:
        seed_admin(c, args.admin_out, args.reset_admin)
        print("Done. Counts:")
        for label, sql in [("test tenants", "SELECT count(*) FROM tenants WHERE tenant_id LIKE 'T-TEST-%%'"),
                           ("test leases", "SELECT count(*) FROM leases WHERE lease_id LIKE 'L-TEST-%%'"),
                           ("test vendors", "SELECT count(*) FROM vendors WHERE vendor_id LIKE 'V-TEST-%%'"),
                           ("listings", "SELECT count(*) FROM listings"),
                           ("C-DEMO-US documents", "SELECT count(*) FROM knowledge_documents WHERE company_id = 'C-DEMO-US'"),
                           ("rent charges (test leases)", "SELECT count(*) FROM rent_charges WHERE lease_id LIKE 'L-TEST-%%'"),
                           ("active admins", "SELECT count(*) FROM users WHERE role = 'admin' AND active")]:
            print(f"  {label}: {c.execute(sql).fetchone()[0]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
