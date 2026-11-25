-- ============================================================================
-- Migration 006: Add maintenance SLA escalation tracking columns
--
-- app/jobs/maintenance_monitor.py and database/maintenance_repository.py read
-- and write maintenance_tickets.last_escalated_at / escalation_level (used to
-- de-duplicate hourly SLA alerts), but no migration ever created them, so the
-- maintenance_sla_monitor job failed with:
--   column "last_escalated_at" does not exist
--
-- ADDITIVE and idempotent -- safe to run repeatedly.
-- ============================================================================

ALTER TABLE maintenance_tickets
    ADD COLUMN IF NOT EXISTS last_escalated_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS escalation_level  TEXT        NULL;  -- EMERGENCY_SLA | STANDARD_SLA

CREATE INDEX IF NOT EXISTS idx_maintenance_tickets_open_unassigned
    ON maintenance_tickets (status, assignment_status);
