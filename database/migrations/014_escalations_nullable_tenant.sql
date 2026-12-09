-- Migration 014: allow escalations for senders who are not (yet) known tenants (bugs C4 / H6).
--
-- human_escalations required lease_id and tenant_id, so the conversation
-- logger attached every escalation to "the first lease/tenant in the table"
-- (C4). Escalations are now created from the department result with the real
-- tenant, lease and property (app/escalations.py). An emergency from an
-- unknown number (e.g. a gas smell reported by a visitor) must still be
-- recorded, so both columns become optional; the sender's channel, contact and
-- conversation id are kept in the existing metadata JSONB column.
-- Additive and idempotent: existing rows are not changed.

ALTER TABLE human_escalations ALTER COLUMN lease_id  DROP NOT NULL;
ALTER TABLE human_escalations ALTER COLUMN tenant_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_human_escalations_tenant ON human_escalations(tenant_id);
