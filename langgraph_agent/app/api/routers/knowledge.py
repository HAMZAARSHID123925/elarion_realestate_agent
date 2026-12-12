"""Knowledge base API (P6-5): each company's policy documents.

Reading is open to signed-in staff; uploading, replacing and deleting are
admin-only and audited (KNOWLEDGE_DOC_UPLOADED / _REPLACED / _DELETED).
Ingestion runs during the upload request: when the call returns, the document
is searchable by that company's tenants (and only theirs).

Files arrive as base64 in JSON, like every other dashboard call, so they go
through the same auth and the API's 2 MB request limit (documents up to 1.5 MB).
"""
import base64
import binascii
import logging
from typing import Any, Dict, Optional

import psycopg
from fastapi import APIRouter, HTTPException, Request, Security, status
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from app.api.auth import AuthenticatedUser, require_admin, require_auth
from app.knowledge import store

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/knowledge", tags=["Knowledge base"])


class UploadBody(BaseModel):
    company_id: str = Field(min_length=1, max_length=50)
    filename: str = Field(min_length=1, max_length=200)
    content_base64: str = Field(min_length=1)
    replace_doc_id: Optional[int] = None


def _actor(user: AuthenticatedUser) -> str:
    return f"{user.role}:{user.key_identifier}"


async def _audit(action: str, user: AuthenticatedUser, details: str, before=None, after=None, request=None):
    from database.audit_repository import audit_repository
    await audit_repository.create_audit_log(action=action, actor=_actor(user), details=details,
                                            before_state=before, after_state=after,
                                            request_id=getattr(getattr(request, "state", None), "request_id", None))


@router.get("/companies", summary="Companies and how many policy documents each has")
async def companies(user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    async with await psycopg.AsyncConnection.connect(store._url(), row_factory=dict_row) as conn:
        rows = await (await conn.execute(
            "SELECT c.company_id, c.name, c.currency, "
            "count(d.doc_id) FILTER (WHERE d.status = 'READY') AS documents, "
            "COALESCE(sum(d.chunk_count) FILTER (WHERE d.status = 'READY'), 0) AS chunks "
            "FROM companies c LEFT JOIN knowledge_documents d ON d.company_id = c.company_id "
            "GROUP BY c.company_id, c.name, c.currency ORDER BY c.company_id")).fetchall()
    return {"companies": [{**r, "namespace": store.namespace_for(r["company_id"])} for r in rows],
            "can_edit": user.role == "admin"}


@router.get("/documents", summary="A company's policy documents")
async def documents(company_id: str, user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    if not await store.company_exists(company_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Company {company_id} not found.")
    return {"company_id": company_id, "namespace": store.namespace_for(company_id),
            "documents": await store.list_documents(company_id), "can_edit": user.role == "admin"}


@router.get("/documents/{doc_id}", summary="One document with its text")
async def document(doc_id: int, user: AuthenticatedUser = Security(require_auth)) -> Dict[str, Any]:
    doc = await store.get_document(doc_id, with_content=True)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Document #{doc_id} not found.")
    return doc


@router.post("/documents", status_code=status.HTTP_201_CREATED, summary="Upload or replace a policy document")
async def upload(body: UploadBody, request: Request, user: AuthenticatedUser = Security(require_admin)) -> Dict[str, Any]:
    try:
        data = base64.b64decode(body.content_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="The file could not be decoded.")
    name = body.filename.lower()
    content_type = "application/pdf" if name.endswith(".pdf") else "text/plain"
    try:
        out = await store.ingest_document(body.company_id, body.filename, data, uploaded_by=_actor(user),
                                          content_type=content_type, replace_doc_id=body.replace_doc_id)
    except store.KnowledgeError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))
    except Exception as e:
        logger.error("[knowledge] ingestion failed: %s", e, exc_info=True)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                            detail=f"The document couldn't be processed right now ({type(e).__name__}). "
                                   "Nothing was changed for tenants; please try again.")
    doc, prev = out["document"], out["replaced"]
    action = "KNOWLEDGE_DOC_REPLACED" if prev else "KNOWLEDGE_DOC_UPLOADED"
    await _audit(action, user, f"{body.company_id}: {doc['title']} ({doc['filename']}), {doc['chunk_count']} chunks"
                 + (f", replaced version {prev['version']}" if prev else ""), before=prev, after=doc, request=request)
    return {"document": doc, "replaced": bool(prev)}


@router.delete("/documents/{doc_id}", summary="Delete a policy document")
async def delete(doc_id: int, company_id: str, request: Request,
                 user: AuthenticatedUser = Security(require_admin)) -> Dict[str, Any]:
    try:
        gone = await store.delete_document(company_id, doc_id)
    except Exception as e:
        logger.error("[knowledge] delete failed: %s", e, exc_info=True)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                            detail=f"The document couldn't be deleted right now ({type(e).__name__}).")
    if not gone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Document #{doc_id} not found for {company_id}.")
    await _audit("KNOWLEDGE_DOC_DELETED", user, f"{company_id}: {gone['title']} ({gone['filename']}) deleted",
                 before=gone, request=request)
    return {"deleted": gone}
