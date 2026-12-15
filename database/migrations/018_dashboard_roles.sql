-- ============================================================================
-- Migration 018: Dashboard login roles (P10-1)
--
--   1. users.name and users.last_login_at (shown in the dashboard top bar)
--   2. roles are admin, manager, coordinator, viewer (old 'read_only' -> 'viewer')
--   3. the two users seeded by migration 007 are deactivated: their password hash
--      is published in this repository, so anyone could log in as them.
-- Idempotent.
-- ============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP;

UPDATE users SET role = 'viewer' WHERE role IS NULL OR role = 'read_only';
UPDATE users SET role = 'viewer' WHERE role NOT IN ('admin', 'manager', 'coordinator', 'viewer');
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'viewer';
ALTER TABLE users ALTER COLUMN role SET NOT NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('admin', 'manager', 'coordinator', 'viewer'));

UPDATE users SET active = FALSE, updated_at = CURRENT_TIMESTAMP
WHERE password_hash = '$2b$12$Kix3hO8S.F41S.Kz7eK7VOPs4.9.4A.3G/pD0sY2O5O/9t2m9A1J6' AND active;
