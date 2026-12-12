"""P6-6 (N1): listings on Neon, priced in each listing's own currency; budget
parsing for $, k, million, lakh and crore; replies built from rows."""
import asyncio
import os

import pytest

from app import listings


@pytest.mark.parametrize("text,value", [
    ("$2,000", 2000), ("2000", 2000), ("under 2k", 2000), ("2.5 k a month", 2500), ("1.2m", 1_200_000),
    ("1.2 million", 1_200_000), ("80 lakhs", 8_000_000), ("80 lac", 8_000_000), ("1.5 crore", 15_000_000),
    ("Rs 50,000", 50_000), ("50 thousand", 50_000), ("$1,950.50", 1950.5), ("no idea", None), ("", None),
])
def test_parse_budget(text, value):
    assert listings.parse_budget(text) == value


def test_normalize_type():
    assert listings.normalize_type("a 2 bed flat") == "apartment"
    assert listings.normalize_type("Townhome") == "townhouse"
    assert listings.normalize_type("town house please") == "townhouse"
    assert listings.normalize_type("house") == "house"
    assert listings.normalize_type("castle") is None


def test_describe_uses_the_listing_currency():
    us = {"title": "SAMPLE 2-Bed Apartment, Mueller", "city": "Austin", "area": "Mueller", "property_type": "apartment",
          "listing_type": "rent", "price": 1950.0, "currency": "USD", "bedrooms": 2, "bathrooms": 2, "area_sqft": 1050,
          "pets_allowed": True}
    assert listings.describe(us) == ("SAMPLE 2-Bed Apartment, Mueller (Mueller, Austin): $1,950/month, 2 bed, 2 bath, "
                                     "1,050 sq ft, pets OK")
    pk = {"title": "2-Bed Apartment in Johar Town", "city": "Lahore", "area": "Johar Town", "property_type": "apartment",
          "listing_type": "sale", "price": 7500000.0, "currency": "PKR", "bedrooms": 2, "bathrooms": 2, "area_sqft": 1100}
    text = listings.describe(pk)
    assert "PKR 7,500,000 (for sale)" in text and "lakh" not in text.lower()


def test_reply_for_matches_and_no_match():
    rows = [{"title": f"L{i}", "city": "Austin", "area": "", "property_type": "house", "listing_type": "rent",
             "price": 2000.0 + i, "currency": "USD", "bedrooms": 3} for i in range(6)]
    text = listings.reply_for({"listings": rows, "type": "house"}, {"location": "Austin", "budget_value": 3000}, "USD")
    assert text.startswith("I found 6 houses in Austin within $3,000:")
    assert text.count("\n- ") == listings.MAX_SHOWN and "There are 2 more." in text
    none = listings.reply_for({"listings": [], "type": "house", "cheapest": rows[0]},
                              {"location": "Austin", "budget_value": 1000}, "USD")
    assert none.startswith("I couldn't find any houses in Austin within $1,000. The closest match is L0")


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
def test_search_is_per_company_and_in_its_currency():
    async def go():
        us = await listings.search("C-DEMO-US", "Austin", "apartment", 2000)
        assert us["count"] >= 2 and all(r["currency"] == "USD" and r["price"] <= 2000 for r in us["listings"])
        assert all(r["company_id"] == "C-DEMO-US" for r in us["listings"])
        pk = await listings.search("C-DEFAULT", "Lahore", "house", listings.parse_budget("3 crore"))
        assert pk["count"] >= 1 and all(r["currency"] == "PKR" for r in pk["listings"])
        # another company's city is not searched
        assert (await listings.search("C-DEFAULT", "Austin", "apartment", None))["count_any_budget"] == 0
        assert "Austin" in await listings.cities("C-DEMO-US")
        tight = await listings.search("C-DEMO-US", "Austin", "house", 1000)
        assert tight["count"] == 0 and tight["cheapest"]["price"] == 2895.0
    asyncio.run(go())
