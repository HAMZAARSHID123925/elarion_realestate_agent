"""P4-3: "I want to renew" while the lease is more than 90 days from its end is
recorded as EARLY_INTEREST, no manager task is created, and the tenant is told
when renewals open. Inside the window the normal YES path still notifies."""
from datetime import date, timedelta

import pytest

from test_renewal_honest_replies import NOTIFIED, World


@pytest.fixture
def world(monkeypatch):
    return World(monkeypatch)


def _ends_in(days):
    return (date.today() + timedelta(days=days)).isoformat()


@pytest.mark.asyncio
async def test_yes_far_from_the_end_is_early_interest(world):
    world.lease = {**world.lease, "lease_end_date": _ends_in(201)}
    out = await world.turn("I want to renew my lease", "YES")
    assert world.notifications == []
    assert world.intents[0]["renewal_status"] == "EARLY_INTEREST"
    reply = out["final_response"]
    assert "isn't due for renewal yet" in reply and "noted that you'd like to renew" in reply
    opens = date.today() + timedelta(days=201 - 90)
    assert f"{opens.day} {opens.strftime('%B %Y')}" in reply
    assert NOTIFIED not in reply
    assert out.get("escalation") is None


@pytest.mark.asyncio
async def test_negotiation_far_from_the_end_is_early_interest(world):
    world.lease = {**world.lease, "lease_end_date": _ends_in(150)}
    out = await world.turn("can the rent be lower next year?", "NEGOTIATION")
    assert world.notifications == []
    assert "discuss the renewal terms" in out["final_response"]


@pytest.mark.asyncio
async def test_yes_inside_the_window_notifies(world):
    world.lease = {**world.lease, "lease_end_date": _ends_in(90)}
    out = await world.turn("yes renew", "YES")
    assert len(world.notifications) == 1
    assert NOTIFIED in out["final_response"]


@pytest.mark.asyncio
async def test_early_interest_not_recorded_escalates(world):
    world.lease = {**world.lease, "lease_end_date": _ends_in(201)}
    world.intent_fails = True
    out = await world.turn("I want to renew", "YES")
    assert out["escalation"]["details"]["handoff"] == "not_recorded"
