-- Migration 016: rent ledger on Neon (H2), currency and rent rules per company.
--
-- Rent data used to live in SQLite (elarion.db, database/rent_models.py), which
-- the deployed app never had, so every rent answer failed. This adds:
--   * companies        -- currency, timezone, rent reminder rules and payment
--                         methods per management company;
--   * properties.company_id / properties.currency (optional per-property override);
--   * rent_charges     -- one row per lease and due date: amount, currency,
--                         status, reminder timestamps, hold flag;
--   * rent_payments    -- payments recorded by staff, and tenants' "I paid"
--                         claims waiting for staff to confirm or reject;
--   * rent_reminders   -- every reminder sent (or not sent) to a tenant.
-- Additive and idempotent. One default company is created; its currency is set
-- to PKR because every existing property is in Pakistan (a data value, change
-- it per company -- the code has no default currency).

CREATE TABLE IF NOT EXISTS companies (
    company_id       VARCHAR(50) PRIMARY KEY,
    name             TEXT        NOT NULL,
    currency         CHAR(3)     NOT NULL,              -- ISO 4217, e.g. USD, GBP, PKR
    timezone         TEXT        NOT NULL DEFAULT 'UTC',
    rent_settings    JSONB       NOT NULL DEFAULT '{}'::jsonb,
    payment_methods  JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- [{"method": "...", "details": "..."}]
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON COLUMN companies.rent_settings IS
    'Rent reminder rules: reminder_days_before, remind_on_due_date, grace_period_days, followup_every_days, max_followups, escalate_after_days, due_day (missing keys use the code defaults)';

INSERT INTO companies (company_id, name, currency, timezone)
VALUES ('C-DEFAULT', 'Default company', 'PKR', 'Asia/Karachi')
ON CONFLICT (company_id) DO NOTHING;

ALTER TABLE properties ADD COLUMN IF NOT EXISTS company_id VARCHAR(50) REFERENCES companies(company_id);
ALTER TABLE properties ADD COLUMN IF NOT EXISTS currency   CHAR(3);
UPDATE properties SET company_id = 'C-DEFAULT' WHERE company_id IS NULL;
COMMENT ON COLUMN properties.currency IS 'Optional ISO 4217 override of the company currency';

CREATE TABLE IF NOT EXISTS rent_charges (
    charge_id            BIGSERIAL    PRIMARY KEY,
    lease_id             VARCHAR(50)  NOT NULL REFERENCES leases(lease_id),
    tenant_id            VARCHAR(50)  NOT NULL,
    property_id          VARCHAR(50),
    company_id           VARCHAR(50)  REFERENCES companies(company_id),
    due_date             DATE         NOT NULL,
    amount               NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    currency             CHAR(3)      NOT NULL,
    amount_paid          NUMERIC(12,2) NOT NULL DEFAULT 0,
    status               VARCHAR(20)  NOT NULL DEFAULT 'DUE'
                         CHECK (status IN ('DUE', 'PARTIALLY_PAID', 'PAID', 'WAIVED', 'CANCELLED')),
    on_hold              BOOLEAN      NOT NULL DEFAULT FALSE,
    hold_reason          TEXT,
    pre_due_reminder_at  TIMESTAMPTZ,
    due_reminder_at      TIMESTAMPTZ,
    last_followup_at     TIMESTAMPTZ,
    followup_count       INTEGER      NOT NULL DEFAULT 0,
    escalated_at         TIMESTAMPTZ,
    escalation_id        INTEGER,
    paid_at              TIMESTAMPTZ,
    notes                JSONB        NOT NULL DEFAULT '[]'::jsonb,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (lease_id, due_date)
);
CREATE INDEX IF NOT EXISTS idx_rent_charges_open   ON rent_charges(status, due_date) WHERE status IN ('DUE', 'PARTIALLY_PAID');
CREATE INDEX IF NOT EXISTS idx_rent_charges_tenant ON rent_charges(tenant_id);

CREATE TABLE IF NOT EXISTS rent_payments (
    payment_id     BIGSERIAL    PRIMARY KEY,
    charge_id      BIGINT       REFERENCES rent_charges(charge_id),
    lease_id       VARCHAR(50)  NOT NULL,
    tenant_id      VARCHAR(50)  NOT NULL,
    amount         NUMERIC(12,2),                 -- NULL: the tenant didn't say; staff set it when confirming
    currency       CHAR(3)      NOT NULL,
    method         TEXT,
    reference      TEXT,
    paid_on        DATE,
    status         VARCHAR(20)  NOT NULL CHECK (status IN ('CLAIMED', 'CONFIRMED', 'REJECTED')),
    source         VARCHAR(20)  NOT NULL CHECK (source IN ('tenant_claim', 'staff')),
    claim_text     TEXT,
    channel        VARCHAR(20),
    contact        TEXT,
    decided_by     TEXT,
    decided_at     TIMESTAMPTZ,
    decision_note  TEXT,
    details        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rent_payments_claimed ON rent_payments(status) WHERE status = 'CLAIMED';
CREATE INDEX IF NOT EXISTS idx_rent_payments_charge  ON rent_payments(charge_id);

CREATE TABLE IF NOT EXISTS rent_reminders (
    reminder_id    BIGSERIAL    PRIMARY KEY,
    charge_id      BIGINT       NOT NULL REFERENCES rent_charges(charge_id),
    lease_id       VARCHAR(50)  NOT NULL,
    tenant_id      VARCHAR(50)  NOT NULL,
    kind           VARCHAR(20)  NOT NULL CHECK (kind IN ('PRE_DUE', 'DUE', 'FOLLOWUP')),
    channel        VARCHAR(20),
    recipient      TEXT,
    status         VARCHAR(20)  NOT NULL,          -- SENT | BLOCKED | FAILED | NO_TEMPLATE | NO_CONTACT
    mode           VARCHAR(20),                    -- text | template | email
    template       TEXT,
    message        TEXT,
    error_message  TEXT,
    sent_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rent_reminders_charge ON rent_reminders(charge_id);
