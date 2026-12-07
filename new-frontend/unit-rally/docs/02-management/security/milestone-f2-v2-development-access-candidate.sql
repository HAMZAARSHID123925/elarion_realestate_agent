-- F2 v2 RETAIN_PUBLIC_TEMP: PROPOSED / NOT APPROVED / NOT EXECUTED.
-- Original F2 SQL and manifest are immutable historical artifacts. Separate v2 approval required.
-- Updates existing three service roles; never recreate the installed A/B/C package.
-- Private passwords and key/fixture staging are separate guarded parameterized
-- steps within the SAME proposed approval scope; this file has no secret literals.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='15s';
DO $guard$
DECLARE r record; expected_acl text;
BEGIN
 IF current_setting('unitrally.milestone_f_approval',true) IS DISTINCT FROM 'F2_V2_RETAIN_TEMP_EXACT_APPROVAL'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 THEN RAISE EXCEPTION 'Separate exact development access authorization required'; END IF;
 IF NOT pg_try_advisory_xact_lock(184721,6) THEN RAISE EXCEPTION 'Another development activation operator'; END IF;
 IF (SELECT count(*) FROM drizzle.security_activation_batches)<>5 OR NOT EXISTS(
 SELECT 1 FROM drizzle.security_activation_batches WHERE package_id='PHASE1_FINAL_ACTIVATION'
 AND content_sha256='da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae')
 THEN RAISE EXCEPTION 'Installed security package required'; END IF;
 IF (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'unitrally_%' AND NOT
 (rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication))<>8
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member IN(SELECT oid FROM pg_roles WHERE rolname LIKE 'unitrally_%'))
 OR EXISTS(SELECT 1 FROM pg_db_role_setting WHERE setrole IN(SELECT oid FROM pg_roles WHERE rolname LIKE 'unitrally_%'))
 THEN RAISE EXCEPTION 'Restricted role baseline changed'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolcanlogin AND rolname NOT IN('cloud_admin','neon_service','neondb_owner'))
 THEN RAISE EXCEPTION 'Unreviewed LOGIN consumers'; END IF;
 expected_acl:='{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner,unitrally_auth_runtime=c/neondb_owner,unitrally_mail_runtime=c/neondb_owner}';
 IF (SELECT datacl::text FROM pg_database WHERE datname=current_database()) IS DISTINCT FROM expected_acl
 THEN RAISE EXCEPTION 'Database ACL drift'; END IF;
 -- PUBLIC TEMP and provider roles are deliberately untouched. Exact ACL baseline
 -- above and independent full-catalog evidence must match before AND after.
 IF NOT EXISTS(SELECT 1 FROM pg_database d CROSS JOIN LATERAL
 aclexplode(d.datacl) a WHERE d.datname=current_database() AND a.grantee=0
 AND a.privilege_type='TEMPORARY' AND NOT a.is_grantable)
 THEN RAISE EXCEPTION 'Reviewed PUBLIC TEMP baseline required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname LIKE 'unitrally_%' AND p.prosecdef
 AND NOT coalesce('search_path=pg_catalog, pg_temp'=ANY(p.proconfig),false))
 THEN RAISE EXCEPTION 'Unsafe application definer search path'; END IF;
 IF current_setting('unitrally.development_until',true) IS NULL
 OR current_setting('unitrally.development_until')::timestamptz<=clock_timestamp()+interval '5 minutes'
 OR current_setting('unitrally.development_until')::timestamptz>clock_timestamp()+interval '1 hour'
 THEN RAISE EXCEPTION 'Explicit bounded development expiry required'; END IF;
 IF coalesce(current_setting('unitrally.milestone_f_package_sha256',true),'') !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Exact approved Milestone F manifest hash required'; END IF;
 -- Full original journal, all table/RLS/helper ACLs and provider evidence must also
 -- pass the installed verifier in the future guarded operator before this file.
END $guard$;
-- NO database ACL, PUBLIC TEMP, membership, schema or provider-role writes.
-- No new roles, ownership, helper LOGIN, memberships or application-data grants.
ALTER ROLE unitrally_runtime LOGIN CONNECTION LIMIT 6;
ALTER ROLE unitrally_auth_runtime LOGIN CONNECTION LIMIT 6;
ALTER ROLE unitrally_mail_runtime LOGIN CONNECTION LIMIT 2;
DO $expiry$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['unitrally_runtime','unitrally_auth_runtime','unitrally_mail_runtime'] LOOP
  EXECUTE format('ALTER ROLE %I VALID UNTIL %L',role_name,current_setting('unitrally.development_until'));
 END LOOP;
END $expiry$;
DO $post$
BEGIN
 IF (SELECT datacl::text FROM pg_database WHERE datname=current_database()) IS DISTINCT FROM '{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner,unitrally_auth_runtime=c/neondb_owner,unitrally_mail_runtime=c/neondb_owner}'
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('unitrally_runtime','unitrally_auth_runtime','unitrally_mail_runtime')
 AND (NOT rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication
 OR NOT has_database_privilege(oid,current_database(),'TEMP') OR has_database_privilege(oid,current_database(),'CREATE')))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'unitrally_%'
 AND rolname NOT IN('unitrally_runtime','unitrally_auth_runtime','unitrally_mail_runtime') AND rolcanlogin)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('cloud_admin','neon_service','neon_superuser','neondb_owner')
 AND NOT has_database_privilege(oid,current_database(),'TEMP'))
 THEN RAISE EXCEPTION 'Development role/TEMP postcondition failed'; END IF;
END $post$;
-- Non-secret atomic commit marker for read-only uncertain-outcome reconciliation.
INSERT INTO drizzle.security_activation_batches(package_id,content_sha256,target,foundation_hashes)
SELECT 'PHASE1_MILESTONE_F2_V2_DEVELOPMENT',current_setting('unitrally.milestone_f_package_sha256'),target,foundation_hashes
FROM drizzle.security_activation_batches WHERE package_id='PHASE1_FINAL_ACTIVATION';
-- Future operator must compare captured provider/default ACLs, membership rows,
-- original migration journal and exact service grants BEFORE this one COMMIT.
COMMIT;
-- No automatic retry. Read-only reconciliation on uncertain COMMIT.
-- Recovery requires separate approval: stop application/pools/worker, set only the
-- three service roles NOLOGIN, rotate exposed credentials/keys and revoke sessions.
-- NOLOGIN/VALID UNTIL do not terminate existing sessions. No reset/drop/seed cleanup.
-- PUBLIC TEMP never changes: no database ACL restoration belongs to v2 recovery.
-- Retained TEMP is a development-only, separately accepted resource/DoS risk.
