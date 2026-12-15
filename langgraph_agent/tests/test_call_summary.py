"""P7-4: after a call that created or changed something, the tenant gets a short
WhatsApp summary; nothing changed / unknown caller / web call -> nothing sent."""
from datetime import datetime, timezone

import pytest

import app.voice.call_summary as cs

REPORT = {"type": "end-of-call-report", "call": {"id": "call-A"}, "customer": {"number": "+92 371 0151072"},
          "startedAt": "2026-12-15T10:00:00Z", "endedAt": "2026-12-15T10:04:00Z"}
CHANGES = {"tenant_id": "T-TEST-01", "name": "Test Tenant One",
           "tickets": [{"ticket_id": "TKT-1a2b3c4d", "category": "plumbing", "urgency": "emergency",
                        "status": "open", "created": True, "escalated": False, "new_status": None}],
           "claims": [{"payment_id": 1, "amount": 42000, "currency": "PKR", "method": "bank transfer",
                       "reference": "TEST-1", "status": "CLAIMED"}],
           "renewal": {"intent": "YES", "renewal_status": "PENDING_MANAGER_REVIEW"}}


def test_summary_text_lists_each_change():
    text = cs.summary_text(CHANGES)
    assert text.startswith("Hi Test, thanks for your call just now.")
    assert "we logged your plumbing request as an emergency, ticket #TKT-1a2b3c4d" in text
    assert "you paid PKR 42,000 by bank transfer (reference TEST-1)" in text
    assert "renewal request has gone to your property manager" in text


def test_ticket_update_and_nothing_changed():
    upd = {**CHANGES, "claims": [], "renewal": None,
           "tickets": [{"ticket_id": "TKT-9", "category": "electrical", "urgency": "normal", "status": "in_progress",
                        "created": False, "escalated": False, "new_status": "IN_PROGRESS"}]}
    assert "ticket #TKT-9 (electrical) is now in progress" in cs.summary_text(upd)
    assert cs.summary_text({**CHANGES, "tickets": [], "claims": [], "renewal": None}) is None


def test_call_window_uses_report_times_with_slack():
    start, end = cs.call_window(REPORT)
    assert start == datetime(2026, 12, 15, 9, 59, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 15, 10, 5, tzinfo=timezone.utc)


@pytest.fixture
def sent(monkeypatch):
    cs._sent_calls.clear()
    out = []

    async def fake_send(to, text, **kw):
        out.append((to, text))
        return {"success": True, "status": "SENT", "mode": "text", "message_id": "wamid.X"}

    async def fake_collect(phone, start, end):
        return CHANGES

    import app.whatsapp_send as ws
    monkeypatch.setattr(ws, "send_whatsapp", fake_send)
    monkeypatch.setattr(cs, "collect_changes", fake_collect)
    return out


@pytest.mark.asyncio
async def test_summary_is_sent_once_per_call(sent):
    r = await cs.send_call_summary(REPORT)
    assert r["status"] == "SENT" and r["to"] == "+923710151072" and r["mode"] == "text"
    assert sent[0][0] == "+923710151072"
    assert (await cs.send_call_summary(REPORT))["status"] == "DUPLICATE"
    assert len(sent) == 1


@pytest.mark.asyncio
async def test_web_call_without_number_is_skipped(sent):
    r = await cs.send_call_summary({"type": "end-of-call-report", "call": {"id": "web-1"}})
    assert r["status"] == "SKIPPED" and not sent


@pytest.mark.asyncio
async def test_unknown_caller_and_no_changes_are_skipped(sent, monkeypatch):
    async def none(*a):
        return None
    monkeypatch.setattr(cs, "collect_changes", none)
    assert (await cs.send_call_summary({**REPORT, "call": {"id": "c2"}}))["reason"] == "caller is not a known tenant"

    async def empty(*a):
        return {**CHANGES, "tickets": [], "claims": [], "renewal": None}
    monkeypatch.setattr(cs, "collect_changes", empty)
    assert (await cs.send_call_summary({**REPORT, "call": {"id": "c3"}}))["reason"] == "nothing was created or changed"
    assert not sent


@pytest.mark.asyncio
async def test_failures_never_raise(monkeypatch):
    cs._sent_calls.clear()

    async def boom(*a):
        raise RuntimeError("db down")
    monkeypatch.setattr(cs, "collect_changes", boom)
    assert (await cs.send_call_summary({**REPORT, "call": {"id": "c4"}}))["status"] == "FAILED"
