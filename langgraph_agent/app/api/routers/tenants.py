"""
Tenants Resource Router — Phase 4 API Layer & Phase 6 RBAC/Audit.
"""
import logging
from datetime import date
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, Query, status, Security, Request

from app.api.schemas import (
    TenantSummaryResponse,
    TenantDetailResponse,
    ManualHoldRequest,
    ManualHoldResponse,
    TenantCreateRequest,
    TenantUpdateRequest,
)
from app.api.auth import AuthenticatedUser, require_auth, require_manager, require_service_or_admin
from app.core_workflows.rent_reminder import ledger
from database.tenant_repository import tenant_repository
from database.audit_repository import audit_repository

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/tenants", tags=["Tenants"])


@router.get(
    "",
    response_model=List[TenantSummaryResponse],
    summary="List Tenants",
    description="Tenants with their rent from the rent ledger; overdue_only keeps those with unpaid rent due before ref_date (Requires Auth)."
)
async def list_tenants(
    ref_date: Optional[str] = Query(None, description="Reference date YYYY-MM-DD for overdue calculation"),
    overdue_only: bool = Query(True, description="Filter for tenants whose rent is unpaid and overdue"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    user: AuthenticatedUser = Security(require_auth)
) -> List[TenantSummaryResponse]:
    try:
        if overdue_only:
            cutoff = date.fromisoformat(ref_date) if ref_date else date.today()
            rent = await ledger.rent_summaries(overdue_before=cutoff)
            tenants = (await tenant_repository.get_tenants_by_ids(list(rent)))[offset:offset + limit] if rent else []
        else:
            tenants = await tenant_repository.list_tenants(limit=limit, offset=offset)
            rent = await ledger.rent_summaries([t["tenant_id"] for t in tenants]) if tenants else {}
        return [TenantSummaryResponse(**_summary(t, rent.get(t["tenant_id"]))) for t in tenants]
    except Exception as e:
        logger.error(f"Error querying tenants: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to query tenants: {str(e)}"
        )


def _iso(v) -> Optional[str]:
    return v.isoformat() if hasattr(v, "isoformat") else (str(v) if v else None)


async def _detail(t: Dict[str, Any]) -> TenantDetailResponse:
    r = (await ledger.rent_summaries([t["tenant_id"]])).get(t["tenant_id"])
    return TenantDetailResponse(
        **_summary(t, r),
        property_id=t.get("property_id"), unit_id=t.get("unit_id"), tenant_phone=t.get("tenant_phone"),
        phone_or_email=t.get("phone_or_email"), last_payment_date=_iso((r or {}).get("last_payment_at")),
        rent_escalated=bool((r or {}).get("escalated", False)),
        created_at=t.get("created_at"), updated_at=t.get("updated_at"))


def _summary(t: Dict[str, Any], r: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """A tenant row plus its rent from the ledger (Phase 5; no legacy rent columns)."""
    r = r or {}
    return {
        "tenant_id": t.get("tenant_id"),
        "tenant_name": t.get("tenant_name") or t.get("name"),
        "property_address": t.get("property_address"),
        "rent_due_date": _iso(r.get("oldest_due")),
        "rent_amount": float(r.get("balance") or 0.0),
        "currency": r.get("currency"),
        "payment_status": r.get("payment_status") or "no_charges",
        "manual_hold": bool(t.get("manual_hold", False)),
        "rent_on_hold": bool(r.get("hold", False)),
        "payment_claim_pending": bool(r.get("claim_pending", False)),
        "last_reminder_status": r.get("last_reminder") or "none",
        "last_reminder_at": _iso(r.get("last_reminder_at")),
    }


@router.get(
    "/{tenant_id}",
    response_model=TenantDetailResponse,
    summary="Get Tenant by ID",
    description="A tenant's profile and rent status from the rent ledger (Requires Auth)."
)
async def get_tenant(
    tenant_id: str,
    user: AuthenticatedUser = Security(require_auth)
) -> TenantDetailResponse:
    try:
        tenant = await tenant_repository.get_tenant_by_id(tenant_id)
        if not tenant:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tenant with ID '{tenant_id}' not found."
            )
        return await _detail(tenant)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching tenant {tenant_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch tenant: {str(e)}"
        )


@router.post(
    "",
    response_model=TenantDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Tenant",
    description="Creates a new tenant record."
)
async def create_tenant(
    payload: TenantCreateRequest,
    user: AuthenticatedUser = Security(require_manager)
) -> TenantDetailResponse:
    try:
        tenant_id = await tenant_repository.create_tenant(payload.model_dump(exclude_unset=True))
        tenant = await tenant_repository.get_tenant_by_id(tenant_id)
        return await _detail(tenant)
    except Exception as e:
        logger.error(f"Error creating tenant: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create tenant: {str(e)}"
        )


@router.patch(
    "/{tenant_id}",
    response_model=TenantDetailResponse,
    summary="Update Tenant",
    description="Updates specific fields of an existing tenant."
)
async def update_tenant(
    tenant_id: str,
    payload: TenantUpdateRequest,
    user: AuthenticatedUser = Security(require_manager)
) -> TenantDetailResponse:
    try:
        updates = payload.model_dump(exclude_unset=True)
        success = await tenant_repository.update_tenant(tenant_id, updates)
        if not success:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found")
            
        tenant = await tenant_repository.get_tenant_by_id(tenant_id)
        return await _detail(tenant)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating tenant {tenant_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update tenant: {str(e)}"
        )


@router.post(
    "/{tenant_id}/hold",
    response_model=ManualHoldResponse,
    summary="Toggle Manual Hold",
    description="Sets or clears manual hold override to suppress automated rent reminders (Admin/Service Only)."
)
async def set_tenant_manual_hold(
    tenant_id: str,
    payload: ManualHoldRequest,
    request: Request,
    user: AuthenticatedUser = Security(require_service_or_admin)
) -> ManualHoldResponse:
    try:
        tenant = await tenant_repository.get_tenant_by_id(tenant_id)
        if not tenant:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tenant with ID '{tenant_id}' not found."
            )

        old_hold = bool(tenant.get("manual_hold", False))
        await tenant_repository.set_manual_hold(tenant_id, payload.manual_hold)

        # Audit log creation
        request_id = getattr(request.state, "request_id", None)
        await audit_repository.create_audit_log(
            action="TENANT_MANUAL_HOLD_UPDATE",
            actor=f"{user.role}:{user.key_identifier}",
            details=f"Updated manual hold on tenant {tenant_id} from {old_hold} to {payload.manual_hold}",
            before_state={"tenant_id": tenant_id, "manual_hold": old_hold},
            after_state={"tenant_id": tenant_id, "manual_hold": payload.manual_hold},
            request_id=request_id
        )

        action_str = "enabled (reminders suppressed)" if payload.manual_hold else "disabled (reminders active)"
        return ManualHoldResponse(
            tenant_id=tenant_id,
            manual_hold=payload.manual_hold,
            message=f"Manual hold {action_str} for tenant {tenant_id}."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating manual hold for tenant {tenant_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update manual hold: {str(e)}"
        )
