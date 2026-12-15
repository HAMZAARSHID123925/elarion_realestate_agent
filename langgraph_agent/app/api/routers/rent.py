"""
Rent Router (Phase 5).

  POST /api/v1/rent/payments/{payment_id}/decision   confirm | reject a tenant's claim
  POST /api/v1/rent/charges/{charge_id}/mark-paid    staff record a payment
  POST /api/v1/rent/charges/{charge_id}/hold         pause / resume reminders on a charge
  GET  /api/v1/rent/settings                         companies: currency, reminder rules, payment methods
  PUT  /api/v1/rent/settings/{company_id}            change them (admin)
  GET  /api/v1/rent/overview                         the dashboard Rent page (P5-9)
"""
import json
import logging
from datetime import date
from typing import Any, Dict, List, Literal, Optional

import psycopg
from fastapi import APIRouter, HTTPException, Request, Security, status
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from app.api.auth import AuthenticatedUser, require_admin, require_auth, require_manager
from app.core_workflows.rent_reminder import decisions, ledger

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/rent", tags=["Rent"])


def _actor(user: AuthenticatedUser) -> str:
    return f"{user.role}:{user.key_identifier}"


def _err(e: Exception):
    if isinstance(e, decisions.NotFound):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    if isinstance(e, decisions.NotPending):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))
    if isinstance(e, decisions.RentDecisionError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    logger.error(f"[rent] decision failed: {e}", exc_info=True)
    raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to save: {e}")


class ClaimDecision(BaseModel):
    decision: Literal["confirm", "reject"]
    note: Optional[str] = Field(default=None, max_length=1000)
    amount: Optional[float] = Field(default=None, description="Amount actually received (confirm only)")


class MarkPaid(BaseModel):
    amount: Optional[float] = Field(default=None, description="Defaults to the charge's balance")
    method: Optional[str] = Field(default=None, max_length=100)
    reference: Optional[str] = Field(default=None, max_length=200)
    paid_on: Optional[date] = None
    note: Optional[str] = Field(default=None, max_length=1000)


class Hold(BaseModel):
    on_hold: bool
    reason: Optional[str] = Field(default=None, max_length=500)


@router.post("/payments/{payment_id}/decision", summary="Confirm or reject a tenant's payment claim")
async def decide_claim(payment_id: int, body: ClaimDecision, request: Request,
                       user: AuthenticatedUser = Security(require_manager)) -> Dict[str, Any]:
    try:
        return await decisions.decide_claim(payment_id, body.decision, _actor(user), note=body.note,
                                            amount=body.amount if body.decision == "confirm" else None,
                                            request_id=getattr(request.state, "request_id", None))
    except Exception as e:
        _err(e)


@router.post("/charges/{charge_id}/mark-paid", summary="Record a payment on a rent charge")
async def mark_paid(charge_id: int, body: MarkPaid, request: Request,
                    user: AuthenticatedUser = Security(require_manager)) -> Dict[str, Any]:
    try:
        return await decisions.mark_paid(charge_id, _actor(user), amount=body.amount, method=body.method,
                                         reference=body.reference, paid_on=body.paid_on, note=body.note,
                                         request_id=getattr(request.state, "request_id", None))
    except Exception as e:
        _err(e)


@router.post("/charges/{charge_id}/hold", summary="Pause or resume rent reminders on a charge")
async def hold(charge_id: int, body: Hold, request: Request,
               user: AuthenticatedUser = Security(require_manager)) -> Dict[str, Any]:
    try:
        return await decisions.set_hold(charge_id, body.on_hold, _actor(user), reason=body.reason,
                                        request_id=getattr(request.state, "request_id", None))
    except Exception as e:
        _err(e)


@router.get("/overview", summary="Rent at a glance: who owes what, claims, reminders, escalations")
async def get_overview(limit: int = 100, user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    from app import rent_overview
    try:
        out = await rent_overview.overview(limit=max(1, min(limit, 500)))
        # The page shows the rules and payment-method editors only to admins
        # (PUT /settings is admin-only either way).
        out["can_edit_settings"] = user.role == "admin"
        return out
    except Exception as e:
        logger.error(f"[rent] overview failed: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to read rent: {e}")


# ── Settings per company ────────────────────────────────────────────────────

RULE_LIMITS = {"reminder_days_before": (0, 30), "grace_period_days": (0, 30), "followup_every_days": (1, 30),
               "max_followups": (0, 20), "escalate_after_days": (1, 90), "due_day": (1, 31)}


class PaymentMethod(BaseModel):
    method: str = Field(min_length=1, max_length=60)
    details: Optional[str] = Field(default=None, max_length=300)


class RentSettings(BaseModel):
    currency: Optional[str] = Field(default=None, min_length=3, max_length=3)
    timezone: Optional[str] = None
    rules: Optional[Dict[str, Any]] = None
    payment_methods: Optional[List[PaymentMethod]] = None


def validate_rules(rules: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k, v in rules.items():
        if k == "remind_on_due_date":
            out[k] = bool(v)
        elif k == "ledger_start_date":
            out[k] = date.fromisoformat(str(v)).isoformat() if v else None
        elif k in RULE_LIMITS:
            if v is None and k == "due_day":
                out[k] = None
                continue
            lo, hi = RULE_LIMITS[k]
            if not isinstance(v, int) or isinstance(v, bool) or not lo <= v <= hi:
                raise ValueError(f"{k} must be a whole number from {lo} to {hi}")
            out[k] = v
        else:
            raise ValueError(f"unknown rule {k!r}")
    return out


async def list_settings() -> List[Dict[str, Any]]:
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute("SELECT company_id, name, currency, timezone, rent_settings, payment_methods, updated_at "
                              "FROM companies ORDER BY company_id")
            rows = await cur.fetchall()
    for r in rows:
        r["rent_settings"] = ledger._jsonish(r["rent_settings"], {})
        r["rules"] = ledger.rules_for(r["rent_settings"])
        r["payment_methods"] = ledger._jsonish(r["payment_methods"], [])
    return rows


@router.get("/settings", summary="Rent currency, reminder rules and payment methods per company")
async def get_settings(user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    return {"companies": await list_settings(), "defaults": ledger.DEFAULT_RULES}


@router.put("/settings/{company_id}", summary="Change a company's rent settings (admin)")
async def put_settings(company_id: str, body: RentSettings, request: Request,
                       user: AuthenticatedUser = Security(require_admin)) -> Dict[str, Any]:
    try:
        rules = validate_rules(body.rules or {})
        if body.timezone:
            from zoneinfo import ZoneInfo
            ZoneInfo(body.timezone)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    before = next((r for r in await list_settings() if r["company_id"] == company_id), None)
    if not before:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Company {company_id} not found.")
    methods = [m.model_dump() for m in body.payment_methods] if body.payment_methods is not None else None
    if methods is not None:
        names = [m["method"].strip().lower() for m in methods]
        if not all(names):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                                detail="Every payment method needs a name.")
        if len(names) != len(set(names)):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                                detail="Each payment method can be listed only once.")
        if len(methods) > 10:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="At most 10 payment methods.")
        methods = [{"method": m["method"].strip(), "details": (m.get("details") or "").strip() or None} for m in methods]
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        await conn.execute(
            "UPDATE companies SET currency = COALESCE(%s, currency), timezone = COALESCE(%s, timezone), "
            "rent_settings = rent_settings || %s::jsonb, payment_methods = COALESCE(%s::jsonb, payment_methods), "
            "updated_at = now() WHERE company_id = %s",
            (body.currency.upper() if body.currency else None, body.timezone, json.dumps(rules),
             json.dumps(methods) if methods is not None else None, company_id))
        await conn.commit()
    after = next(r for r in await list_settings() if r["company_id"] == company_id)
    keys = ("currency", "timezone", "rules", "payment_methods")
    changed = [k for k in keys if json.dumps(before.get(k), default=str) != json.dumps(after.get(k), default=str)]
    from database.audit_repository import audit_repository
    await audit_repository.create_audit_log(
        action="RENT_SETTINGS_CHANGED", actor=_actor(user),
        details=f"Rent settings for {company_id}: {', '.join(changed).replace('_', ' ') or 'no change'}",
        before_state={k: before.get(k) for k in keys}, after_state={k: after.get(k) for k in keys},
        request_id=getattr(request.state, "request_id", None))
    return after
