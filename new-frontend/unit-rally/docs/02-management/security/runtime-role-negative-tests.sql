-- P1-T02H READ-ONLY NEGATIVE CAPABILITY EVIDENCE. No writes, SET ROLE or DML.
-- Run as approved direct operator in a READ ONLY transaction.
-- TEMP denial is FALSE before/after Package A, TRUE only after approved Package B.
-- These catalogs cannot prove row-level tenant isolation without future fixtures.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SELECT r.rolname,
 NOT r.rolcanlogin AS login_denied,
 NOT r.rolsuper AND NOT r.rolbypassrls AS bypass_denied,
 NOT r.rolcreatedb AND NOT r.rolcreaterole AND NOT r.rolreplication AS admin_flags_denied,
 NOT r.rolinherit AS inheritance_disabled,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) AS all_outgoing_memberships_denied,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_shdepend s
   WHERE s.refclassid='pg_catalog.pg_authid'::pg_catalog.regclass AND s.refobjid=r.oid AND s.deptype='o') AS owns_nothing,
 NOT pg_catalog.has_database_privilege(r.oid,'neondb','CREATE') AS database_create_denied,
 NOT pg_catalog.has_database_privilege(r.oid,'neondb','TEMPORARY') AS temp_denied,
 NOT pg_catalog.has_schema_privilege(r.oid,'public','CREATE') AS schema_create_denied,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema')
   AND c.relkind IN ('r','p','v','m','f')
   AND (pg_catalog.has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
     OR pg_catalog.has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) AS unapproved_relation_access_denied,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname NOT IN ('pg_catalog','information_schema')
   AND pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE')) AS unapproved_routine_execute_denied
 FROM pg_catalog.pg_roles r WHERE r.rolname='unitrally_runtime';
-- Require one row. All booleans TRUE only after A AND B, never certify A as full hardening.
-- Existing-object negatives are VACUOUS on empty DB; not an RLS acceptance PASS.
SELECT count(*) AS application_table_fixture_count FROM pg_catalog.pg_class c
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema') AND c.relkind IN ('r','p');
ROLLBACK;
