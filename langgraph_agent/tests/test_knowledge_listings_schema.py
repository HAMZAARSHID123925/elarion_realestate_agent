"""P6-1: migration 017 (knowledge_documents, listings) is applied on the dev
branch. Read-only apart from rolled-back constraint checks."""
import os

import psycopg
import pytest

pytestmark = pytest.mark.skipif(os.environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
                                reason="needs the Neon dev branch (.env.test)")


def _cols(cur, table):
    cur.execute("select column_name from information_schema.columns where table_name=%s", (table,))
    return {r[0] for r in cur.fetchall()}


def test_tables_and_columns():
    with psycopg.connect(os.environ["DATABASE_URL"]) as c, c.cursor() as cur:
        assert {"doc_id", "company_id", "title", "filename", "namespace", "version", "chunk_count", "status",
                "content", "uploaded_by", "sha256"} <= _cols(cur, "knowledge_documents")
        assert {"listing_id", "company_id", "city", "property_type", "listing_type", "price", "currency",
                "bedrooms", "is_available"} <= _cols(cur, "listings")


@pytest.mark.parametrize("sql", [
    "insert into knowledge_documents (company_id, title, filename, namespace, status) "
    "values ('C-DEFAULT', 't', 'x.txt', 'kb-x', 'MAYBE')",
    "insert into listings (listing_id, company_id, title, city, property_type, listing_type, price) "
    "values ('LST-X', 'C-DEFAULT', 't', 'c', 'house', 'lease', 1)",
    "insert into listings (listing_id, company_id, title, city, property_type, price) "
    "values ('LST-X', 'C-DEFAULT', 't', 'c', 'house', -1)",
])
def test_constraints(sql):
    with psycopg.connect(os.environ["DATABASE_URL"]) as c, c.cursor() as cur:
        with pytest.raises(psycopg.errors.CheckViolation):
            cur.execute(sql)
        c.rollback()


def test_one_document_name_per_company():
    with psycopg.connect(os.environ["DATABASE_URL"]) as c, c.cursor() as cur:
        cur.execute("insert into knowledge_documents (company_id, title, filename, namespace) "
                    "values ('C-DEFAULT', 't', 'Same.txt', 'kb-x')")
        with pytest.raises(psycopg.errors.UniqueViolation):
            cur.execute("insert into knowledge_documents (company_id, title, filename, namespace) "
                        "values ('C-DEFAULT', 't', 'same.TXT', 'kb-x')")
        c.rollback()
