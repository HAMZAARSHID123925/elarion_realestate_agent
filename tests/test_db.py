"""
Property listings SQLite helper (mcp_servers/property_search/database.py).

Was a module-level script that crashed at import ("no such table: properties").
Now real tests against a temporary database file, which also checks that an
empty database is created and seeded automatically.
"""
import os
import sqlite3
import sys

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from mcp_servers.property_search import database as db  # noqa: E402


@pytest.fixture(autouse=True)
def temp_db(tmp_path, monkeypatch):
    path = tmp_path / "listings.db"
    monkeypatch.setenv("PROPERTY_DB_PATH", str(path))
    return path


def test_empty_db_is_created_and_seeded(temp_db):
    conn = db.get_connection()
    try:
        count = conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0]
    finally:
        conn.close()
    assert count == 28
    # second connection must not re-seed
    conn = db.get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0] == 28
    finally:
        conn.close()


def test_existing_tenants_table_is_untouched(temp_db):
    conn = sqlite3.connect(temp_db)
    conn.execute("CREATE TABLE tenants (tenant_id TEXT PRIMARY KEY)")
    conn.execute("INSERT INTO tenants VALUES ('T-1')")
    conn.commit()
    conn.close()
    db.get_connection().close()
    conn = sqlite3.connect(temp_db)
    assert conn.execute("SELECT tenant_id FROM tenants").fetchall() == [("T-1",)]
    conn.close()


def test_search_lahore_house_within_budget():
    results = db.search_properties_db("Lahore", "house", "300 lakhs")
    assert results
    assert all(r["city"] == "Lahore" and r["price_lakhs"] <= 300 for r in results)
    assert [r["price_lakhs"] for r in results] == sorted(r["price_lakhs"] for r in results)


def test_bedrooms_filter():
    results = db.search_properties_db("Lahore", "house", "500 lakhs", bedrooms=5)
    assert results and all(r["bedrooms"] >= 5 for r in results)


@pytest.mark.parametrize("budget,expected", [
    ("200 lakhs", 200.0), ("1.5 crore", 150.0), ("300", 300.0), ("abc", None), ("", None),
])
def test_parse_budget(budget, expected):
    assert db.parse_budget(budget) == expected


def test_get_property_by_id():
    assert db.get_property_by_id_db(1)["title"]
    assert db.get_property_by_id_db(99999) is None
