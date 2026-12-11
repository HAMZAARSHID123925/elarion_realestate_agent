"""
After a WhatsApp renewal reminder, the tenant's reply must reach the renewal
workflow (P4-7). A bare "YES" has no context for the orchestrator, so the
tenant's WhatsApp conversation thread is primed: active_department =
rent_renewal, the tenant's profile and the lease. The next message then goes
straight to run_rent_renewal (pipeline.entry_router), where emergencies, FAQ
questions and "talk to a person" still break out as usual.

A thread that is busy (paused for a vendor approval, or in the middle of
another department's questions) is left alone.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from langchain_core.messages import AIMessage

logger = logging.getLogger(__name__)


def thread_user_id(phone: str) -> str:
    """WhatsApp threads are keyed by Meta's 'from' value: digits, no '+'."""
    return "".join(ch for ch in str(phone) if ch.isdigit())


async def prime_renewal_conversation(phone: str, event: Dict[str, Any], reminder_text: str,
                                     graph=None) -> str:
    """Returns PRIMED | BUSY | FAILED. Never raises."""
    try:
        from app.pipeline import get_pipeline_graph, thread_config
        graph = graph or await get_pipeline_graph()
        config = thread_config("whatsapp", thread_user_id(phone))
        snapshot = await graph.aget_state(config)
        values: Dict[str, Any] = dict(snapshot.values or {})
        if getattr(snapshot, "interrupts", None) or snapshot.next:
            return "BUSY"
        active: Optional[str] = values.get("active_department")
        if active and active != "rent_renewal":
            return "BUSY"

        expiry = event.get("expiry_date")
        profile = {
            "status": "known",
            "role": "tenant",
            "user_id": event["tenant_id"],
            "property_id": event.get("property_id"),
            "name": event.get("tenant_name"),
            "unit_id": event.get("unit_id"),
        }
        department_result = {
            "_department": "rent_renewal",
            "messages": [AIMessage(content=reminder_text)],
            "tenant_id": event["tenant_id"],
            "lease_id": event["lease_id"],
            "property_id": event.get("property_id"),
            "unit_id": event.get("unit_id"),
            "tenant_name": event.get("tenant_name"),
            "property_address": event.get("property_address"),
            "lease_end_date": expiry.isoformat() if hasattr(expiry, "isoformat") else expiry,
            "monthly_rent": float(event["monthly_rent"]) if event.get("monthly_rent") is not None else None,
            "renewal_status": "AWAITING_TENANT_RESPONSE",
            "last_reminder_type": event.get("event_name"),
        }
        await graph.aupdate_state(
            config,
            {"active_department": "rent_renewal", "department_result": department_result,
             "user_profile": values.get("user_profile") if (values.get("user_profile") or {}).get("status") == "known"
             else profile},
            as_node="compose_response",
        )
        return "PRIMED"
    except Exception as e:
        logger.warning("[renewal reminder] could not prime the conversation for %s: %s", phone, e)
        return "FAILED"
