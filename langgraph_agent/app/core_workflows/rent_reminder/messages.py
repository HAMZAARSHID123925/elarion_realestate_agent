"""
What tenants are told about rent (P5-3, P5-5, P5-6): reminder texts, the
WhatsApp template parameters used outside the 24-hour window, and the payment
methods line. Amounts always carry the charge's own currency.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from app.core_workflows.rent_renewal.lease_context import nice_date
from app.money import format_money


def first_name(name: Optional[str]) -> str:
    return (name or "").strip().split(" ")[0] or "there"


def where(charge: Dict[str, Any]) -> str:
    return charge.get("property_address") or "your home"


def methods_line(methods: Optional[List[Dict[str, Any]]]) -> str:
    """'You can pay by: Bank transfer (...); JazzCash (...).' -- or nothing when none are on file."""
    items = []
    for m in methods or []:
        if isinstance(m, dict) and (m.get("method") or m.get("details")):
            items.append(f"{m.get('method') or 'Payment'}" + (f" ({m['details']})" if m.get("details") else ""))
        elif isinstance(m, str) and m.strip():
            items.append(m.strip())
    return ("You can pay by: " + "; ".join(items) + ".") if items else ""


CLAIM_HINT = 'If you have already paid, reply "I paid" with the amount and reference so our team can confirm it.'


def reminder(kind: str, charge: Dict[str, Any], days_from_due: int) -> Tuple[str, str, str, List[str]]:
    """(email subject, free text, template key, template params) for a PRE_DUE / DUE / FOLLOWUP reminder."""
    first, place = first_name(charge.get("tenant_name")), where(charge)
    amount = format_money(charge.get("balance"), charge.get("currency"))
    due = nice_date(str(charge["due_date"]))
    pay = methods_line(charge.get("payment_methods"))
    if kind == "PRE_DUE":
        text = (f"Hi {first}, a reminder that your rent of {amount} for {place} is due on {due} "
                f"(in {-days_from_due} day{'s' if -days_from_due != 1 else ''}).")
        subject, key, params = f"Rent reminder: {amount} due on {due}", "rent_due", [first, amount, place, due]
    elif kind == "DUE" and days_from_due <= 0:
        text = f"Hi {first}, your rent of {amount} for {place} is due today ({due})."
        subject, key, params = f"Rent due today: {amount}", "rent_due", [first, amount, place, due]
    else:
        n = max(days_from_due, 1)
        text = (f"Hi {first}, your rent of {amount} for {place} was due on {due} and is now {n} day"
                f"{'s' if n != 1 else ''} overdue. Please pay as soon as possible.")
        subject, key, params = f"Rent overdue: {amount} since {due}", "rent_overdue", [first, amount, place, due, str(n)]
    text = " ".join(x for x in (text, pay, CLAIM_HINT) if x)
    return subject, text, key, params
