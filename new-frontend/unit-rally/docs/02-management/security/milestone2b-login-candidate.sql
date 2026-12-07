-- SEPARATE FUTURE APPROVAL: LOGIN FLAGS ONLY. NO PASSWORDS OR USER CREATION.
-- Do not run until reviewed keys, custody, email, TEMP, role policies and actual
-- restricted connection configuration have been approved and securely staged.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
DO $gate$ BEGIN
 IF current_setting('unitrally.login_approval',true) IS DISTINCT FROM 'M2B_SEPARATE_LOGIN_APPROVAL'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 THEN RAISE EXCEPTION 'Separate login activation approval required'; END IF;
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime') AND NOT(rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication))<>2
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member IN(SELECT oid FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime')))
 OR has_database_privilege('unitrally_runtime',current_database(),'TEMP') OR has_database_privilege('unitrally_auth_runtime',current_database(),'TEMP')
 THEN RAISE EXCEPTION 'Role/TEMP/membership prerequisites failed'; END IF;
 IF (SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security') IS DISTINCT FROM ARRAY['accept_invitation','activate_company','authorize','begin_ownership','consume_ownership','issue_invitation','lock_identity','prepare_company','revoke_invitation','revoke_membership','revoke_property_grant','self_access','take_rate_limit','verified_context','verified_display_name','verified_email']::text[]
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity))
 THEN RAISE EXCEPTION 'Reviewed security package required'; END IF;
END $gate$;
GRANT unitrally_policy_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
SET ROLE unitrally_policy_owner;
DO $key$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM unitrally_security.context_keys WHERE valid_from<=statement_timestamp() AND valid_to>statement_timestamp()+interval '30 seconds' AND max_lifetime_seconds>=30)
 THEN RAISE EXCEPTION 'Separately approved active key provisioning required'; END IF;
END $key$;
SET ROLE neondb_owner;
REVOKE unitrally_policy_owner FROM neondb_owner;
ALTER ROLE unitrally_runtime LOGIN;
ALTER ROLE unitrally_auth_runtime LOGIN;
DO $post$ BEGIN
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime') AND rolcanlogin AND NOT(rolsuper OR rolbypassrls OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication))<>2
 THEN RAISE EXCEPTION 'Login role postcondition failed'; END IF;
END $post$;
COMMIT;
-- Failure recovery: rollback before commit. After commit, separately approved
-- ALTER ROLE ... NOLOGIN prevents new connections; close/reconcile existing pools.
-- NOLOGIN does not terminate existing sessions. Never reset/drop tables to recover.
