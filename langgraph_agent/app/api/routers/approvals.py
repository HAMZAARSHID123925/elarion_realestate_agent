"""
Approvals Router: the manager's decision queue.

GET  /api/v1/approvals
    Maintenance runs paused at human_approval_node (LangGraph interrupt) plus open
    human escalations. If one source fails, the other is still returned and the
    failure is reported in `errors`.
POST /api/v1/approvals/maintenance/decision
    Resumes a paused run with Command(resume={interrupt_id: "approve" | "reject"}).
POST /api/v1/approvals/renewals/{notification_id}/decision
    Approve a tenant's renewal request, ask for more information, or decline;
    the tenant is messaged on their channel (P4-6).
POST /api/v1/approvals/escalations/{escalation_id}/decision
    Resolves (RESOLVED) or dismisses (CLOSED) an escalation.
GET  /api/v1/approvals/audit
    Decisions made from this queue.
"""
import asyncio
import logging
from typing import List

from fastapi import APIRouter, HTTPException, Query, Request, Security, status

from app.api.auth import AuthenticatedUser, require_auth, require_coordinator, require_manager
from app.api.schemas import (
    ApprovalAuditEntry,
    ApprovalsResponse,
    EscalationDecisionRequest,
    EscalationDecisionResponse,
    EscalationResponse,
    MaintenanceApprovalItem,
    MaintenanceDecisionRequest,
    MaintenanceDecisionResponse,
    RenewalApprovalItem,
    RenewalDecisionRequest,
    RenewalDecisionResponse,
)
from app import renewal_decisions
from app.approvals import (
    ApprovalInProgress,
    ApprovalNotPending,
    conversation_id_for,
    maintenance_approval_service,
)
from app.outbound import (
    NEEDS_MANUAL, TICKET_ASSIGNED, VENDOR_REJECTED, delivered, load_ticket_context, notify_tenant, notify_vendor,
)
from database.audit_repository import audit_repository
from database.conversation_repository import conversation_repository
from database.escalation_repository import escalation_repository

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/approvals", tags=["Approvals"])

CLOSED_ESCALATION_STATUSES = {"RESOLVED", "CLOSED", "REJECTED"}
AUDIT_ACTIONS = {"MAINTENANCE_APPROVAL_DECISION", "ESCALATION_DECISION", "RENEWAL_DECISION"}


def _actor(user: AuthenticatedUser) -> str:
    return f"{user.role}:{user.key_identifier}"


@router.get("", response_model=ApprovalsResponse, summary="List pending approvals")
async def list_approvals(user: AuthenticatedUser = Security(require_auth)) -> ApprovalsResponse:
    errors = {}
    maintenance: List[MaintenanceApprovalItem] = []
    renewals: List[RenewalApprovalItem] = []
    escalations: List[EscalationResponse] = []

    # Each source opens its own Neon connection; read them in parallel.
    paused, rows, renewal_rows = await asyncio.gather(
        maintenance_approval_service.list_pending(),
        escalation_repository.list_escalations(limit=100),
        renewal_decisions.list_requests(open_only=True),
        return_exceptions=True,
    )

    if isinstance(renewal_rows, BaseException):
        logger.error(f"[approvals] listing renewal requests failed: {renewal_rows}")
        errors["renewals"] = f"Could not read renewal requests: {renewal_rows}"
    else:
        renewals = [RenewalApprovalItem(**r) for r in renewal_rows]

    if isinstance(paused, BaseException):
        logger.error(f"[approvals] listing paused maintenance runs failed: {paused}")
        errors["maintenance"] = f"Could not read paused maintenance runs: {paused}"
    else:
        maintenance = [MaintenanceApprovalItem(**i) for i in paused]

    if isinstance(rows, BaseException):
        logger.error(f"[approvals] listing escalations failed: {rows}")
        errors["escalations"] = f"Could not read escalations: {rows}"
    else:
        escalations = [
            EscalationResponse(**r) for r in rows
            if str(r.get("status") or "").upper() not in CLOSED_ESCALATION_STATUSES
        ]

    return ApprovalsResponse(
        maintenance=maintenance,
        renewals=renewals,
        escalations=escalations,
        total=len(maintenance) + len(renewals) + len(escalations),
        errors=errors,
    )


@router.post("/maintenance/decision", response_model=MaintenanceDecisionResponse,
             summary="Approve or reject a paused maintenance vendor assignment")
