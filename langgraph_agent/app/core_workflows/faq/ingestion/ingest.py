"""
Knowledge base ingestion CLI (Phase 6): loads policy documents into one
company's own Pinecone namespace through app.knowledge.store, the same code
the dashboard upload uses (one document row per file, replace by file name).

Usage (from langgraph_agent/):
    python -m app.core_workflows.faq.ingestion.ingest --env .env.test --company C-DEMO-US \
        --dir ../database/samples/knowledge/c-demo-us
    python -m app.core_workflows.faq.ingestion.ingest --env .env.test --company C-DEMO-US --file pets.txt

--env is required, so a run never falls back to another environment's database
or namespace by accident. With .env.test the namespace is kb-<company>-dev.
"""
import argparse
import asyncio
import os
import sys
from pathlib import Path

from dotenv import load_dotenv


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--env", required=True, help="env file with DATABASE_URL, GOOGLE_API_KEY, PINECONE_*")
    ap.add_argument("--company", required=True)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--file", action="append")
    g.add_argument("--dir")
    ap.add_argument("--by", default="admin:ingest-cli", help="recorded as uploaded_by and in the audit log")
    args = ap.parse_args()

    if not os.path.exists(args.env):
        sys.exit(f"{args.env} not found")
    load_dotenv(args.env, override=True)
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    files = [Path(f) for f in args.file] if args.file else sorted(
        p for p in Path(args.dir).iterdir() if p.suffix.lower() in (".txt", ".pdf"))
    asyncio.run(_run(args.company, files, args.by))


async def _run(company: str, files, by: str) -> None:
    from app.knowledge import store
    from database.audit_repository import audit_repository

    print(f"company {company} -> namespace {store.namespace_for(company)}")
    for path in files:
        out = await store.ingest_document(company, path.name, path.read_bytes(), uploaded_by=by,
                                          content_type="application/pdf" if path.suffix.lower() == ".pdf" else "text/plain")
        doc, prev = out["document"], out["replaced"]
        action = "KNOWLEDGE_DOC_REPLACED" if prev else "KNOWLEDGE_DOC_UPLOADED"
        await audit_repository.create_audit_log(
            action=action, actor=by, details=f"{company}: {doc['title']} ({doc['filename']}), {doc['chunk_count']} chunks",
            before_state=prev, after_state=doc)
        print(f"  {'replaced' if prev else 'added'} #{doc['doc_id']} v{doc['version']} {doc['filename']}: "
              f"{doc['title']} ({doc['chunk_count']} chunks)")


if __name__ == "__main__":
    main()
