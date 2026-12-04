-- Migration 012: Allow NULL on property_id for FK tables (tenants, leases, lease_expiry_events)
-- This allows disassociating property records upon property deletion without violating foreign key constraints.

-- The tenants table created by init_db.py lacks columns the code reads
-- (tenant_repository.py, orchestrator/nodes.py, rent reminder workflow).
-- Add them first (additive, idempotent) so the ALTERs below can succeed.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS property_id  VARCHAR(50) REFERENCES properties(property_id) ON DELETE SET NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS tenant_name  TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS tenant_phone TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS joining_date DATE;

-- Backfill from existing data: property via the tenant's unit, name/phone from legacy columns.
UPDATE tenants t SET property_id = u.property_id
  FROM units u WHERE u.unit_id = t.unit_id AND t.property_id IS NULL;
UPDATE tenants SET tenant_name  = name           WHERE tenant_name  IS NULL;
UPDATE tenants SET tenant_phone = phone_or_email WHERE tenant_phone IS NULL;

ALTER TABLE tenants ALTER COLUMN property_id DROP NOT NULL;
ALTER TABLE leases ALTER COLUMN property_id DROP NOT NULL;
ALTER TABLE lease_expiry_events ALTER COLUMN property_id DROP NOT NULL;
