"""Phase 6 (N1): demo property listings on Neon (migration 017).

- C-DEFAULT: the 28 listings from database/seed.sql (the old SQLite seed),
  price converted from PKR lakhs to PKR (x 100,000); currency left NULL so the
  company's PKR applies. All are listed as sales: the two seed rows marked
  "rent" carried sale-sized prices in lakhs (PKR 3,800,000 "a month").
- C-DEMO-US: 10 clearly marked SAMPLE rentals around Austin, TX, in USD per month.

Idempotent (upsert by listing_id). Dry run unless --apply.

    python database/scripts/seed_listings.py <env file> [--apply]
"""
import os
import sqlite3
import sys

import psycopg
from dotenv import dotenv_values

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

US = [  # id, title, city, area, type, price, beds, baths, sqft, furnished, parking, pets
    ("LST-US-01", "SAMPLE 1-Bed Apartment, Riverside", "Austin", "Riverside", "apartment", 1450, 1, 1, 690, False, True, True),
    ("LST-US-02", "SAMPLE Studio, Downtown", "Austin", "Downtown", "studio", 1295, 0, 1, 480, True, False, False),
    ("LST-US-03", "SAMPLE 2-Bed Apartment, Mueller", "Austin", "Mueller", "apartment", 1950, 2, 2, 1050, False, True, True),
    ("LST-US-04", "SAMPLE 2-Bed Apartment, East Austin", "Austin", "East Austin", "apartment", 2250, 2, 2, 1120, False, True, False),
    ("LST-US-05", "SAMPLE 3-Bed House, Crestview", "Austin", "Crestview", "house", 2895, 3, 2, 1600, False, True, True),
    ("LST-US-06", "SAMPLE 3-Bed Townhouse, South Lamar", "Austin", "South Lamar", "townhouse", 3150, 3, 3, 1750, False, True, True),
    ("LST-US-07", "SAMPLE 4-Bed House, Circle C", "Austin", "Circle C", "house", 3600, 4, 3, 2400, False, True, True),
    ("LST-US-08", "SAMPLE 1-Bed Condo, Zilker", "Austin", "Zilker", "condo", 1750, 1, 1, 760, False, True, False),
    ("LST-US-09", "SAMPLE 2-Bed Apartment, Round Rock", "Round Rock", "Old Town", "apartment", 1680, 2, 2, 980, False, True, True),
    ("LST-US-10", "SAMPLE 3-Bed House, Pflugerville", "Pflugerville", "Falcon Pointe", "house", 2350, 3, 2, 1500, False, True, True),
]

UPSERT = """
INSERT INTO listings (listing_id, company_id, title, city, area, property_type, listing_type, price, currency,
                      bedrooms, bathrooms, area_sqft, is_furnished, has_parking, pets_allowed, description,
                      contact_name, contact_phone, is_available)
VALUES (%(listing_id)s, %(company_id)s, %(title)s, %(city)s, %(area)s, %(property_type)s, %(listing_type)s, %(price)s,
        %(currency)s, %(bedrooms)s, %(bathrooms)s, %(area_sqft)s, %(is_furnished)s, %(has_parking)s, %(pets_allowed)s,
        %(description)s, %(contact_name)s, %(contact_phone)s, TRUE)
ON CONFLICT (listing_id) DO UPDATE SET company_id = EXCLUDED.company_id, title = EXCLUDED.title, city = EXCLUDED.city,
    area = EXCLUDED.area, property_type = EXCLUDED.property_type, listing_type = EXCLUDED.listing_type,
    price = EXCLUDED.price, currency = EXCLUDED.currency, bedrooms = EXCLUDED.bedrooms, bathrooms = EXCLUDED.bathrooms,
    area_sqft = EXCLUDED.area_sqft, is_furnished = EXCLUDED.is_furnished, has_parking = EXCLUDED.has_parking,
    pets_allowed = EXCLUDED.pets_allowed, description = EXCLUDED.description, contact_name = EXCLUDED.contact_name,
    contact_phone = EXCLUDED.contact_phone, updated_at = now()
"""


def pk_rows():
    mem = sqlite3.connect(":memory:")
    mem.row_factory = sqlite3.Row
    with open(os.path.join(ROOT, "database", "schema.sql"), encoding="utf-8") as f:
        mem.executescript(f.read())
    with open(os.path.join(ROOT, "database", "seed.sql"), encoding="utf-8") as f:
        mem.executescript(f.read())
    out = []
    for r in mem.execute("SELECT * FROM properties ORDER BY id"):
        out.append({"listing_id": f"LST-PK-{r['id']:02d}", "company_id": "C-DEFAULT", "title": r["title"],
                    "city": r["city"], "area": r["area"], "property_type": r["property_type"],
                    "listing_type": "sale", "price": round(r["price_lakhs"] * 100000),
                    "currency": None, "bedrooms": r["bedrooms"] or 0, "bathrooms": r["bathrooms"] or 0,
                    "area_sqft": r["area_sqft"], "is_furnished": bool(r["is_furnished"]),
                    "has_parking": bool(r["has_parking"]), "pets_allowed": None, "description": r["description"],
                    "contact_name": r["contact_name"], "contact_phone": r["contact_phone"]})
    return out


def us_rows():
    return [{"listing_id": i, "company_id": "C-DEMO-US", "title": t, "city": c, "area": a, "property_type": ty,
             "listing_type": "rent", "price": p, "currency": "USD", "bedrooms": b, "bathrooms": ba, "area_sqft": s,
             "is_furnished": fu, "has_parking": pa, "pets_allowed": pe,
             "description": "SAMPLE listing for the demo company (US), for demonstration only.",
             "contact_name": "Demo leasing office (sample)", "contact_phone": "(512) 555-0100 (sample)"}
            for i, t, c, a, ty, p, b, ba, s, fu, pa, pe in US]


def main(env_file: str, apply: bool) -> None:
    url = dotenv_values(env_file).get("DATABASE_URL")
    if not url:
        sys.exit(f"No DATABASE_URL in {env_file}")
    rows = pk_rows() + us_rows()
    print(f"{len(rows)} listings: {sum(r['company_id'] == 'C-DEFAULT' for r in rows)} C-DEFAULT (PKR), "
          f"{sum(r['company_id'] == 'C-DEMO-US' for r in rows)} C-DEMO-US (USD)")
    if not apply:
        print("dry run; add --apply to write")
        return
    with psycopg.connect(url) as c:
        for r in rows:
            c.execute(UPSERT, r)
        c.commit()
        for row in c.execute("SELECT company_id, count(*), min(price), max(price) FROM listings GROUP BY 1 ORDER BY 1"):
            print(" ", row)


if __name__ == "__main__":
    main(sys.argv[1], "--apply" in sys.argv[2:])
