-- SEPARATE PACKAGE B PROPOSAL. NOT EXECUTION AUTHORIZATION. No role-specific DENY
-- can override PUBLIC TEMP; this affects ALL PUBLIC-only consumers of neondb.
BEGIN;
DO $guard$
BEGIN
 IF current_setting('unitrally.temp_approval',true) IS DISTINCT FROM 'M2B_SEPARATE_TEMP_APPROVAL'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 THEN RAISE EXCEPTION 'Separate target/consumer approval required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolcanlogin AND rolname NOT IN ('cloud_admin','neon_service','neondb_owner'))
 THEN RAISE EXCEPTION 'Unreviewed login consumers'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime') AND rolcanlogin)
 THEN RAISE EXCEPTION 'Runtime activation already occurred'; END IF;
 IF (SELECT datacl::text FROM pg_database WHERE datname=current_database()) IS DISTINCT FROM
 '{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner,unitrally_auth_runtime=c/neondb_owner}'
 THEN RAISE EXCEPTION 'Unreviewed database ACL baseline'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('cloud_admin','neon_service','neondb_owner','neon_superuser')
 AND NOT has_database_privilege(oid,current_database(),'TEMP')) THEN RAISE EXCEPTION 'Provider TEMP baseline mismatch'; END IF;
END $guard$;
-- Sole persistent operation; no owner/provider default, schema or role alteration.
REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC;
DO $post$ BEGIN
 IF has_database_privilege('unitrally_runtime',current_database(),'TEMP') OR has_database_privilege('unitrally_auth_runtime',current_database(),'TEMP')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('cloud_admin','neon_service','neondb_owner','neon_superuser')
 AND NOT has_database_privilege(oid,current_database(),'TEMP')) THEN RAISE EXCEPTION 'TEMP postcondition failed'; END IF;
END $post$;
COMMIT;
-- Recovery is a separately approved GRANT TEMPORARY ON DATABASE neondb TO PUBLIC
-- only if the actual captured pre-state requires it. Never automatic.
