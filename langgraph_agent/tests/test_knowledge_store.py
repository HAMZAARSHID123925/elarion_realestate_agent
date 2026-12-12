"""P6-2: per-company knowledge namespaces, text extraction and chunking, and a
dev round trip (ingest, search, replace, isolation, delete) against the real
embedding model and Pinecone index, in a throwaway company and namespace."""
import asyncio
import os
import time
import uuid

import psycopg
import pytest

from app.knowledge import store


def tiny_pdf(text: str) -> bytes:
    content = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
            b"/Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offs = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs)
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, xref)


def test_namespace_per_company_with_dev_suffix(monkeypatch):
    monkeypatch.delenv("ELARION_TEST_BRANCH_GUARD", raising=False)
    monkeypatch.setenv("PINECONE_NAMESPACE_SUFFIX", "-dev")
    assert store.namespace_for("C-DEMO-US") == "kb-c-demo-us-dev"
    assert store.namespace_for("C-DEFAULT") == "kb-c-default-dev"
    monkeypatch.setenv("PINECONE_NAMESPACE_SUFFIX", "")
    assert store.namespace_for("C-DEMO-US") == "kb-c-demo-us"
    monkeypatch.delenv("PINECONE_NAMESPACE_SUFFIX")
    monkeypatch.setenv("PINECONE_NAMESPACE", "policy-docs-dev")
    assert store.namespace_for("C-DEMO-US") == "kb-c-demo-us-dev"   # legacy dev setting still means dev


def test_dev_guard_refuses_production_namespace(monkeypatch):
    monkeypatch.setenv("ELARION_TEST_BRANCH_GUARD", "1")
    monkeypatch.setenv("PINECONE_NAMESPACE_SUFFIX", "")
    with pytest.raises(RuntimeError):
        store.namespace_for("C-DEMO-US")


def test_extract_text_txt_pdf_and_refusals():
    assert "late fee" in store.extract_text("Rent.TXT", "﻿Rent policy\nA late fee of $50 applies.".encode())
    assert "Guests may stay" in store.extract_text("g.pdf", tiny_pdf("Guests may stay up to 14 nights per visit."))
    for name, data, msg in [("a.docx", b"x" * 50, ".txt or .pdf"), ("a.txt", b"", "empty"),
                            ("a.txt", b"   \n  ", "No readable text"),
                            ("a.txt", b"x" * (store.MAX_UPLOAD_BYTES + 1), "1.5 MB"),
                            ("a.pdf", b"not a pdf at all, really not", "could not be read")]:
        with pytest.raises(store.KnowledgeError, match=msg):
            store.extract_text(name, data)


def test_chunks_carry_their_section():
    text = ("SAMPLE Pet Policy\n\n1. Allowed pets\nCats and dogs under 50 lb are allowed.\n\n"
            "2. Fees\nA one-time pet fee of $300 applies.\nMonthly pet rent is $35.\n")
    chunks = store.chunk_text(text)
    assert [c["section"] for c in chunks] == ["1. Allowed pets", "2. Fees"]
    assert chunks[1]["text"] == "A one-time pet fee of $300 applies. Monthly pet rent is $35."
    assert store.title_from("pets.txt", text) == "SAMPLE Pet Policy"
    long = "Heading\n" + " ".join(f"w{i}" for i in range(500))
    parts = store.chunk_text(long)
    assert len(parts) == 3 and parts[1]["text"].split()[0] == f"w{store.CHUNK_WORDS - store.CHUNK_OVERLAP}"


dev = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1", reason="needs the Neon dev branch")


@dev
def test_tenant_company_lookup():
    async def go():
        assert await store.company_for_tenant("T-TEST-01") == "C-DEFAULT"
        assert await store.company_for_tenant("T-100") == "C-DEMO-US"
        assert await store.resolve_company({"status": "known", "user_id": "T-100"}) == "C-DEMO-US"
        assert await store.resolve_company({"status": "unknown", "user_id": "+15550000"}) == store.default_company_id()
        # an unknown sender cannot pick a company by claiming one in a message; only server-set metadata counts
        assert await store.resolve_company({"status": "unknown"}, {"company_id": "C-DEMO-US"}) == "C-DEMO-US"
    asyncio.run(go())


async def _wait_for(company, query, pred, tries=20):
    for _ in range(tries):
        hits = await store.search(company, query)
        if pred(hits):
            return hits
        await asyncio.sleep(1.5)
    return hits


@dev
def test_ingest_search_replace_isolate_delete():
    url = os.environ["DATABASE_URL"]
    tag = uuid.uuid4().hex[:6].upper()
    a, b = f"C-PYTEST-{tag}A", f"C-PYTEST-{tag}B"
    with psycopg.connect(url) as c:
        for cid in (a, b):
            c.execute("INSERT INTO companies (company_id, name, currency, timezone) VALUES (%s, 'Pytest', 'USD', 'UTC')",
                      (cid,))

    async def go():
        v1 = b"Pool Rules\n\nPool hours\nThe rooftop pool opens at 7 am and closes at 10 pm every day.\n"
        out = await store.ingest_document(a, "pool.txt", v1, uploaded_by="pytest")
        doc = out["document"]
        assert doc["status"] == "READY" and doc["chunk_count"] == 1 and doc["namespace"] == f"kb-{a.lower()}-dev"
        hits = await _wait_for(a, "When does the pool close?", lambda h: bool(h))
        assert hits and "10 pm" in hits[0]["text"] and hits[0]["source"] == "Pool Rules"
        assert hits[0]["section"] == "Pool hours"
        assert await store.search(b, "When does the pool close?") == []          # other company sees nothing
        v2 = b"Pool Rules\n\nPool hours\nThe rooftop pool opens at 8 am and closes at 9 pm every day.\n"
        out2 = await store.ingest_document(a, "POOL.txt", v2, uploaded_by="pytest")  # same name -> replace
        assert out2["replaced"]["version"] == 1 and out2["document"]["version"] == 2
        assert out2["document"]["doc_id"] == doc["doc_id"]
        hits = await _wait_for(a, "When does the pool close?", lambda h: h and "9 pm" in h[0]["text"])
        assert all("10 pm" not in h["text"] for h in hits)
        gone = await store.delete_document(a, doc["doc_id"])
        assert gone["doc_id"] == doc["doc_id"]
        assert await store.search(a, "When does the pool close?") == []
        assert await store.delete_document(a, doc["doc_id"]) is None
        with pytest.raises(store.KnowledgeError):
            await store.ingest_document("C-NOPE", "x.txt", v1, uploaded_by="pytest")
    try:
        asyncio.run(go())
    finally:  # the database rows are removed even if Pinecone can't be reached
        try:
            from app.core_workflows.faq.nodes.common import get_pinecone_index
            idx = get_pinecone_index()
            for cid in (a, b):
                try:
                    idx.delete(delete_all=True, namespace=store.namespace_for(cid))
                except Exception:
                    pass
        except Exception:
            pass
        with psycopg.connect(url) as c:
            c.execute("DELETE FROM knowledge_documents WHERE company_id IN (%s, %s)", (a, b))
            c.execute("DELETE FROM companies WHERE company_id IN (%s, %s)", (a, b))
