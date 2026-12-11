"""P5-5: a tenant asking about rent gets the real balance, due date and payment
methods; "I paid" records a claim and is never called confirmed. Fake ledger
(no network, no DB), plus one dev-branch test of the real claim row."""
import os
import uuid
from datetime import date, datetime, timezone

import psycopg
import pytest

import app.core_workflows.rent_reminder.conversation as conv
from app.core_workflows.rent_reminder import ledger

TODAY = date(2026, 12, 11)
PROFILE = {"status": "known", "user_id": "T-TEST-01", "name": "Test Tenant One"}


@pytest.mark.parametrize("text,kind", [
    ("I paid", "claim"), ("I have paid the rent yesterday, ref TX99812", "claim"), ("payment done", "claim"),
    ("I've already transferred 55,000 via JazzCash", "claim"), ("kiraya ada kar diya", "claim"),
    ("rent has been paid", "claim"),
    ("I haven't paid yet", "question"), ("have I paid?", "question"), ("did you get my payment?", "question"),
    ("how much do I owe?", "question"), ("when is my rent due", "question"),
    ("I will pay on Friday", "promise"), ("I'll transfer it tomorrow", "promise"),
])
def test_classify(text, kind):
    assert conv.classify(text) == kind


def test_parse_claim():
    c = conv.parse_claim("I paid 55,000 yesterday by bank transfer, ref TX-99812", TODAY)
    assert c == {"amount": 55000.0, "reference": "TX-99812", "method": "bank transfer", "paid_on": date(2026, 12, 10)}
    assert conv.parse_claim("paid $1,250.50 today", TODAY)["amount"] == 1250.5
    assert conv.parse_claim("sent 55k on easypaisa", TODAY)["amount"] == 55000
    assert conv.parse_claim("I paid the rent", TODAY)["amount"] is None
    assert conv.parse_claim("paid for December 2026, transaction id 2026120911", TODAY)["amount"] is None


def account(open_charges=(), pending=(), currency="PKR", methods=None, monthly=55000.0):
    lease = {"lease_id": "L-TEST-01", "tenant_id": "T-TEST-01", "tenant_name": "Test Tenant One",
             "property_address": "1 Test Street, Lahore", "lease_start_date": date(2026, 2, 1), "monthly_rent": monthly,
             "rules": ledger.rules_for({}), "company_timezone": "Asia/Karachi"}
    oc = list(open_charges)
    return {"lease": lease, "currency": currency, "open_charges": oc, "balance": sum(c["balance"] for c in oc),
            "pending_claims": list(pending), "payment_methods": methods if methods is not None else
            [{"method": "Bank transfer", "details": "TEST BANK 0000"}]}


def ch(due, balance=55000.0, cid=1):
    return {"charge_id": cid, "due_date": due, "balance": balance, "currency": "PKR"}


@pytest.fixture
def fake(monkeypatch):
    w = {"acc": None, "claims": [], "added": [], "notes": [], "alerts": []}

    async def tenant_account(tid):
        return w["acc"]

    async def create(acc, charge, claim, text, channel, contact):
        w["claims"].append({"charge": charge, "claim": claim, "text": text, "channel": channel})
        return {"payment_id": 41, "updated": False}

    async def add(pid, claim, text, channel):
        w["added"].append((pid, claim, text))
        return {"payment_id": pid, "updated": True}

    async def note(cid, n):
        w["notes"].append((cid, n))

    monkeypatch.setattr(ledger, "tenant_account", tenant_account)
    monkeypatch.setattr(ledger, "add_note", note)
    monkeypatch.setattr(conv, "_create_claim", create)
    monkeypatch.setattr(conv, "_add_to_claim", add)
    monkeypatch.setattr(conv, "_alert_claim", lambda *a: w["alerts"].append(a) or "DISPATCHED")
    return w


async def ask(text):
    return await conv.answer(PROFILE, text, "whatsapp", "923710151072", today=TODAY)


@pytest.mark.asyncio
async def test_how_much_do_i_owe_overdue(fake):
    fake["acc"] = account([ch(date(2026, 12, 1))])
    out = await ask("how much do I owe?")
    r = out["reply"]
    assert r.startswith("Hi Test, your rent balance for 1 Test Street, Lahore is PKR 55,000.")
    assert "was due on 1 December 2026 (10 days ago)" in r
    assert "You can pay by: Bank transfer (TEST BANK 0000)." in r and 'reply "I paid"' in r
    assert "confirm" not in r.split("reply")[0].lower()


@pytest.mark.asyncio
async def test_nothing_owed_gives_the_next_due_date_in_the_companys_currency(fake):
    fake["acc"] = account([], currency="USD", monthly=1250.0)
    r = (await ask("when is my rent due"))["reply"]
    assert "you have no rent outstanding" in r and "Your next rent of $1,250 is due on 1 January 2027." in r
    assert "PKR" not in r


@pytest.mark.asyncio
async def test_i_paid_records_a_claim_and_never_says_confirmed(fake):
    fake["acc"] = account([ch(date(2026, 12, 1))])
    out = await ask("I paid 55,000 yesterday by bank transfer, ref TX-99812")
    r = out["reply"]
    assert out["kind"] == "claim" and out["payment_id"] == 41
    assert r.startswith("Thanks, Test. I've recorded that you paid PKR 55,000 by bank transfer (reference TX-99812).")
    assert "Our team will check it and confirm." in r and "your balance still shows PKR 55,000" in r
    assert "confirmed." not in r.replace("once it's confirmed.", "")
    c = fake["claims"][0]
    assert c["charge"]["charge_id"] == 1 and c["claim"]["reference"] == "TX-99812" and fake["alerts"]


