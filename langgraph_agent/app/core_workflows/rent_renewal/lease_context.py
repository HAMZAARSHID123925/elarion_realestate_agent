"""
The tenant's current lease, read from Neon before the renewal subgraph runs (P4-1 / H4).

Without it the subgraph had no lease_id, so renewal_intents and
manager_notifications were never written while the tenant was told the
manager had been notified.

"Current lease" = the tenant's active lease that ends soonest from today on;
if every active lease has already ended (a holdover), the one that ended last.
"""
from __future__ import annotations

import logging
import os
from datetime import date
from typing import Any, Dict, Optional

import psycopg

from app.money import CURRENCY_SQL
from psycopg.rows import dict_row

logger = logging.getLogger(__name__)

# Renewal conversations open this many days before the lease ends (matches the
# first lease_expiry window, 90 days).
RENEWAL_WINDOW_DAYS = 90


async def load_active_lease(tenant_id: str) -> Optional[Dict[str, Any]]:
    """The tenant's current lease with its property, or None if they have none.
    Raises if the database can't be read (the caller escalates)."""
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    async with await psycopg.AsyncConnection.connect(url) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute(
                """
                SELECT l.lease_id, l.tenant_id, l.property_id, l.unit_id,
                       l.lease_start_date, l.lease_end_date, l.monthly_rent,
                       p.address AS property_address, p.title AS property_title, p.city AS property_city, p.country AS property_country,
                       t.phone_or_email AS tenant_contact, {currency} AS currency
                FROM   leases l
                LEFT JOIN properties p ON p.property_id = l.property_id
                LEFT JOIN tenants    t ON t.tenant_id   = l.tenant_id
                WHERE  l.tenant_id = %s AND lower(l.status) = 'active'
                ORDER BY (l.lease_end_date >= CURRENT_DATE) DESC,
                         CASE WHEN l.lease_end_date >= CURRENT_DATE THEN l.lease_end_date END ASC,
                         l.lease_end_date DESC
                LIMIT 1
                """.replace("{currency}", CURRENCY_SQL),
                (tenant_id,),
            )
            row = await cur.fetchone()
    return lease_state(row) if row else None


def lease_state(row: Dict[str, Any]) -> Dict[str, Any]:
    """Renewal-subgraph keys from a lease row."""
    end = row.get("lease_end_date")
    start = row.get("lease_start_date")
    address = row.get("property_address") or row.get("property_title") or row.get("property_id")
    rent = row.get("monthly_rent")
    return {
        "lease_id": row["lease_id"],
        "tenant_id": row.get("tenant_id"),
        "property_id": row.get("property_id"),
        "unit_id": row.get("unit_id"),
        "lease_start_date": start.isoformat() if isinstance(start, date) else start,
        "lease_end_date": end.isoformat() if isinstance(end, date) else end,
        "monthly_rent": float(rent) if rent is not None else None,
        "property_address": address,
        "property_country": row.get("property_country"),
        "tenant_contact": row.get("tenant_contact"),
        "currency": row.get("currency"),
    }


def days_until(end_date: Optional[str], today: Optional[date] = None) -> Optional[int]:
    if not end_date:
        return None
    return (date.fromisoformat(str(end_date)[:10]) - (today or date.today())).days


def nice_date(value: Optional[str]) -> str:
    """'2027-01-31' -> '31 January 2027'."""
    if not value:
        return "the end of your lease"
    try:
        d = date.fromisoformat(str(value)[:10])
    except ValueError:
        return str(value)
    return f"{d.day} {d.strftime('%B %Y')}"