async def decide_maintenance(
    payload: MaintenanceDecisionRequest,
    request: Request,
    user: AuthenticatedUser = Security(require_coordinator),
) -> MaintenanceDecisionResponse:
    try:
        result = await maintenance_approval_service.decide(payload.thread_id, payload.interrupt_id, payload.decision)
    except ApprovalNotPending:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail="This approval is no longer pending. It may already have been decided.")
    except ApprovalInProgress:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail="A decision for this request is already being applied.")
    except Exception as e:
        logger.error(f"[approvals] resuming {payload.thread_id} failed: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to resume the maintenance workflow: {e}")

    vendor = result.get("proposed_vendor") or {}
    vendor_label = vendor.get("name") or vendor.get("vendor_id") or "the proposed vendor"
    verb = "approved" if payload.decision == "approve" else "rejected"
    actor = _actor(user)

    await audit_repository.create_audit_log(
        action="MAINTENANCE_APPROVAL_DECISION",
        actor=actor,
        details=f"Vendor {vendor_label} {verb} for ticket {result.get('ticket_id')}"
                + (f". Note: {payload.note}" if payload.note else ""),
        after_state={
            "thread_id": payload.thread_id,
            "ticket_id": result.get("ticket_id"),
            "unit_id": result.get("unit_id"),
            "vendor": vendor,
            "decision": payload.decision,
            "note": payload.note,
        },
        request_id=getattr(request.state, "request_id", None),
    )

    # H9: tell the tenant what was decided, on the channel they used.
    notice = None
    if not result.get("still_paused") and result.get("ticket_id"):
        notice = await _notify_tenant_of_decision(payload.decision, result, actor)

    # Record the decision in the tenant's transcript (system line).
    if result.get("channel") and result.get("requester"):
        try:
            await conversation_repository.append_system_event(
                conversation_id_for(result["channel"], result["requester"]),
                f"Manager {verb} vendor {vendor_label} for ticket {result.get('ticket_id')}.",
                f"vendor_{verb}",
            )
        except Exception as e:
            logger.warning(f"[approvals] could not add decision to transcript: {e}")

    return MaintenanceDecisionResponse(
        decision=payload.decision,
        thread_id=payload.thread_id,
        ticket_id=result.get("ticket_id"),
        final_response=result.get("final_response"),
        still_paused=result.get("still_paused", False),
        tenant_notified=delivered(notice),
        tenant_notification_status=(notice or {}).get("status"),
    )


async def _notify_tenant_of_decision(decision: str, result: dict, actor: str) -> dict:
    """Approve -> 'vendor assigned' (or 'coordinator arranging' if the commit failed);
    reject -> 'coordinator arranging a technician'."""
    ticket_id = result["ticket_id"]
    ctx = await load_ticket_context(ticket_id)
    if decision == "approve":
        assigned = bool(ctx) and str(ctx.get("assignment_status") or "").upper() == "ASSIGNED"
        event = TICKET_ASSIGNED if assigned else NEEDS_MANUAL
        if assigned:
            await notify_vendor(ticket_id, actor=actor, ctx=ctx)
    else:
        event = VENDOR_REJECTED
    return await notify_tenant(event, ticket_id, channel=result.get("channel"),
                               contact=result.get("requester"), actor=actor, ctx=ctx)


@router.post("/renewals/{notification_id}/decision", response_model=RenewalDecisionResponse,
             summary="Approve, ask for more information on, or decline a renewal request")
async def decide_renewal(
    notification_id: int,
    payload: RenewalDecisionRequest,
    request: Request,
    user: AuthenticatedUser = Security(require_manager),
) -> RenewalDecisionResponse:
    try:
        result = await renewal_decisions.decide(
            notification_id, payload.decision, payload.note, _actor(user),
            request_id=getattr(request.state, "request_id", None))
    except renewal_decisions.NoteRequired as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    except renewal_decisions.RenewalNotPending:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail="This renewal request is no longer open. It may already have been decided.")
    except Exception as e:
        logger.error(f"[approvals] renewal decision on #{notification_id} failed: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to record the renewal decision: {e}")
    return RenewalDecisionResponse(**result)


@router.post("/escalations/{escalation_id}/decision", response_model=EscalationDecisionResponse,
             summary="Resolve or dismiss an escalation")
async def decide_escalation(
    escalation_id: int,
    payload: EscalationDecisionRequest,
    request: Request,
    user: AuthenticatedUser = Security(require_coordinator),
) -> EscalationDecisionResponse:
    new_status = "RESOLVED" if payload.decision == "resolve" else "CLOSED"
    actor = _actor(user)
    try:
        ok = await escalation_repository.update_escalation(
            escalation_id=escalation_id,
            updates={
                "status": new_status,
                "manager_action": payload.decision,
                "manager_notes": payload.note,
                # resolved_at is set by the repository when the status closes the escalation
            },
            actor=actor,
        )
    except Exception as e:
        logger.error(f"[approvals] updating escalation {escalation_id} failed: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to update escalation: {e}")
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Escalation not found")

    await audit_repository.create_audit_log(
        action="ESCALATION_DECISION",
        actor=actor,
        details=f"Escalation #{escalation_id} {'resolved' if payload.decision == 'resolve' else 'dismissed'}"
                + (f". Note: {payload.note}" if payload.note else ""),
        after_state={"escalation_id": escalation_id, "status": new_status, "note": payload.note},
        request_id=getattr(request.state, "request_id", None),
    )
    return EscalationDecisionResponse(escalation_id=escalation_id, decision=payload.decision, new_status=new_status)


@router.get("/audit", response_model=List[ApprovalAuditEntry], summary="Decisions made from the approvals queue")
async def approvals_audit(
    limit: int = Query(50, ge=1, le=200),
    user: AuthenticatedUser = Security(require_auth),
) -> List[ApprovalAuditEntry]:
    try:
        # audit_logs holds every API action; over-fetch and keep approval decisions.
        rows = await audit_repository.list_audit_logs(limit=500)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to read audit log: {e}")
    return [ApprovalAuditEntry(**{k: r.get(k) for k in ApprovalAuditEntry.model_fields})
            for r in rows if r.get("action") in AUDIT_ACTIONS][:limit]
