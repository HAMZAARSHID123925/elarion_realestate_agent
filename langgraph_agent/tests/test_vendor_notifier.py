"""Step 7: the vendor gets the ticket details (WhatsApp, or email) when assigned."""
import os
import sys

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import outbound  # noqa: E402
from app.outbound import notify_vendor, resolve_vendor_target, vendor_message  # noqa: E402

CTX = {"ticket_id": "TKT-1", "vendor_id": "V-TEST-01P", "vendor_name": "Test Plumbing One",
       "vendor_phone": "0300 0000111", "category": "plumbing", "description": "Kitchen sink leaking",
       "urgency": "medium", "unit_id": "U-TEST-01", "property_address": "1 Test Street, Lahore",
       "property_city": "Lahore", "tenant_name": "Test Tenant One", "tenant_contact": "923710151072",
       "permission_to_enter": "yes", "pets_present": "yes"}


def test_vendor_message_has_the_job_details():
    text = vendor_message(CTX)
    for part in ("#TKT-1", "Kitchen sink leaking", "MEDIUM", "U-TEST-01", "1 Test Street",
                 "Test Tenant One, +923710151072", "Permission to enter: yes", "Pets: yes", "ACCEPT or DECLINE"):
        assert part in text


@pytest.mark.parametrize("contact,expected", [
    ("0300 0000111", ("whatsapp", "+923000000111")),
    ("jobs@vendor.example", ("email", "jobs@vendor.example")),
    (None, (None, None)),
])
def test_vendor_target(contact, expected):
    assert resolve_vendor_target({**CTX, "vendor_phone": contact}) == expected


@pytest.mark.asyncio
async def test_notify_vendor_sends_and_records(monkeypatch):
    sent, records = [], []

    async def send(channel, to, text, subject="x"):
        sent.append((channel, to, subject))
        return {"status": "SENT"}

    async def record(action, tid, actor, result, transcript=None):
        records.append((action, tid, result["status"]))
    monkeypatch.setattr(outbound, "send_message", send)
    monkeypatch.setattr(outbound, "_record", record)
    out = await notify_vendor("TKT-1", ctx=CTX)
    assert out["status"] == "SENT" and out["vendor_id"] == "V-TEST-01P"
    assert sent == [("whatsapp", "+923000000111", "New job: ticket #TKT-1")]
    assert records == [("VENDOR_NOTIFIED", "TKT-1", "SENT")]


@pytest.mark.asyncio
async def test_no_vendor_means_nothing_sent(monkeypatch):
    async def send(*a, **k):
        raise AssertionError("must not send")
    monkeypatch.setattr(outbound, "send_message", send)
    out = await notify_vendor("TKT-1", ctx={**CTX, "vendor_id": None})
    assert out["status"] == "SKIPPED"
