"""
Workflow Triggers and Execution Router — Phase 4 API Layer & Phase 6 RBAC/Audit.
"""
import asyncio
import logging
from typing import Optional
from fastapi import APIRouter, HTTPException, Query, status, Security, Request

from app.api.schemas import (
    RentReminderRunResponse,
    RentReminderEvaluateRequest,
    RentReminderEvaluateResponse,
    LeaseExpiryScanResponse,
    RenewalReminderScanResponse,
)
from app.api.auth import require_service_or_admin, AuthenticatedUser
from datetime import date
from app.core_workflows.rent_reminder import ledger, rules
from app.core_workflows.rent_reminder.service import run_rent_scan
from app.core_workflows.rent_renewal.lease_expiry.scheduler_entry import run_lease_expiry_scan
from app.core_workflows.rent_renewal.renewal_reminder.service import run_renewal_reminder_dispatch
from database.audit_repository import audit_repository

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/workflows", tags=["Workflows"])


@router.post(
    "/rent-reminder/run",
    response_model=RentReminderRunResponse,
    summary="Trigger Daily Rent Reminder Scan",
    description="Executes automated batch scan of overdue rent records (Admin/Service Only)."
)
async def trigger_rent_reminder_batch(
    request: Request,
    current_date: Optional[str] = Query(None, description="Reference date YYYY-MM-DD (defaults to today)"),
    user: AuthenticatedUser = Security(require_service_or_admin)
) -> RentReminderRunResponse:
    request_id = getattr(request.state, "request_id", None)
    try:
        summary = await run_rent_scan(today=date.fromisoformat(current_date) if current_date else None)
        await audit_repository.create_audit_log(
            action="WORKFLOW_TRIGGER_RENT_REMINDER",
            actor=f"{user.role}:{user.key_identifier}",
            details=(f"Triggered rent scan. Open charges: {summary['open_charges']}, reminders: "
                     f"{summary['pre_due'] + summary['due']}, follow-ups: {summary['followups']}, "
                     f"escalated: {summary['escalated']}, not sent: {summary['not_sent']}"),
            after_state={k: v for k, v in summary.items() if k != "details"},
            request_id=request_id,
        )
        return RentReminderRunResponse(
            status="completed",
            records_scanned=summary["open_charges"],
            reminders_sent=summary["pre_due"] + summary["due"],
            followups_sent=summary["followups"],
            escalated=summary["escalated"],
            skipped=summary["nothing_to_do"] + summary["not_sent"],
            errors=[d["error"] for d in summary["details"] if d.get("error")],
        )
    except Exception as e:
        logger.error(f"Error running rent scan: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to run the rent scan: {e}")


@router.post(
    "/rent-reminder/evaluate",
    response_model=RentReminderEvaluateResponse,
    summary="Preview the rent rules for one tenant (dry run)",
    description="Shows what the daily rent scan would do for this tenant's open charges. Sends nothing (Admin/Service Only)."
)
async def evaluate_single_tenant_reminder(
    payload: RentReminderEvaluateRequest,
    request: Request,
    user: AuthenticatedUser = Security(require_service_or_admin)
) -> RentReminderEvaluateResponse:
    try:
        account = await ledger.tenant_account(payload.tenant_id)
        if not account:
            return RentReminderEvaluateResponse(tenant_id=payload.tenant_id, action="NONE", last_reminder_status="none",
                                                days_overdue=0, rent_amount=0.0, logs=[], error="no active lease")
        today = date.fromisoformat(payload.current_date) if payload.current_date else ledger.local_today(
            account["lease"].get("company_timezone"))
        decisions = [(c, rules.decide(c, today)) for c in account["open_charges"]]
        first = decisions[0] if decisions else None
        return RentReminderEvaluateResponse(
            tenant_id=payload.tenant_id,
            action=first[1].action if first else "NONE",
            last_reminder_status=first[0]["status"] if first else "none",
            days_overdue=first[1].days_overdue if first else 0,
            rent_amount=float(account["balance"]),
            logs=[f"charge {c['charge_id']} due {c['due_date']}: {d.action} ({d.reason})" for c, d in decisions],
        )
    except Exception as e:
        logger.error(f"Error evaluating tenant {payload.tenant_id}: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to evaluate rent reminder for tenant: {e}")


@router.post(
    "/lease-expiry/scan",
    response_model=LeaseExpiryScanResponse,
    summary="Trigger Lease Expiry Scan",
    description="Executes daily proactive scan for leases approaching expiry windows (Admin/Service Only)."
)
async def trigger_lease_expiry_scan(
    request: Request,
    user: AuthenticatedUser = Security(require_service_or_admin)
) -> LeaseExpiryScanResponse:
    request_id = getattr(request.state, "request_id", None)
    try:
        summary = await run_lease_expiry_scan(trigger_type="manual_api")
        if summary.get("status") == "FAILED":
            raise RuntimeError(summary.get("error", "Unknown error in lease expiry scan"))

        await audit_repository.create_audit_log(
            action="WORKFLOW_TRIGGER_LEASE_EXPIRY_SCAN",
            actor=f"{user.role}:{user.key_identifier}",
            details=f"Triggered lease expiry scan. Scanned: {summary.get('leases_scanned', 0)}, Events: {summary.get('events_created', 0)}",
            after_state=summary,
            request_id=request_id
        )

        return LeaseExpiryScanResponse(
            status="completed",
            scanned=summary.get("leases_scanned", 0),
            events_created=summary.get("events_created", 0),
            run_id=str(summary.get("run_id", "run-api"))
        )
    except Exception as e:
        logger.error(f"Error running lease expiry scan: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to execute lease expiry scan: {str(e)}"
        )


@router.post(
    "/renewal-reminder/scan",
    response_model=RenewalReminderScanResponse,
    summary="Trigger Renewal Reminder Scan",
    description="Executes daily proactive dispatch of renewal reminders (Admin/Service Only)."
)
async def trigger_renewal_reminder_scan(
    request: Request,
    user: AuthenticatedUser = Security(require_service_or_admin)
) -> RenewalReminderScanResponse:
    request_id = getattr(request.state, "request_id", None)
    try:
        summary = await run_renewal_reminder_dispatch()
        if summary.get("status") == "FAILED":
            raise RuntimeError(summary.get("error", "Unknown error in renewal reminder scan"))

        await audit_repository.create_audit_log(
            action="WORKFLOW_TRIGGER_RENEWAL_REMINDER_SCAN",
            actor=f"{user.role}:{user.key_identifier}",
            details=f"Triggered renewal reminder scan. Scanned: {summary.get('events_scanned', 0)}, Sent: {summary.get('reminders_sent', 0)}",
            after_state=summary,
            request_id=request_id
        )

        return RenewalReminderScanResponse(
            status="completed",
            scanned=summary.get("events_scanned") if summary.get("events_scanned") is not None else summary.get("pending_events_scanned", 0),
            reminders_sent=summary.get("reminders_sent", 0),
            run_id=str(summary.get("run_id", "run-api"))
        )
    except Exception as e:
        logger.error(f"Error running renewal reminder scan: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to execute renewal reminder scan: {str(e)}"
        )
