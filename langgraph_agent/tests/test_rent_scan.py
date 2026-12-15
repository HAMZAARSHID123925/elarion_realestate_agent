"""P5-3 / P5-4: the daily rent scan with fake ledger and sends (no network, no DB)."""
from datetime import date, datetime, timezone

import pytest

import app.core_workflows.rent_reminder.service as svc
from app.core_workflows.rent_reminder import ledger
from app.whatsapp_send import TEMPLATES, render_template

TODAY = date(2026, 12, 11)


def charge(cid, due, contact="+923710151072", **kw):
    c = {"charge_id": cid, "lease_id": f"L-{cid}", "tenant_id": f"T-{cid}", "property_id": "P-1", "status": "DUE",
         "amount": 55000.0, "balance": 55000.0, "currency": "PKR", "due_date": due, "rules": ledger.rules_for({}),
         "on_hold": False, "tenant_hold": False, "claim_pending": False, "pre_due_reminder_at": None,
         "due_reminder_at": None, "last_followup_at": None, "followup_count": 0, "escalated_at": None,
         "tenant_name": "Test Tenant One", "tenant_contact": contact, "property_address": "1 Test Street, Lahore",
         "payment_methods": [{"method": "Bank transfer", "details": "TEST BANK 0000"}], "company_timezone": "Asia/Karachi"}
    c.update(kw)
    return c


@pytest.fixture
def world(monkeypatch):
    w = {"charges": [], "reminders": [], "sends": [], "escalations": [], "stamped": [], "send_result": None}

    async def ensure(today=None, conn=None, lease_ids=None):
        return {"created": [], "skipped": []}

    async def open_charges(conn=None):
        return w["charges"]

    async def record(charge, kind, **kw):
        w["reminders"].append({"charge_id": charge["charge_id"], "kind": kind, **kw})
        return len(w["reminders"])

    async def mark(cid, eid):
        w["stamped"].append((cid, eid))

    async def send(contact, subject, text, key, params):
        w["sends"].append({"contact": contact, "subject": subject, "text": text, "key": key, "params": params})
        return w["send_result"] or {"status": "SENT", "channel": "whatsapp", "recipient": contact, "mode": "template",
                                    "template": "rent_due_reminder", "text": text}

    async def raise_escalation(esc, **kw):
        w["escalations"].append({"esc": esc, **kw})
        return 900 + len(w["escalations"])

    async def no_transcript(*a, **k):
        pass

    import app.escalations as esc
    monkeypatch.setattr(ledger, "ensure_charges", ensure)
    monkeypatch.setattr(ledger, "open_charges", open_charges)
    monkeypatch.setattr(ledger, "record_reminder", record)
    monkeypatch.setattr(ledger, "mark_escalated", mark)
    monkeypatch.setattr(svc, "send_to_tenant", send)
    monkeypatch.setattr(svc, "_transcript", no_transcript)
    monkeypatch.setattr(esc, "raise_escalation", raise_escalation)
    return w


@pytest.mark.asyncio
async def test_each_stage_sends_the_right_message(world):
    world["charges"] = [
        charge(1, date(2026, 12, 14)),                                               # pre-due
        charge(2, TODAY, pre_due_reminder_at=datetime(2026, 12, 8, tzinfo=timezone.utc)),  # due today
        charge(3, date(2026, 12, 9), due_reminder_at=datetime(2026, 12, 9, tzinfo=timezone.utc)),  # follow-up
    ]
    s = await svc.run_rent_scan(today=TODAY)
    assert (s["pre_due"], s["due"], s["followups"], s["escalated"]) == (1, 1, 1, 0)
    pre, due, fol = world["sends"]
    assert pre["key"] == "rent_due" and pre["params"] == ["Test", "PKR 55,000", "1 Test Street, Lahore", "14 December 2026"]
    assert "due on 14 December 2026 (in 3 days)" in pre["text"] and "Bank transfer (TEST BANK 0000)" in pre["text"]
    assert due["key"] == "rent_due" and "is due today (11 December 2026)" in due["text"]
    assert fol["key"] == "rent_overdue" and fol["params"][-1] == "2" and "is now 2 days overdue" in fol["text"]
    assert 'reply "I paid"' in fol["text"]
    assert [r["kind"] for r in world["reminders"]] == ["PRE_DUE", "DUE", "FOLLOWUP"]


@pytest.mark.asyncio
async def test_escalation_goes_to_approvals_with_tenant_and_lease(world):
    world["charges"] = [charge(4, date(2026, 12, 6), due_reminder_at=datetime(2026, 12, 6, tzinfo=timezone.utc),
                               followup_count=2, last_followup_at=datetime(2026, 12, 10, tzinfo=timezone.utc))]
    s = await svc.run_rent_scan(today=TODAY)
    assert s["escalated"] == 1 and world["sends"] == []
    e = world["escalations"][0]
    assert e["esc"]["reason"] == "RENT_OVERDUE" and e["esc"]["details"]["lease_id"] == "L-4"
    assert e["esc"]["details"]["currency"] == "PKR" and e["esc"]["details"]["days_overdue"] == 5
    assert e["user_profile"]["user_id"] == "T-4" and e["channel"] == "whatsapp"
    assert "PKR 55,000" in e["esc"]["summary"] and "5 days overdue" in e["esc"]["summary"]
    assert world["stamped"] == [(4, 901)]


