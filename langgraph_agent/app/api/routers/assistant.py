"""P11-3: the assistant persona per company (name + tone), for the Settings page.

  GET /api/v1/assistant/persona               every company's assistant name and tone (any logged-in role)
  PUT /api/v1/assistant/persona/{company_id}  change them (admin only, audited)
"""
import logging
from typing import Any, Dict, List, Optional

import psycopg
from fastapi import APIRouter, HTTPException, Request, Security, status
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from app import persona
from app.api.auth import AuthenticatedUser, require_admin, require_auth
from app.core_workflows.rent_reminder import ledger

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/assistant", tags=["Assistant"])

NOT_MIGRATED = "The assistant settings need database migration 019 first."


class PersonaUpdate(BaseModel):
    assistant_name: Optional[str] = Field(None, max_length=30, description="e.g. Ava; empty for no name")
    assistant_tone: str = Field(persona.DEFAULT_TONE, description="warm | professional | friendly | calm")


async def _rows() -> List[Dict[str, Any]]:
    async with await psycopg.AsyncConnection.connect(ledger._url(), row_factory=dict_row) as conn:
        try:
            cur = await conn.execute("SELECT company_id, name, assistant_name, assistant_tone FROM companies "
                                     "ORDER BY company_id")
        except psycopg.errors.UndefinedColumn:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=NOT_MIGRATED)
        return await cur.fetchall()


@router.get("/persona", summary="The assistant's name and tone per company")
async def get_personas(user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    rows = await _rows()
    for r in rows:
        r["greeting_preview"] = persona.greeting({**r, "company_name": r["name"]}, "Sarah")
    return {"companies": rows, "tones": [{"value": k, "description": v} for k, v in persona.TONES.items()]}


@router.put("/persona/{company_id}", summary="Change a company's assistant name and tone (admin)")
async def put_persona(company_id: str, body: PersonaUpdate, request: Request,
                      user: AuthenticatedUser = Security(require_admin)) -> Dict[str, Any]:
    try:
        name = persona.clean_name(body.assistant_name)
        tone = persona.clean_tone(body.assistant_tone)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    before = next((r for r in await _rows() if r["company_id"] == company_id), None)
    if not before:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Company {company_id} not found.")
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        await conn.execute("UPDATE companies SET assistant_name = %s, assistant_tone = %s, updated_at = now() "
                           "WHERE company_id = %s", (name, tone, company_id))
        await conn.commit()
    persona.forget(company_id)
    after = {**before, "assistant_name": name, "assistant_tone": tone}
    from database.audit_repository import audit_repository
    await audit_repository.create_audit_log(
        action="ASSISTANT_PERSONA_CHANGED", actor=f"{user.role}:{user.key_identifier}",
        details=f"Assistant for {company_id}: {name or '(no name)'}, {tone}",
        before_state={k: before.get(k) for k in ("assistant_name", "assistant_tone")},
        after_state={"assistant_name": name, "assistant_tone": tone},
        request_id=getattr(request.state, "request_id", None))
    after["greeting_preview"] = persona.greeting({**after, "company_name": after["name"]}, "Sarah")
    return after
