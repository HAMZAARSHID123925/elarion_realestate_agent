-- P1-T02F FIRST-WRITE REVIEW CANDIDATE. NOT A MIGRATION. NOT EXECUTED.
-- Approval covers ONLY this file/hash, confirmed target and operator.
-- Requires independent preflight from runtime-role-verification.sql.
-- Initial operation changes only the inactive role (and PostgreSQL's creator ADMIN
-- membership). NO ACL/default-ACL changes, passwords, login activation or schemas.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15s';
DO $guard$
DECLARE
  runtime pg_catalog.pg_roles%ROWTYPE;
BEGIN
  IF pg_catalog.current_database() <> 'neondb'
    OR pg_catalog.current_setting('neon.project_id', true) IS DISTINCT FROM 'damp-sun-42828904'
    OR pg_catalog.current_setting('neon.branch_id', true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
    OR CURRENT_USER <> 'neondb_owner' OR SESSION_USER <> 'neondb_owner'
    OR pg_catalog.current_setting('server_version_num')::integer NOT BETWEEN 180000 AND 189999 THEN
    RAISE EXCEPTION 'Target/operator/PostgreSQL version mismatch; stop';
  END IF;
  -- Never infer emptiness from table count alone or SQL wildcard pg_%.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_namespace
      WHERE nspname NOT IN ('pg_catalog','pg_toast','information_schema','public')
        AND nspname !~ '^pg_(toast_)?temp_[0-9]+$')
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema'))
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema'))
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
      WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema'))
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_operator o JOIN pg_catalog.pg_namespace n ON n.oid=o.oprnamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema'))
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname <> 'plpgsql')
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_event_trigger)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_foreign_server)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_largeobject_metadata)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_publication)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_subscription) THEN
    RAISE EXCEPTION 'Unexpected objects/extensions; new review required, no cleanup';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime') THEN
    CREATE ROLE unitrally_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
      NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
  END IF;
  SELECT * INTO STRICT runtime FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime';
  IF runtime.rolsuper OR runtime.rolcreatedb OR runtime.rolcreaterole OR runtime.rolinherit
    OR runtime.rolreplication OR runtime.rolbypassrls OR runtime.rolcanlogin
    OR runtime.rolconnlimit <> -1 OR runtime.rolvaliduntil IS NOT NULL
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members WHERE member=runtime.oid)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m
      WHERE m.roleid=runtime.oid AND
        (m.member <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname=CURRENT_USER)
         OR NOT m.admin_option OR m.inherit_option OR m.set_option))
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_db_role_setting WHERE setrole=runtime.oid)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_shdepend
      WHERE refclassid='pg_catalog.pg_authid'::pg_catalog.regclass
        AND refobjid=runtime.oid AND deptype IN ('o','a','i','r')) THEN
    RAISE EXCEPTION 'Runtime role state/dependencies unexpected; no silent repair';
  END IF;
END;
$guard$;
COMMIT;
-- Repeatable ONLY with exactly the same inactive, dependency-free role state and
-- empty target. Operator must approve adoption of existing state from preflight.
-- After ACL hardening this first-stage file deliberately fails; never bypass guard.
-- NOLOGIN is not ACL hardening: PUBLIC privileges still exist until stage two.