@pytest.mark.asyncio
async def test_missed_due_notice_is_sent_before_escalating(world):
    world["charges"] = [charge(5, date(2026, 12, 2))]
    s = await svc.run_rent_scan(today=TODAY)
    assert s["due"] == 1 and s["escalated"] == 1
    assert world["sends"][0]["key"] == "rent_overdue" and "9 days overdue" in world["sends"][0]["text"]


@pytest.mark.asyncio
async def test_hold_and_claim_get_nothing(world):
    world["charges"] = [charge(6, date(2026, 12, 2), tenant_hold=True), charge(7, date(2026, 12, 2), on_hold=True),
                        charge(8, date(2026, 12, 2), claim_pending=True)]
    s = await svc.run_rent_scan(today=TODAY)
    assert s["nothing_to_do"] == 3 and world["sends"] == [] and world["escalations"] == []


@pytest.mark.asyncio
async def test_unsent_reminder_is_logged_not_stamped(world):
    world["charges"] = [charge(9, TODAY)]
    world["send_result"] = {"status": "NO_TEMPLATE", "channel": "whatsapp", "recipient": "+923710151072",
                            "mode": "none", "text": "x", "error": "no template"}
    s = await svc.run_rent_scan(today=TODAY)
    assert s["not_sent"] == 1 and s["due"] == 0
    assert world["reminders"][0]["status"] == "NO_TEMPLATE"


def test_templates_render_with_currency():
    for key in ("rent_due", "rent_overdue", "rent_update"):
        assert TEMPLATES[key]["category"] == "UTILITY"
    assert render_template("rent_overdue", ["Ali", "$1,250", "Flat 2", "1 December 2026", "3"]) == (
        "Hi Ali, your rent of $1,250 for Flat 2 was due on 1 December 2026 and is now 3 days overdue. "
        "Please pay as soon as possible, or reply to this message if you have already paid.")


@pytest.mark.asyncio
async def test_send_to_tenant_routes_by_contact(monkeypatch):
    import app.whatsapp_send as ws
    from app.core_workflows.rent_renewal.renewal_reminder import channels
    calls = []

    async def wa(to, text, template_key=None, params=None):
        calls.append(("wa", to, template_key))
        return {"success": False, "status": "BLOCKED", "mode": "template", "template": "rent_due_reminder", "text": text}

    async def mail(recipient, subject, body, channel="email"):
        calls.append(("email", recipient, subject))
        return {"success": True, "status": "SENT"}
    monkeypatch.setattr(ws, "send_whatsapp", wa)
    monkeypatch.setattr(channels, "dispatch_reminder", mail)
    r1 = await svc.send_to_tenant("0300 1234567", "s", "t", "rent_due", ["a"])
    r2 = await svc.send_to_tenant("Tenant@Example.com", "Rent due", "t", "rent_due", ["a"])
    r3 = await svc.send_to_tenant(None, "s", "t", "rent_due", ["a"])
    assert calls[0] == ("wa", "+923001234567", "rent_due") and r1["status"] == "BLOCKED"
    assert calls[1] == ("email", "tenant@example.com", "Rent due") and r2["status"] == "SENT" and r2["mode"] == "email"
    assert r3["status"] == "NO_CONTACT"


def test_no_hard_coded_pkr_in_backend_texts():
    """P5-8: amounts are shown in the company's/property's currency, never a fixed PKR."""
    import pathlib
    root = pathlib.Path(__file__).resolve().parents[1] / "app"
    # money.py formats amounts; voice/speech.py only reads a code already in the text aloud.
    allowed = {"money.py", "speech.py"}
    hits = [f"{p.relative_to(root)}:{i}" for p in root.rglob("*.py") if p.name not in allowed
            for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1)
            if "PKR" in line and "lakhs" not in line]
    assert hits == []


def test_renewal_alert_uses_the_lease_currency(monkeypatch):
    from app.jobs.alerts import alert_service
    monkeypatch.setattr(alert_service, "_post_team_webhook", lambda m, meta: "DISPATCHED")
    monkeypatch.setattr(alert_service, "_record_alert", lambda **kw: {"message": kw["message"]})
    rec = alert_service.send_renewal_intent_alert(7, "NEGOTIATION", "Ali", "T-1", "Flat 2", "L-1", "2027-01-31",
                                                  current_rent=1200.0, proposed_rent=1100.0, currency="GBP")
    assert "rent £1,200/month" in rec["message"] and "proposed rent £1,100" in rec["message"]
