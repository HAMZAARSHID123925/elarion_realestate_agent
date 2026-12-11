"""
Money in the tenant's own currency (P5-2).

Every amount is shown with the currency of its company or property
(companies.currency, properties.currency override; stored on each rent charge).
There is no default currency in code: an amount without one is shown as a plain
number rather than guessed.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Optional, Union

SYMBOLS = {"USD": "$", "GBP": "£", "EUR": "€", "AUD": "A$", "CAD": "C$", "NZD": "NZ$", "INR": "₹", "JPY": "¥"}
NO_DECIMALS = {"JPY", "KRW"}

Number = Union[int, float, Decimal, str, None]


def _num(amount: Number) -> Optional[float]:
    if amount is None or amount == "":
        return None
    try:
        return float(amount)
    except (TypeError, ValueError):
        return None


def format_money(amount: Number, currency: Optional[str]) -> str:
    """format_money(55000, 'PKR') -> 'PKR 55,000'; (1250.5, 'USD') -> '$1,250.50'; (900, 'GBP') -> '£900'."""
    value = _num(amount)
    if value is None:
        return "—"
    code = (currency or "").strip().upper()
    decimals = 0 if (code in NO_DECIMALS or value == int(value)) else 2
    number = f"{abs(value):,.{decimals}f}"
    sign = "-" if value < 0 else ""
    if code in SYMBOLS:
        return f"{sign}{SYMBOLS[code]}{number}"
    return f"{sign}{code} {number}" if code else f"{sign}{number}"


def resolve_currency(property_currency: Optional[str], company_currency: Optional[str]) -> Optional[str]:
    """The property's override, else its company's currency."""
    for c in (property_currency, company_currency):
        if c and str(c).strip():
            return str(c).strip().upper()
    return None


# SQL for "the currency of property p" (alias p = properties): its own, else its
# company's, else the default company's. Use as `{CURRENCY_SQL} AS currency`.
CURRENCY_SQL = ("COALESCE(p.currency, (SELECT co.currency FROM companies co "
                "WHERE co.company_id = COALESCE(p.company_id, 'C-DEFAULT')))")


async def currency_for_property(property_id: Optional[str]) -> Optional[str]:
    """The currency for a property (or the default company's). None if unreadable."""
    import os
    import psycopg
    url = os.getenv("DATABASE_URL")
    if not url:
        return None
    try:
        async with await psycopg.AsyncConnection.connect(url) as conn:
            cur = await conn.execute(
                f"SELECT {CURRENCY_SQL} FROM (SELECT 1) x LEFT JOIN properties p ON p.property_id = %s",
                (property_id,))
            row = await cur.fetchone()
        return row[0] if row else None
    except Exception:
        return None
