"""Property listings on Neon (migration 017), searched per company, priced in
each listing's own currency (N1, P6-6).

Replaces the SQLite listings in the gitignored elarion.db, whose prices were
rupee lakhs only. Replies are built here from the rows, not by the LLM, so a
price is never re-typed or converted by a model.
"""
from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

from app.money import format_money

logger = logging.getLogger(__name__)

MAX_SHOWN = 4

TYPE_SYNONYMS = {
    "apartment": "apartment", "apartments": "apartment", "flat": "apartment", "flats": "apartment", "apt": "apartment",
    "house": "house", "houses": "house", "home": "house", "single family": "house", "single-family": "house",
    "townhouse": "townhouse", "townhome": "townhouse", "town house": "townhouse", "townhouses": "townhouse",
    "condo": "condo", "condos": "condo", "condominium": "condo",
    "studio": "studio", "studios": "studio",
    "plot": "plot", "plots": "plot", "land": "plot",
    "commercial": "commercial", "shop": "commercial", "office": "commercial",
}
TYPES = sorted(set(TYPE_SYNONYMS.values()))


def normalize_type(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    v = value.strip().lower()
    if v in TYPE_SYNONYMS:
        return TYPE_SYNONYMS[v]
    for word, t in sorted(TYPE_SYNONYMS.items(), key=lambda kv: -len(kv[0])):
        if re.search(rf"\b{re.escape(word)}\b", v):
            return t
    return None


_NUM = r"(\d+(?:[.,]\d+)*)"


def parse_budget(text: Optional[str]) -> Optional[float]:
    """'$2,000' 2000 | '2k' 2000 | '2.5 k' 2500 | '1.2m' / '1.2 million' 1200000 | '80 lakh(s)' / '80 lac'
    8000000 | '1.5 crore' 15000000 | 'Rs 50,000' 50000 | '50 thousand' 50000. None if no amount."""
    if text is None:
        return None
    if isinstance(text, (int, float)):
        return float(text)
    t = str(text).lower().replace(" ", " ")
    m = re.search(_NUM + r"\s*(k|thousand|m|mn|million|lakhs?|lacs?|lakh|crores?|cr)?\b", t)
    if not m:
        return None
    num = m.group(1)
    if num.count(",") and not num.count("."):
        num = num.replace(",", "")
    elif num.count(".") > 1 or (num.count(",") and num.count(".")):
        num = num.replace(",", "")
    try:
        value = float(num.replace(",", "."))
    except ValueError:
        return None
    unit = (m.group(2) or "").lower()
    if unit in ("k", "thousand"):
        value *= 1_000
    elif unit in ("m", "mn", "million"):
        value *= 1_000_000
    elif unit.startswith(("lakh", "lac")):
        value *= 100_000
    elif unit.startswith(("crore", "cr")):
        value *= 10_000_000
    return value if value > 0 else None


def _url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


def describe(listing: Dict[str, Any]) -> str:
    cur = listing.get("currency")
    price = format_money(listing.get("price"), cur)
    if listing.get("listing_type") == "rent":
        price += "/month"
    else:
        price += " (for sale)"
    bits = []
    beds = listing.get("bedrooms") or 0
    if listing.get("property_type") == "studio" or (beds == 0 and listing.get("property_type") in ("apartment", "condo")):
        bits.append("studio")
    elif beds:
        bits.append(f"{beds} bed")
    if listing.get("bathrooms"):
        bits.append(f"{listing['bathrooms']} bath")
    if listing.get("area_sqft"):
        bits.append(f"{int(listing['area_sqft']):,} sq ft")
    if listing.get("pets_allowed") is True:
        bits.append("pets OK")
    where = listing.get("area") or ""
    where = f"{where}, {listing['city']}" if where and where.lower() != str(listing.get("city", "")).lower() else listing.get("city")
    return f"{listing['title']} ({where}): {price}" + (f", {', '.join(bits)}" if bits else "")


async def cities(company_id: str) -> List[str]:
    async with await psycopg.AsyncConnection.connect(_url(), row_factory=dict_row) as conn:
        rows = await (await conn.execute(
            "SELECT city, count(*) AS n FROM listings WHERE company_id = %s AND is_available "
            "GROUP BY city ORDER BY n DESC, city", (company_id,))).fetchall()
    return [r["city"] for r in rows]


async def search(company_id: str, location: Optional[str], property_type: Optional[str], budget: Optional[float],
                 bedrooms: Optional[int] = None, listing_type: Optional[str] = None) -> Dict[str, Any]:
    """Available listings of this company matching the filters, cheapest first,
    plus how many there are without the budget limit (for a helpful no-match reply)."""
    ptype = normalize_type(property_type)
    where = ["l.company_id = %s", "l.is_available"]
    params: List[Any] = [company_id]
    if location:
        where.append("(lower(l.city) LIKE %s OR lower(coalesce(l.area, '')) LIKE %s)")
        loc = f"%{location.strip().lower()}%"
        params += [loc, loc]
    if ptype:
        where.append("l.property_type = %s")
        params.append(ptype)
    if bedrooms:
        where.append("l.bedrooms >= %s")
        params.append(int(bedrooms))
    if listing_type in ("rent", "sale"):
        where.append("l.listing_type = %s")
        params.append(listing_type)
    base = " AND ".join(where)
    sql = ("SELECT l.*, COALESCE(NULLIF(l.currency, ''), c.currency) AS currency FROM listings l "
           "JOIN companies c ON c.company_id = l.company_id WHERE " + base)
    async with await psycopg.AsyncConnection.connect(_url(), row_factory=dict_row) as conn:
        without_budget = await (await conn.execute(sql + " ORDER BY l.price", params)).fetchall()
    rows = [dict(r) for r in without_budget]
    for r in rows:
        r["price"] = float(r["price"])
    within = [r for r in rows if budget is None or r["price"] <= budget]
    cheapest = rows[0] if rows else None
    return {"listings": within, "count": len(within), "count_any_budget": len(rows), "cheapest": cheapest,
            "type": ptype}


def reply_for(results: Dict[str, Any], filters: Dict[str, Any], company_currency: Optional[str]) -> str:
    """The tenant-facing text, built from the rows."""
    found = results.get("listings") or []
    what = results.get("type") or "properties"
    plural = what if what.endswith("s") or what == "properties" else what + "s"
    where = filters.get("location") or "that area"
    budget = filters.get("budget_value")
    budget_text = format_money(budget, company_currency) if budget else None
    if not found:
        if results.get("cheapest"):
            c = results["cheapest"]
            return (f"I couldn't find any {plural} in {where}" + (f" within {budget_text}" if budget_text else "") +
                    f". The closest match is {describe(c)}. Would you like to raise your budget, "
                    f"or look at another area or property type?")
        return (f"I couldn't find any available {plural} in {where} right now. "
                f"Would you like to try another area or property type?")
    shown = found[:MAX_SHOWN]
    head = (f"I found {len(found)} {plural if len(found) != 1 else what} in {where}" +
            (f" within {budget_text}" if budget_text else "") + ":")
    lines = [head] + [f"- {describe(r)}" for r in shown]
    if len(found) > len(shown):
        lines.append(f"There are {len(found) - len(shown)} more. Tell me the number of bedrooms or a lower budget "
                     f"and I'll narrow it down.")
    else:
        lines.append("Would you like to arrange a viewing for any of these? Our leasing team will contact you.")
    return "\n".join(lines)
