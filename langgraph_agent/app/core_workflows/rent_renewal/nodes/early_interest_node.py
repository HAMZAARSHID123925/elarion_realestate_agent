"""
Early Interest Node (P4-3).

A tenant asks to renew (or to discuss terms) while the lease is more than
RENEWAL_WINDOW_DAYS from its end. The intent is recorded by
intent_classification_node; no manager task is created, because the lease
expiry scan opens the renewal (and reminds the tenant) when the window starts.
"""
from datetime import date, timedelta
from typing import Any, Dict

from app.core_workflows.rent_renewal.lease_context import RENEWAL_WINDOW_DAYS, nice_date
from app.core_workflows.rent_renewal.state import RentRenewalState


def early_interest_node(state: RentRenewalState) -> Dict[str, Any]:
    logs = state.get("logs", [])
    first = (state.get("tenant_name") or "").split(" ")[0] or "there"
    address = state.get("property_address") or "your home"
    end_raw = state.get("lease_end_date")
    opens = (date.fromisoformat(str(end_raw)[:10]) - timedelta(days=RENEWAL_WINDOW_DAYS)).isoformat()
    wants = ("you'd like to discuss the renewal terms" if state.get("renewal_intent") == "NEGOTIATION"
             else "you'd like to renew")
    msg = (
        f"Thanks, {first}. Your current lease for {address} runs until {nice_date(end_raw)}, so it isn't "
        f"due for renewal yet. Renewals open {RENEWAL_WINDOW_DAYS} days before the end date, on "
        f"{nice_date(opens)}, and we'll message you then. I've noted that {wants}."
    )
    logs.append(f"[early_interest_node] lease ends {end_raw}; renewal window opens {opens}")
    return {"renewal_status": "EARLY_INTEREST", "final_response": msg, "logs": logs}
