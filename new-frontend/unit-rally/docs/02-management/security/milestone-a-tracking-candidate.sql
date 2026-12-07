-- OFFLINE CANDIDATE. Final step of the consolidated transaction; no live execution.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
DO $gate$ BEGIN
 IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'MILESTONE_A_NOLOGIN'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 OR coalesce(current_setting('unitrally.approved_bundle_sha256',true),'') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Exact reviewed security bundle required'; END IF;
END $gate$;
-- Separate custom-security history; never forge entries in Drizzle's applied
-- foundation journal. This private schema already belongs to the migration owner.
CREATE TABLE drizzle.security_activation_batches (
 package_id text PRIMARY KEY, content_sha256 text NOT NULL CHECK(content_sha256 ~ '^[a-f0-9]{64}$'),
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(), target jsonb NOT NULL, foundation_hashes text[] NOT NULL
);
ALTER TABLE drizzle.security_activation_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE drizzle.security_activation_batches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON drizzle.security_activation_batches FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_access_owner,unitrally_onboarding_owner,unitrally_policy_owner;
INSERT INTO drizzle.security_activation_batches(package_id,content_sha256,target,foundation_hashes)
VALUES('PHASE1_MILESTONE_A',current_setting('unitrally.approved_bundle_sha256'),
 jsonb_build_object('project',current_setting('neon.project_id'),'branch',current_setting('neon.branch_id'),'database',current_database()),
 ARRAY['c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e','3d38a1c22bc237986f6dc96055c64eba35de8635afe934f8165a5e6e5ad635eb']);
COMMIT;
