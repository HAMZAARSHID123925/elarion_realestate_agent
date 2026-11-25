"""
Database helper — handles SQLite connection and queries.
Production-ready pattern: connection per request, proper error handling.
"""
import sqlite3
import os
from typing import Optional

# Path to SQLite file — goes up to repo root from here
DB_PATH = os.path.join(
    os.path.dirname(__file__), "..", "..", "elarion.db"
)

SCHEMA_SQL = os.path.join(os.path.dirname(__file__), "..", "..", "database", "schema.sql")
SEED_SQL = os.path.join(os.path.dirname(__file__), "..", "..", "database", "seed.sql")


def ensure_listings_table(conn: sqlite3.Connection) -> None:
    """Creates and seeds the `properties` listings table if it is missing.

    elarion.db is shared with the rent-reminder `tenants` table (and is
    gitignored), so a fresh checkout had no `properties` table and every
    property search failed with "no such table: properties". schema.sql /
    seed.sql only touch `properties`, so this is safe to run on the shared file.
    """
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='properties'"
    ).fetchone()
    if not exists:
        with open(SCHEMA_SQL, encoding="utf-8") as f:
            conn.executescript(f.read())
    if conn.execute("SELECT COUNT(*) FROM properties").fetchone()[0] == 0:
        with open(SEED_SQL, encoding="utf-8") as f:
            conn.executescript(f.read())
    conn.commit()


def get_connection() -> sqlite3.Connection:
    """Get a database connection with row factory (returns dicts not tuples)."""
    conn = sqlite3.connect(os.environ.get("PROPERTY_DB_PATH", DB_PATH))
    conn.row_factory = sqlite3.Row   # makes rows behave like dicts
    ensure_listings_table(conn)
    return conn

def parse_budget(budget_str: str) -> Optional[float]:
    """Convert '200 lakhs' or '1.5 crore' to float in lakhs."""
    if not budget_str:
        return None
    b = budget_str.lower().replace(",", "").strip()
    try:
        if "crore" in b:
            return float(b.replace("crore", "").strip()) * 100
        elif "lakh" in b or "lac" in b:
            return float(b.replace("lakhs", "").replace("lakh", "").replace("lac", "").strip())
        else:
            return float(b)
    except ValueError:
        return None

def search_properties_db(location: str, property_type: str, budget: str, bedrooms: Optional[int] = None) -> list:
    """
    Query SQLite for properties matching filters.
    Uses parameterized queries (prevents SQL injection — production best practice).

    bedrooms is optional and defaults to None (no filter applied), so every
    existing caller that doesn't pass it keeps working unchanged.
    """
    budget_value = parse_budget(budget)

    conn = get_connection()
    try:
        cursor = conn.cursor()

        query = """
            SELECT * FROM properties
            WHERE LOWER(city) LIKE LOWER(?)
            AND LOWER(property_type) LIKE LOWER(?)
            AND is_available = TRUE
        """
        params = [f"%{location}%", f"%{property_type}%"]

        if budget_value is not None:
            query += " AND price_lakhs <= ?"
            params.append(budget_value)

        if bedrooms is not None:
            query += " AND bedrooms >= ?"
            params.append(bedrooms)

        query += " ORDER BY price_lakhs ASC"

        cursor.execute(query, params)

        rows = cursor.fetchall()
        # Convert sqlite3.Row objects to plain dicts
        return [dict(row) for row in rows]
    finally:
        conn.close()   # always close — prevents connection leaks

def get_property_by_id_db(property_id: int) -> Optional[dict]:
    """Get a single property by ID."""
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM properties WHERE id = ?", (property_id,))
        row = cursor.fetchone()
        return dict(row) if row else None
    finally:
        conn.close()