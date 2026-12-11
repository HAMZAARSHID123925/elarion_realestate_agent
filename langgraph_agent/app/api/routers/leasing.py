"""
Leasing Router (P4-9): GET /api/v1/leasing/overview for the dashboard Leasing
page -- expiring leases, reminders sent, tenant answers, manager decisions.
"""
import logging
from typing import Any, Dict

from fastapi import APIRouter, HTTPException, Query, Security, status

from app.api.auth import AuthenticatedUser, require_auth
from app import leasing_overview

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/leasing", tags=["Leasing"])


@router.get("/overview", summary="Lease renewals at a glance")
async def get_overview(limit: int = Query(50, ge=1, le=200),
                       user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    try:
        return await leasing_overview.overview(limit=limit)
    except Exception as e:
        logger.error(f"[leasing] overview failed: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                            detail=f"Failed to read lease renewals: {e}")
