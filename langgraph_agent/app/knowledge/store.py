"""Per-company knowledge base (P6-2).

Every company has its own Pinecone namespace, ``kb-<company id>``; on the dev
branch the namespace carries the ``-dev`` suffix (PINECONE_NAMESPACE_SUFFIX in
.env.test), so dev and production never share vectors even though they share
one index. A tenant's question is searched only in their own company's
namespace.

Documents live in ``knowledge_documents`` (migration 017). Vector ids are
``doc<id>-v<version>-<n>``: a replacement is written under the next version
and the old version's vectors are deleted only after the new ones are in, so a
failed replacement leaves the old document answering.
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import logging
import os
import re
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

logger = logging.getLogger(__name__)

DEFAULT_COMPANY_ID = "C-DEFAULT"
MAX_UPLOAD_BYTES = 1_500_000  # fits the API's 2 MB request limit once base64-encoded
MAX_TEXT_CHARS = 300_000
ALLOWED_SUFFIXES = (".txt", ".pdf")
CHUNK_WORDS = 220
CHUNK_OVERLAP = 40
EMBED_BATCH = 50


class KnowledgeError(ValueError):
    """A problem the person uploading can fix (bad file, empty text, unknown company)."""


# --- names -----------------------------------------------------------------

def namespace_suffix() -> str:
    explicit = os.getenv("PINECONE_NAMESPACE_SUFFIX")
    if explicit is not None:
        return explicit.strip().strip('"')
    legacy = (os.getenv("PINECONE_NAMESPACE") or "").strip().strip('"')
    return "-dev" if legacy.endswith("-dev") else ""


def namespace_for(company_id: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (company_id or "").lower()).strip("-")
    if not slug:
        raise KnowledgeError("A company is needed for the knowledge base.")
    ns = f"kb-{slug}{namespace_suffix()}"
    if os.getenv("ELARION_TEST_BRANCH_GUARD") == "1" and not ns.endswith("-dev"):
        raise RuntimeError(f"Refusing non-dev namespace {ns!r} while running against the dev branch")
    return ns


def default_company_id() -> str:
    return (os.getenv("DEFAULT_COMPANY_ID") or DEFAULT_COMPANY_ID).strip()


def _url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


async def _connect():
    return await psycopg.AsyncConnection.connect(_url(), row_factory=dict_row)


# --- which company is asking ----------------------------------------------

async def company_for_tenant(tenant_id: Optional[str], property_id: Optional[str] = None) -> Optional[str]:
    """The tenant's company: their active lease's property, else the property on file."""
    if not tenant_id and not property_id:
        return None
    async with await _connect() as conn:
        if tenant_id:
            row = await (await conn.execute(
                "SELECT p.company_id FROM leases l JOIN properties p ON p.property_id = l.property_id "
                "WHERE l.tenant_id = %s AND p.company_id IS NOT NULL "
                "ORDER BY (lower(l.status) = 'active') DESC, l.lease_end_date DESC NULLS LAST LIMIT 1",
                (tenant_id,))).fetchone()
            if row:
                return row["company_id"]
        if property_id:
            row = await (await conn.execute("SELECT company_id FROM properties WHERE property_id = %s",
                                            (property_id,))).fetchone()
            if row and row["company_id"]:
                return row["company_id"]
    return None


async def resolve_company(profile: Optional[Dict[str, Any]], channel_metadata: Optional[Dict[str, Any]] = None) -> str:
    """Known tenant -> their company. Otherwise the company the channel belongs to
    (set server-side, e.g. by the dashboard), else DEFAULT_COMPANY_ID."""
    profile = profile or {}
    if profile.get("status") == "known":
        try:
            found = await company_for_tenant(profile.get("user_id"), profile.get("property_id"))
            if found:
                return found
        except Exception as e:  # never let a lookup error pick another company's answers
            logger.error("company lookup failed for %s: %s", profile.get("user_id"), e)
            raise
    meta_company = (channel_metadata or {}).get("company_id")
    return meta_company or default_company_id()


async def company_exists(company_id: str) -> bool:
    async with await _connect() as conn:
        return bool(await (await conn.execute("SELECT 1 FROM companies WHERE company_id = %s",
                                              (company_id,))).fetchone())


async def company_name(company_id: str) -> Optional[str]:
    async with await _connect() as conn:
        row = await (await conn.execute("SELECT name FROM companies WHERE company_id = %s", (company_id,))).fetchone()
        return row["name"] if row else None


# --- text ------------------------------------------------------------------

def extract_text(filename: str, data: bytes) -> str:
    name = (filename or "").lower()
    if not name.endswith(ALLOWED_SUFFIXES):
        raise KnowledgeError("Upload a .txt or .pdf file.")
    if not data:
        raise KnowledgeError("The file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise KnowledgeError("The file is larger than 1.5 MB. Split it into smaller documents.")
    if name.endswith(".txt"):
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("latin-1")
    else:
        from pypdf import PdfReader
        try:
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join((page.extract_text() or "") for page in reader.pages)
        except Exception as e:
            raise KnowledgeError(f"The PDF could not be read ({type(e).__name__}).")
    text = text.replace("\r\n", "\n").replace("\x00", "")
    if len(re.sub(r"\s+", "", text)) < 20:
        raise KnowledgeError("No readable text was found in the file. Scanned PDFs (images) are not supported.")
    if len(text) > MAX_TEXT_CHARS:
        raise KnowledgeError("The document is too long (over 300,000 characters). Split it into smaller files.")
    return text


_HEADER = re.compile(r"^\s*(#{1,6}\s+.+|\d{1,2}(\.\d{1,2})*[.)]?\s+[A-Z][^.!?]{1,70}|[A-Z][A-Z0-9 /&,'()-]{2,70}:?)\s*$")


def title_from(filename: str, text: str) -> str:
    for line in text.splitlines():
        s = line.strip().strip("#").strip()
        if s:
            return s[:120]
    return os.path.splitext(os.path.basename(filename))[0].replace("_", " ").replace("-", " ").strip()[:120]


def _is_heading(line: str, next_line: Optional[str]) -> bool:
    if len(line) > 80 or line.endswith((".", ",", ";", ":", "?", "!")) and not _HEADER.match(line):
        return False
    if _HEADER.match(line) and not line.endswith((".", ",", ";")):
        return True
    # a short title-case line followed by more text, e.g. "Pool hours"
    words = line.split()
    return (next_line is not None and 1 <= len(words) <= 7 and line[0].isupper()
            and not re.search(r"[$\d%@]", line) and not line.endswith((".", ",", ";", ":", "?", "!")))


def chunk_text(text: str) -> List[Dict[str, Optional[str]]]:
    """Section-aware chunks: each carries the nearest heading above it, so the
    answer can name the section. The first line is the document's title (it is
    added to every chunk's embedding, not repeated as text). Long sections are
    split into overlapping word windows."""
    sections: List[tuple] = []
    current, buf = None, []
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    if lines:
        lines = lines[1:] if len(lines) > 1 else lines
    for i, s in enumerate(lines):
        nxt = lines[i + 1] if i + 1 < len(lines) else None
        if _is_heading(s, nxt):
            if buf:
                sections.append((current, " ".join(buf)))
                buf = []
            current = s.strip("#: ").strip()
        else:
            buf.append(s)
    if buf:
        sections.append((current, " ".join(buf)))
    chunks: List[Dict[str, Optional[str]]] = []
    for section, body in sections:
        words = body.split()
        start = 0
        while start < len(words):
            piece = words[start:start + CHUNK_WORDS]
            chunks.append({"section": section, "text": " ".join(piece)})
            if start + CHUNK_WORDS >= len(words):
                break
            start += CHUNK_WORDS - CHUNK_OVERLAP
    return chunks


# --- vectors -----------------------------------------------------------------

def _index():
    from app.core_workflows.faq.nodes.common import get_pinecone_index
    return get_pinecone_index()


def _embedder():
    from app.core_workflows.faq.nodes.common import get_embedding_client
    return get_embedding_client()


async def embed_texts(texts: List[str]) -> List[List[float]]:
    from app.core_workflows.faq.nodes.common import GEMINI_EMBEDDING_DIMENSION
    emb = _embedder()
    out: List[List[float]] = []
    for i in range(0, len(texts), EMBED_BATCH):
        batch = texts[i:i + EMBED_BATCH]
        out.extend(await emb.aembed_documents(batch, output_dimensionality=GEMINI_EMBEDDING_DIMENSION))
    return out


async def embed_query(text: str) -> List[float]:
    from app.core_workflows.faq.nodes.common import GEMINI_EMBEDDING_DIMENSION
    return await _embedder().aembed_query(text, output_dimensionality=GEMINI_EMBEDDING_DIMENSION)


def vector_ids(doc_id: int, version: int, count: int) -> List[str]:
    return [f"doc{doc_id}-v{version}-{n}" for n in range(count)]


async def _delete_vectors(namespace: str, ids: List[str]) -> None:
    if not ids:
        return
    index = await asyncio.to_thread(_index)
    for i in range(0, len(ids), 500):
        await asyncio.to_thread(index.delete, ids=ids[i:i + 500], namespace=namespace)


# --- documents ---------------------------------------------------------------

def _public(row: Dict[str, Any]) -> Dict[str, Any]:
    return {k: row.get(k) for k in ("doc_id", "company_id", "title", "filename", "content_type", "size_bytes",
                                    "namespace", "version", "chunk_count", "status", "error", "uploaded_by",
                                    "created_at", "updated_at")}


async def list_documents(company_id: str) -> List[Dict[str, Any]]:
    async with await _connect() as conn:
        rows = await (await conn.execute(
            "SELECT * FROM knowledge_documents WHERE company_id = %s ORDER BY lower(title), doc_id",
            (company_id,))).fetchall()
    return [_public(r) for r in rows]


async def get_document(doc_id: int, with_content: bool = False) -> Optional[Dict[str, Any]]:
    async with await _connect() as conn:
        row = await (await conn.execute("SELECT * FROM knowledge_documents WHERE doc_id = %s", (doc_id,))).fetchone()
    if not row:
        return None
    out = _public(row)
    if with_content:
        out["content"] = row.get("content")
    return out


async def ingest_document(company_id: str, filename: str, data: bytes, *, uploaded_by: str,
                          content_type: Optional[str] = None, replace_doc_id: Optional[int] = None) -> Dict[str, Any]:
    """Add a document, or replace one (same file name, or replace_doc_id).
    Returns {"document": ..., "replaced": previous row or None}."""
    filename = os.path.basename(filename or "").strip()
    if not filename:
        raise KnowledgeError("The file needs a name.")
    if not await company_exists(company_id):
        raise KnowledgeError(f"Company {company_id} not found.")
    text = extract_text(filename, data)
    chunks = chunk_text(text)
    if not chunks:
        raise KnowledgeError("No readable text was found in the file.")
    title = title_from(filename, text)
    namespace = namespace_for(company_id)
    digest = hashlib.sha256(data).hexdigest()

    async with await _connect() as conn:
        if replace_doc_id is not None:
            prev = await (await conn.execute("SELECT * FROM knowledge_documents WHERE doc_id = %s AND company_id = %s",
                                             (replace_doc_id, company_id))).fetchone()
            if not prev:
                raise KnowledgeError(f"Document #{replace_doc_id} not found for {company_id}.")
            clash = await (await conn.execute(
                "SELECT doc_id FROM knowledge_documents WHERE company_id = %s AND lower(filename) = lower(%s) "
                "AND doc_id <> %s", (company_id, filename, replace_doc_id))).fetchone()
            if clash:
                raise KnowledgeError(f"Another document is already called {filename}.")
        else:
            prev = await (await conn.execute(
                "SELECT * FROM knowledge_documents WHERE company_id = %s AND lower(filename) = lower(%s)",
                (company_id, filename))).fetchone()
        if prev:
            doc_id, version = prev["doc_id"], prev["version"] + 1
            await conn.execute("UPDATE knowledge_documents SET status = CASE WHEN status = 'READY' THEN 'READY' "
                               "ELSE 'INGESTING' END, updated_at = now() WHERE doc_id = %s", (doc_id,))
        else:
            row = await (await conn.execute(
                "INSERT INTO knowledge_documents (company_id, title, filename, content_type, size_bytes, sha256, "
                "namespace, version, status, content, uploaded_by) VALUES (%s,%s,%s,%s,%s,%s,%s,1,'INGESTING',%s,%s) "
                "RETURNING doc_id", (company_id, title, filename, content_type, len(data), digest, namespace, text,
                                     uploaded_by))).fetchone()
            doc_id, version = row["doc_id"], 1
        await conn.commit()

    try:
        inputs = [f"{title}" + (f" - {c['section']}" if c["section"] else "") + f"\n{c['text']}" for c in chunks]
        vectors = await embed_texts(inputs)
        ids = vector_ids(doc_id, version, len(chunks))
        records = [{"id": vid, "values": vec,
                    "metadata": {"text": c["text"], "source": title, "section": c["section"] or "",
                                 "doc_id": doc_id, "version": version, "company_id": company_id,
                                 "filename": filename}}
                   for vid, vec, c in zip(ids, vectors, chunks)]
        index = await asyncio.to_thread(_index)
        for i in range(0, len(records), 100):
            await asyncio.to_thread(index.upsert, vectors=records[i:i + 100], namespace=namespace)
    except Exception as e:
        logger.error("ingestion failed for %s/%s: %s", company_id, filename, e, exc_info=True)
        async with await _connect() as conn:
            if prev:
                await conn.execute("UPDATE knowledge_documents SET error = %s, updated_at = now() WHERE doc_id = %s",
                                   (f"Replacement failed: {type(e).__name__}. The previous version is still in use.",
                                    doc_id))
            else:
                await conn.execute("UPDATE knowledge_documents SET status = 'FAILED', error = %s, updated_at = now() "
                                   "WHERE doc_id = %s", (f"Ingestion failed: {type(e).__name__}", doc_id))
            await conn.commit()
        try:
            await _delete_vectors(namespace, vector_ids(doc_id, version, len(chunks)))
        except Exception:
            pass
        raise

    async with await _connect() as conn:
        await conn.execute(
            "UPDATE knowledge_documents SET title = %s, filename = %s, content_type = %s, size_bytes = %s, "
            "sha256 = %s, namespace = %s, version = %s, chunk_count = %s, status = 'READY', error = NULL, "
            "content = %s, uploaded_by = %s, updated_at = now() WHERE doc_id = %s",
            (title, filename, content_type, len(data), digest, namespace, version, len(chunks), text, uploaded_by,
             doc_id))
        await conn.commit()
    if prev:
        try:
            await _delete_vectors(prev["namespace"], vector_ids(doc_id, prev["version"], prev["chunk_count"]))
        except Exception as e:  # the new version is live; stale vectors are filtered out at search time
            logger.error("could not delete old vectors of doc %s v%s: %s", doc_id, prev["version"], e)
    return {"document": await get_document(doc_id), "replaced": _public(prev) if prev else None}


async def delete_document(company_id: str, doc_id: int) -> Optional[Dict[str, Any]]:
    async with await _connect() as conn:
        row = await (await conn.execute("SELECT * FROM knowledge_documents WHERE doc_id = %s AND company_id = %s",
                                        (doc_id, company_id))).fetchone()
    if not row:
        return None
    await _delete_vectors(row["namespace"], vector_ids(doc_id, row["version"], row["chunk_count"]))
    async with await _connect() as conn:
        await conn.execute("DELETE FROM knowledge_documents WHERE doc_id = %s", (doc_id,))
        await conn.commit()
    return _public(row)


async def live_versions(company_id: str) -> Dict[int, int]:
    async with await _connect() as conn:
        rows = await (await conn.execute(
            "SELECT doc_id, version FROM knowledge_documents WHERE company_id = %s AND status = 'READY'",
            (company_id,))).fetchall()
    return {r["doc_id"]: r["version"] for r in rows}


async def search(company_id: str, query: str, top_k: int = 6) -> List[Dict[str, Any]]:
    """Chunks from this company's namespace only, best first. Vectors of a
    deleted document or an old version are ignored even if still in the index."""
    live = await live_versions(company_id)
    if not live:
        return []
    vec = await embed_query(query)
    index = await asyncio.to_thread(_index)
    res = await asyncio.to_thread(index.query, vector=vec, top_k=top_k * 2, namespace=namespace_for(company_id),
                                  include_metadata=True)
    out: List[Dict[str, Any]] = []
    for m in (res.get("matches") if isinstance(res, dict) else res.matches) or []:
        meta = (m.get("metadata") if isinstance(m, dict) else m.metadata) or {}
        try:
            doc_id, version = int(meta.get("doc_id")), int(meta.get("version"))
        except (TypeError, ValueError):
            continue
        if live.get(doc_id) != version or meta.get("company_id") != company_id:
            continue
        out.append({"text": meta.get("text", ""), "source": meta.get("source", ""), "section": meta.get("section") or None,
                    "doc_id": doc_id, "score": float(m.get("score") if isinstance(m, dict) else m.score)})
        if len(out) >= top_k:
            break
    return out
