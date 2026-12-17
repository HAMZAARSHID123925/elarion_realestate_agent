"""
Escalations raised by the conversational pipeline (bugs C4 / H6).

Departments describe an escalation in their result (PipelineState
"escalation"); handle_request() calls raise_escalation() once per turn with
the identified tenant. Nothing here guesses from keywords in the text:
  - EMERGENCY        maintenance escalation_node (life-safety keyword net)
  - TENANT_REQUESTED_HUMAN  the tenant explicitly asked for a person
  - FAQ_HANDOFF      the FAQ couldn't answer with confidence
  - WORKFLOW_ERROR   a department failed; the tenant was told a person will follow up
  - RENEWAL_HANDOFF  a renewal message the agent could not record or act on (no
                     lease on file, unknown sender, a failed write, still unclear)
"""
import logging
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

EMERGENCY = "EMERGENCY"
TENANT_REQUESTED_HUMAN = "TENANT_REQUESTED_HUMAN"
FAQ_HANDOFF = "FAQ_HANDOFF"
WORKFLOW_ERROR = "WORKFLOW_ERROR"
RENEWAL_HANDOFF = "RENEWAL_HANDOFF"
RENT_OVERDUE = "RENT_OVERDUE"            # P5-4: rent unpaid past the company's escalation day
RENT_HANDOFF = "RENT_HANDOFF"            # P5-5: a rent message the agent could not answer (no lease, ledger down)
IDENTITY_FAILED = "IDENTITY_FAILED"      # P11-1: name + unit did not match a tenant after 3 tries

# Priority labels the dashboard understands (UnitRally_Dashboard_Source live.tsx).
PRIORITY_CRITICAL = "CRITICAL"
PRIORITY_ESCALATION = "ESCALATION"


