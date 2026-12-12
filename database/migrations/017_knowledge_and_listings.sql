-- Migration 017: per-company knowledge base documents and property listings (Phase 6).
--
-- knowledge_documents: one row per policy document a company uploads. The text
-- is chunked into the company's own Pinecone namespace (kb-<company>, with a
-- "-dev" suffix on the dev branch); vector ids are doc<id>-v<version>-<n>, so
-- a replaced or deleted document's vectors can be removed exactly.
--
-- listings: properties offered for rent or sale, per company, with the price in
-- the listing's own currency (NULL = the company's currency). Replaces the
-- SQLite listings in the gitignored elarion.db (prices were PKR lakhs only).
--
-- Idempotent. Creates two empty tables; changes no existing row.

CREATE TABLE IF NOT EXISTS knowledge_documents (
    doc_id        SERIAL PRIMARY KEY,
    company_id    VARCHAR(50) NOT NULL REFERENCES companies(company_id),
    title         TEXT        NOT NULL,
    filename      TEXT        NOT NULL,
    content_type  TEXT,
    size_bytes    INTEGER,
    sha256        CHAR(64),
    namespace     TEXT        NOT NULL,
    version       INTEGER     NOT NULL DEFAULT 1,
    chunk_count   INTEGER     NOT NULL DEFAULT 0,
    status        VARCHAR(20) NOT NULL DEFAULT 'INGESTING'
                  CHECK (status IN ('INGESTING', 'READY', 'FAILED')),
    error         TEXT,
    content       TEXT,                                       -- extracted text, for review and re-ingestion
    uploaded_by   TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_knowledge_documents_company_file
    ON knowledge_documents (company_id, lower(filename));

CREATE TABLE IF NOT EXISTS listings (
    listing_id     VARCHAR(40) PRIMARY KEY,
    company_id     VARCHAR(50) NOT NULL REFERENCES companies(company_id),
    property_id    VARCHAR(50) REFERENCES properties(property_id),
    title          TEXT        NOT NULL,
    city           TEXT        NOT NULL,
    area           TEXT,
    property_type  VARCHAR(20) NOT NULL,                      -- apartment, house, townhouse, condo, studio, plot, commercial
    listing_type   VARCHAR(10) NOT NULL DEFAULT 'rent'        -- rent (price per month) or sale
                   CHECK (listing_type IN ('rent', 'sale')),
    price          NUMERIC(14,2) NOT NULL CHECK (price >= 0),
    currency       CHAR(3),                                   -- NULL = the company's currency
    bedrooms       INTEGER     NOT NULL DEFAULT 0,
    bathrooms      INTEGER     NOT NULL DEFAULT 0,
    area_sqft      INTEGER,
    is_furnished   BOOLEAN     NOT NULL DEFAULT FALSE,
    has_parking    BOOLEAN     NOT NULL DEFAULT FALSE,
    pets_allowed   BOOLEAN,
    description    TEXT,
    contact_name   TEXT,
    contact_phone  TEXT,
    is_available   BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_listings_company_city ON listings (company_id, lower(city));
