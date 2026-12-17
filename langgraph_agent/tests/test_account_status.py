"""P6-7: "what's the status of my requests?" -> open tickets, rent balance and
renewal request in one reply; each part fails on its own; unknown senders
get nothing looked up; routing reaches it from anywhere except an emergency."""
import asyncio
import os
import sys
from datetime import date

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app import account_status as st


@pytest.mark.parametrize("text,yes", [
    ("What's the status of my requests?", True), ("any updates on everything?", True),
    ("status of my account please", True), ("where do things stand with all my requests", True),
    ("Any update on my sink repair?", False), ("status of TKT-ab12 requests", False),
    ("what's the pet policy?", False), ("how much rent do I owe?", False),
])
def test_wants_overall_status(text, yes):
    assert st.wants_overall_status(text) is yes


def test_parts_from_rows():
    assert st.tickets_part([]) == "Maintenance: no open requests."
    two = [{"ticket_id": "TKT-1", "status": "OPEN", "assignment_status": "ASSIGNED", "vendor_name": "Ace Plumbing"},
           {"ticket_id": "TKT-2", "status": "IN_PROGRESS"}]
    text = st.tickets_part(two)
    assert text.startswith("Maintenance: 2 open requests.") and "TKT-1 has been assigned to Ace Plumbing" in text
    acc = {"currency": "USD", "balance": 1850.0, "overdue": [{"balance": 1850.0, "due_date": date(2026, 12, 1)}],
           "pending_claims": [], "next_charge": None}
    assert st.rent_part(acc).startswith("Rent: you owe $1,850, of which $1,850 is overdue")
    assert st.rent_part({"currency": "PKR", "balance": 0, "overdue": [], "pending_claims": [{}],
                         "next_charge": {"amount": 55000, "due_date": date(2027, 1, 1)}}).startswith(
        "Rent: nothing is owed right now. Next rent: PKR 55,000 due")
    assert st.rent_part(None) == "Rent: I couldn't find an active lease on your account."
    assert "is with your property manager for review" in st.renewal_part(
        {"intent": "YES", "renewal_status": "PENDING_MANAGER_REVIEW", "created_at": "2026-12-01", "review_status": "PENDING"})
    assert "won't renew" in st.renewal_part({"intent": "NO", "renewal_status": "TENANT_DECLINED", "created_at": "2026-12-01"})
    assert st.renewal_part(None) == "Lease renewal: no renewal request on file."


def test_one_failing_lookup_does_not_hide_the_others(monkeypatch):
    async def boom(tid):
        raise RuntimeError("db down")

    async def none(tid):
        return None

    async def no_tickets(tid):
        return []
    monkeypatch.setattr(st, "open_tickets", no_tickets)
    monkeypatch.setattr(st, "renewal", boom)
    from app.core_workflows.rent_reminder import ledger
    monkeypatch.setattr(ledger, "tenant_account", none)
    text = asyncio.run(st.overall_status_reply("T-X", "Sam Lee"))
    assert text.splitlines() == ["Here's where things stand, Sam:", "Maintenance: no open requests.",
                                 "Rent: I couldn't find an active lease on your account.",
                                 "Lease renewal: I couldn't check this right now; please ask again shortly."]


def test_routing():
    # P11-25: the switch is decided once, before the graph (open_workflow_check);
    # the in-graph entry router no longer second-guesses it with keywords.
    import asyncio
    import app.topic_switch as ts
    for active in ("maintenance", "rent_renewal", "faq"):
        d = asyncio.run(ts.classify_against_workflow(active, "Any pets?", "what's the status of my requests?"))
        assert d.switch and d.topic == "status"


def test_unknown_sender_gets_no_lookup():
    import app.department_nodes as dn
    from app.orchestrator.schemas import UnifiedRequest
    req = UnifiedRequest(channel="whatsapp", user_id="u", raw_text="What's the status of my requests?")
    out = asyncio.run(dn.run_ticket_status({"request": req, "user_profile": {"status": "unknown"}}, {}))
    assert out["final_response"] == st.UNKNOWN_SENDER_REPLY and out["handled_by"] == "account_status"


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
def test_real_status_for_test_tenant_on_dev():
    text = asyncio.run(st.overall_status_reply("T-TEST-01", "Test Tenant One"))
    lines = text.splitlines()
    assert lines[0] == "Here's where things stand, Test:"
    # The counts depend on the branch's data (re-seeded by scripts/seed_dev.py), so check the shape and
    # that each part is a real answer, not the "couldn't check" fallback.
    for part in ("Maintenance: ", "Rent: ", "Lease renewal: "):
        line = next((l for l in lines if l.startswith(part)), None)
        assert line and "couldn't check" not in line, text
    assert "couldn't check" not in text
