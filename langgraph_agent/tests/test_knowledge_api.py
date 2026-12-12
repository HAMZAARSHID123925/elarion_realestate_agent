"""P6-5: knowledge base API. Staff can read; only admins upload, replace and
delete, each audited; bad files are refused with a reason. Runs on the dev
branch in a throwaway company and namespace."""
import base64
import os
import sys
import uuid

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))  # database/ (audit)

import psycopg
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.routers import knowledge as kr
from app.knowledge import store

pytestmark = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


def client(role):
    from app.api.auth import AuthenticatedUser, require_admin, require_auth
    user = AuthenticatedUser(key_identifier=f"pytest-{role}", role=role)
    api = FastAPI()
    api.include_router(kr.router)
    api.dependency_overrides[require_auth] = lambda: user

    def admin_only():
        if role != "admin":
            raise HTTPException(status_code=403, detail="admin only")
        return user
    api.dependency_overrides[require_admin] = admin_only
    return TestClient(api)


def b64(text):
    return base64.b64encode(text.encode()).decode()


@pytest.fixture
def company():
    url = os.environ["DATABASE_URL"]
    cid = f"C-PYTEST-{uuid.uuid4().hex[:6].upper()}"
    with psycopg.connect(url) as c:
        c.execute("INSERT INTO companies (company_id, name, currency, timezone) VALUES (%s, 'Pytest Co', 'USD', 'UTC')",
                  (cid,))
    yield {"id": cid, "url": url}
    from app.core_workflows.faq.nodes.common import get_pinecone_index
    try:
        get_pinecone_index().delete(delete_all=True, namespace=store.namespace_for(cid))
    except Exception:
        pass
    with psycopg.connect(url) as c:
        c.execute("DELETE FROM audit_logs WHERE action LIKE 'KNOWLEDGE_DOC_%%' AND details LIKE %s", (f"{cid}:%",))
        c.execute("DELETE FROM knowledge_documents WHERE company_id = %s", (cid,))
        c.execute("DELETE FROM companies WHERE company_id = %s", (cid,))


def audits(url, cid):
    with psycopg.connect(url) as c:
        return [r[0] for r in c.execute("SELECT action FROM audit_logs WHERE details LIKE %s ORDER BY log_id",
                                        (f"{cid}:%",))]


def test_admin_upload_replace_delete_audited(company):
    admin, cid = client("admin"), company["id"]
    r = admin.post("/api/v1/knowledge/documents", json={"company_id": cid, "filename": "gym.txt",
                                                        "content_base64": b64("Gym Rules\n\nHours\nOpen 6 am to 11 pm.\n")})
    assert r.status_code == 201, r.text
    doc = r.json()["document"]
    assert doc["status"] == "READY" and doc["title"] == "Gym Rules" and r.json()["replaced"] is False
    listed = admin.get(f"/api/v1/knowledge/documents?company_id={cid}").json()
    assert listed["can_edit"] is True and [d["doc_id"] for d in listed["documents"]] == [doc["doc_id"]]
    assert listed["namespace"].endswith("-dev")
    r = admin.post("/api/v1/knowledge/documents", json={"company_id": cid, "filename": "gym-v2.txt",
                                                        "replace_doc_id": doc["doc_id"],
                                                        "content_base64": b64("Gym Rules\n\nHours\nOpen 24 hours.\n")})
    assert r.status_code == 201 and r.json()["replaced"] is True and r.json()["document"]["version"] == 2
    full = admin.get(f"/api/v1/knowledge/documents/{doc['doc_id']}").json()
    assert "24 hours" in full["content"] and full["filename"] == "gym-v2.txt"
    cos = admin.get("/api/v1/knowledge/companies").json()
    mine = next(c for c in cos["companies"] if c["company_id"] == cid)
    assert mine["documents"] == 1 and mine["namespace"] == store.namespace_for(cid)
    assert admin.delete(f"/api/v1/knowledge/documents/{doc['doc_id']}?company_id={cid}").status_code == 200
    assert admin.delete(f"/api/v1/knowledge/documents/{doc['doc_id']}?company_id={cid}").status_code == 404
    assert audits(company["url"], cid) == ["KNOWLEDGE_DOC_UPLOADED", "KNOWLEDGE_DOC_REPLACED", "KNOWLEDGE_DOC_DELETED"]


def test_bad_uploads_refused(company):
    admin, cid = client("admin"), company["id"]
    post = lambda **kw: admin.post("/api/v1/knowledge/documents", json={"company_id": cid, **kw})
    assert post(filename="a.docx", content_base64=b64("x" * 50)).status_code == 422
    assert post(filename="a.txt", content_base64="not base64!!").status_code == 422
    assert post(filename="a.txt", content_base64=b64("   ")).status_code == 422
    r = admin.post("/api/v1/knowledge/documents", json={"company_id": "C-NOPE", "filename": "a.txt",
                                                        "content_base64": b64("Some policy text that is long enough.")})
    assert r.status_code == 422 and "not found" in r.json()["detail"]
    assert audits(company["url"], cid) == []


def test_staff_can_read_but_not_change(company):
    staff, cid = client("staff"), company["id"]
    assert staff.get(f"/api/v1/knowledge/documents?company_id={cid}").json()["can_edit"] is False
    assert staff.get("/api/v1/knowledge/companies").json()["can_edit"] is False
    assert staff.post("/api/v1/knowledge/documents", json={"company_id": cid, "filename": "a.txt",
                                                           "content_base64": b64("Policy text long enough here.")}
                      ).status_code == 403
    assert staff.delete(f"/api/v1/knowledge/documents/1?company_id={cid}").status_code == 403
    assert staff.get("/api/v1/knowledge/documents?company_id=C-NOPE").status_code == 404