def make_escalation(reason: str, summary: str, department: Optional[str] = None,
                    priority: Optional[str] = None, details: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """What a department puts in PipelineState["escalation"]."""
    return {
        "reason": reason,
        "priority": priority or (PRIORITY_CRITICAL if reason == EMERGENCY else PRIORITY_ESCALATION),
        "summary": summary,
        "department": department,
        "details": details or {},
    }


def is_emergency(escalation: Optional[Dict[str, Any]]) -> bool:
    return bool(escalation) and escalation.get("reason") == EMERGENCY


# P11-24 (live test 17 Dec): three messages about the same pet question opened three
# escalations (#89-#91). A follow-up in the same conversation within the window is
# added to the open hand-off instead: no new row, no second alert to the team.
MERGE_REASONS = (FAQ_HANDOFF, RENT_HANDOFF, RENEWAL_HANDOFF)
MERGE_WINDOW_MINUTES = 30
MERGED_REPLY = ("Thanks, I've added that to the question I passed to our team. "
                "Someone will reply to you here.")


async def _open_twin(reason: str, conversation_id: Optional[str]) -> Optional[int]:
    """The open escalation with the same reason raised in this conversation recently."""
    if not conversation_id or reason not in MERGE_REASONS:
        return None
    import os
    import psycopg
    async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as conn:
        row = await (await conn.execute(
            "SELECT escalation_id FROM human_escalations WHERE UPPER(status) = 'OPEN' AND escalation_reason = %s "
            "AND metadata->>'conversation_id' = %s AND created_at > NOW() - make_interval(mins => %s) "
            "ORDER BY created_at DESC LIMIT 1", (reason, conversation_id, MERGE_WINDOW_MINUTES))).fetchone()
    return row[0] if row else None


async def _add_follow_up(escalation_id: int, tenant_text: str) -> None:
    import os
    import psycopg
    async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as conn:
        await conn.execute(
            "UPDATE human_escalations SET description = LEFT(description || ' | Follow-up: ' || %s, 2000), "
            "metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{follow_ups}', "
            "COALESCE(metadata->'follow_ups', '[]'::jsonb) || to_jsonb(%s::text)), updated_at = NOW() "
            "WHERE escalation_id = %s", (tenant_text[:500], tenant_text[:500], escalation_id))
        await conn.commit()


async def raise_escalation(
    escalation: Dict[str, Any],
    *,
    user_profile: Optional[Dict[str, Any]],
    channel: str,
    contact: str,
    conversation_id: Optional[str],
    tenant_text: str,
) -> Optional[int]:
    """Writes the escalation row for the real tenant (or with no tenant for an
    unknown sender). Returns the escalation id, or None if the write failed --
    a failed write must never break the tenant's reply."""
    from database.escalation_repository import escalation_repository

    try:
        twin = await _open_twin(escalation.get("reason"), conversation_id)
        if twin:
            await _add_follow_up(twin, tenant_text or "")
            escalation["merged_into"] = twin
            logger.info("Escalation follow-up added to open #%s (%s) instead of a new one", twin, escalation.get("reason"))
            return twin
    except Exception as e:  # never lose a hand-off: fall back to a new escalation
        logger.warning("Could not check for an open escalation to merge into: %s", e)

    profile = user_profile or {}
    known = profile.get("status") == "known"
    tenant_id = profile.get("user_id") if known else None
    # P4-10: the lease (and property) the department was working on, when it
    # names one -- otherwise the repository falls back to the tenant's latest
    # lease, which for a tenant with several leases is the wrong one.
    named = escalation.get("details") or {}
    lease_id = named.get("lease_id") if known else None
    property_id = (named.get("property_id") or profile.get("property_id")) if known else None
    who = profile.get("name") if known else contact
    description = f"{who}: {escalation.get('summary') or tenant_text}"[:500]
    metadata = {
        "channel": channel,
        "contact": contact,
        "conversation_id": conversation_id,
        "department": escalation.get("department"),
        "tenant_known": known,
        "tenant_text": (tenant_text or "")[:1000],
        **(escalation.get("details") or {}),
    }
    try:
        escalation_id = await escalation_repository.create_escalation(
            reason=escalation["reason"],
            priority=escalation.get("priority") or PRIORITY_ESCALATION,
            description=description,
            tenant_id=tenant_id,
            lease_id=lease_id,
            property_id=property_id,
            metadata=metadata,
        )
    except Exception as e:
        logger.error("Failed to record escalation (%s) for %s: %s", escalation.get("reason"), contact, e)
        escalation_id = None
    else:
        logger.info("Escalation #%s recorded: %s (tenant=%s)", escalation_id, escalation["reason"], tenant_id)

    # C3: a person is told about every escalation -- even if the DB write failed.
    await notify_team(
        escalation_id,
        reason=escalation["reason"],
        priority=escalation.get("priority") or PRIORITY_ESCALATION,
        description=description,
        tenant_id=tenant_id,
        tenant_name=profile.get("name") if known else None,
        property_id=property_id,
        lease_id=lease_id,
        channel=channel,
        contact=contact,
        department=escalation.get("department"),
    )
    return escalation_id


async def notify_team(escalation_id: Optional[int], **alert) -> str:
    """Posts the escalation alert (app/jobs/alerts.py) without blocking the
    event loop, and records MANAGER_NOTIFIED on the escalation when it was sent."""
    import asyncio
    from app.jobs.alerts import alert_service

    try:
        record = await asyncio.to_thread(alert_service.send_escalation_alert, escalation_id, **alert)
        status = record.get("status", "FAILED")
    except Exception as e:
        logger.error("Escalation alert failed for #%s: %s", escalation_id, e)
        return "FAILED"
    if escalation_id is not None and status == "DISPATCHED":
        try:
            from database.escalation_repository import escalation_repository
            await escalation_repository.mark_notified(escalation_id, status)
        except Exception as e:
            logger.warning("Could not mark escalation #%s as notified: %s", escalation_id, e)
    return status