@pytest.mark.asyncio
async def test_second_message_adds_to_the_open_claim(fake):
    pending = [{"payment_id": 41, "amount": None, "currency": "PKR", "created_at": datetime(2026, 12, 11, tzinfo=timezone.utc)}]
    fake["acc"] = account([ch(date(2026, 12, 1))], pending=pending)
    r = (await ask("I have paid, reference ABC12345"))["reply"]
    assert fake["claims"] == [] and fake["added"][0][0] == 41
    assert "I've added this to the payment you told us about earlier (reference ABC12345)." in r


@pytest.mark.asyncio
async def test_balance_mentions_the_pending_claim_honestly(fake):
    pending = [{"payment_id": 41, "amount": 55000.0, "currency": "PKR", "created_at": datetime(2026, 12, 10, tzinfo=timezone.utc)}]
    fake["acc"] = account([ch(date(2026, 12, 1))], pending=pending)
    r = (await ask("how much do I owe"))["reply"]
    assert "We have your message that you paid PKR 55,000 (10 December 2026); our team is checking it" in r
    assert "isn't counted in your balance" in r


@pytest.mark.asyncio
async def test_promise_is_noted_on_the_charge(fake):
    fake["acc"] = account([ch(date(2026, 12, 1))])
    out = await ask("I will pay on Friday")
    assert out["kind"] == "promise" and fake["notes"][0][0] == 1
    assert "I've noted your message for your property team. Your rent balance" in out["reply"]


@pytest.mark.asyncio
async def test_no_lease_and_ledger_down_hand_off(fake, monkeypatch):
    fake["acc"] = None
    out = await ask("how much do I owe")
    assert out["handoff"] == "no_lease" and "passed your message" in out["reply"]

    async def broken(tid):
        raise RuntimeError("db down")
    monkeypatch.setattr(ledger, "tenant_account", broken)
    out = await ask("how much do I owe")
    assert out["handoff"] == "unavailable"


@pytest.mark.asyncio
async def test_department_wrapper(monkeypatch, fake):
    from types import SimpleNamespace
    from app import department_nodes as dn
    fake["acc"] = None
    state = {"request": SimpleNamespace(raw_text="how much do I owe", channel="whatsapp", user_id="923710151072"),
             "user_profile": PROFILE}
    out = await dn.run_rent_reminder(state, {})
    assert out["escalation"]["reason"] == "RENT_HANDOFF" and out["handled_by"] == "rent_reminder"
    out = await dn.run_rent_reminder({**state, "user_profile": {"status": "unknown"}}, {})
    assert "share your full name and unit number" in out["final_response"] and "escalation" not in out


def test_routing_sends_balance_and_payment_messages_to_rent():
    from app.orchestrator.nodes import keyword_rent_intent
    for t in ("how much do i owe?", "i paid", "i have already paid the rent", "payment done", "kitna kiraya hai"):
        assert keyword_rent_intent(t) == "rent_reminder", t


@pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")
@pytest.mark.asyncio
async def test_real_claim_row_on_dev(monkeypatch):
    """The claim is a CLAIMED rent_payments row; the charge balance does not change."""
    from app.jobs.alerts import alert_service
    monkeypatch.setattr(alert_service, "_post_team_webhook", lambda m, meta: "DISPATCHED")
    url = os.environ["DATABASE_URL"]
    lease_id = f"L-PYTEST-{uuid.uuid4().hex[:6]}"
    async with await psycopg.AsyncConnection.connect(url) as c:
        await c.execute("INSERT INTO tenants (tenant_id, phone_or_email, name) VALUES (%s, %s, 'Pytest Tenant')",
                        (f"T-{lease_id}", f"pytest-{lease_id.lower()}@example.com"))
        await c.execute("INSERT INTO leases (lease_id, tenant_id, property_id, lease_start_date, lease_end_date, monthly_rent, "
                        "status) VALUES (%s, %s, 'P-TEST-01', '2026-06-01', '2027-05-31', 900, 'active')", (lease_id, f"T-{lease_id}"))
        cur = await c.execute("INSERT INTO rent_charges (lease_id, tenant_id, property_id, company_id, due_date, amount, currency) "
                              "VALUES (%s, %s, 'P-TEST-01', 'C-DEFAULT', '2026-12-01', 900, 'PKR') RETURNING charge_id",
                              (lease_id, f"T-{lease_id}"))
        charge_id = (await cur.fetchone())[0]
        await c.commit()
    try:
        profile = {"status": "known", "user_id": f"T-{lease_id}", "name": "Pytest Tenant"}
        out = await conv.answer(profile, "I paid 900 by cash", "email", "x@example.com", today=TODAY)
        async with await psycopg.AsyncConnection.connect(url) as c:
            row = await (await c.execute("SELECT status, source, amount, method, charge_id FROM rent_payments WHERE payment_id=%s",
                                         (out["payment_id"],))).fetchone()
            bal = await (await c.execute("SELECT amount_paid, status FROM rent_charges WHERE charge_id=%s", (charge_id,))).fetchone()
        assert row == ("CLAIMED", "tenant_claim", 900, "cash", charge_id)
        assert bal == (0, "DUE")
        assert out["alert"] == "DISPATCHED"
    finally:
        async with await psycopg.AsyncConnection.connect(url) as c:
            await c.execute("DELETE FROM rent_payments WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM rent_charges WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM leases WHERE lease_id = %s", (lease_id,))
            await c.execute("DELETE FROM tenants WHERE tenant_id = %s", (f"T-{lease_id}",))
            await c.commit()
