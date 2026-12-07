-- P1-T02H READ-ONLY PREFLIGHT / POST-HARDENING VERIFICATION. NO WRITES.
-- Run separately; never chain this file to a write automatically. Inspect all rows.
-- Capture non-secret ACL baseline privately; never query pg_authid password columns.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SELECT pg_catalog.current_database() AS database, CURRENT_USER AS current_role,
  SESSION_USER AS session_role, pg_catalog.current_setting('server_version') AS version,
  pg_catalog.current_setting('neon.project_id',true) AS project,
  pg_catalog.current_setting('neon.branch_id',true) AS branch;
SELECT 1 AS connected;
SELECT datname, pg_catalog.pg_get_userbyid(datdba) AS owner, datacl FROM pg_catalog.pg_database;
SELECT nspname, pg_catalog.pg_get_userbyid(nspowner) AS owner, nspacl FROM pg_catalog.pg_namespace;
SELECT n.nspname, c.relname, c.relkind, c.relacl
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema');
SELECT n.nspname, p.proname, p.prosecdef, p.proconfig, p.proacl
 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname NOT IN ('pg_catalog','information_schema');
SELECT n.nspname, t.typname, t.typtype FROM pg_catalog.pg_type t
 JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
 WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema');
SELECT extname, extnamespace::pg_catalog.regnamespace FROM pg_catalog.pg_extension;
SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb,
 rolcanlogin, rolreplication, rolbypassrls, rolconnlimit, rolvaliduntil
 FROM pg_catalog.pg_roles ORDER BY rolname;
SELECT pg_catalog.pg_get_userbyid(roleid) AS granted_role,
 pg_catalog.pg_get_userbyid(member) AS member, pg_catalog.pg_get_userbyid(grantor) AS grantor,
 admin_option, inherit_option, set_option FROM pg_catalog.pg_auth_members;
-- Suppress arbitrary private setting values; report only setting names.
SELECT s.setdatabase, pg_catalog.pg_get_userbyid(s.setrole) AS role,
 pg_catalog.split_part(v,'=',1) AS setting_name
 FROM pg_catalog.pg_db_role_setting s
 CROSS JOIN LATERAL pg_catalog.unnest(s.setconfig) v;
SELECT pg_catalog.current_setting('search_path') AS effective_verification_search_path;
SELECT pg_catalog.pg_get_userbyid(d.defaclrole) AS creator, d.defaclnamespace,
 d.defaclobjtype, a.grantee, a.grantor, a.privilege_type, a.is_grantable
 FROM pg_catalog.pg_default_acl d CROSS JOIN LATERAL pg_catalog.aclexplode(d.defaclacl) a;
SELECT s.dbid, s.classid::pg_catalog.regclass, s.objid, s.objsubid, s.deptype
 FROM pg_catalog.pg_shdepend s JOIN pg_catalog.pg_roles r ON r.oid=s.refobjid
 WHERE s.refclassid='pg_catalog.pg_authid'::pg_catalog.regclass AND r.rolname='unitrally_runtime';
-- Post-creation: exactly one row, safe flags, no ownership/dependencies or settings.
-- These show effective PUBLIC access too; first NOLOGIN stage may report TRUE.
-- Before activation, CREATE/TEMP/schema CREATE must ALL be FALSE.
SELECT r.rolname,
 pg_catalog.has_database_privilege(r.oid,d.oid,'CONNECT') AS connect,
 pg_catalog.has_database_privilege(r.oid,d.oid,'CREATE') AS create_database_objects,
 pg_catalog.has_database_privilege(r.oid,d.oid,'TEMPORARY') AS temporary,
 pg_catalog.has_schema_privilege(r.oid,'public','CREATE') AS public_create,
 pg_catalog.has_schema_privilege(r.oid,'public','USAGE') AS public_usage
 FROM pg_catalog.pg_roles r JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
 WHERE r.rolname='unitrally_runtime';
-- Classify by ACTUAL creator, never by grantee alone. Provider rows are evidence,
-- not targets for ALTER DEFAULT PRIVILEGES. Compare exact before/after inventories.
SELECT CASE WHEN owner.rolname='neondb_owner' THEN 'application creator'
   WHEN owner.rolname='cloud_admin' THEN 'provider creator: exact baseline required'
   ELSE 'unreviewed creator: STOP' END AS boundary,
 owner.rolname AS creator,n.nspname AS schema,d.defaclobjtype AS object_kind,
 CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(a.grantee) END AS grantee,
 pg_catalog.pg_get_userbyid(a.grantor) AS grantor,a.privilege_type,a.is_grantable
 FROM pg_catalog.pg_default_acl d JOIN pg_catalog.pg_roles owner ON owner.oid=d.defaclrole
 LEFT JOIN pg_catalog.pg_namespace n ON n.oid=d.defaclnamespace
 CROSS JOIN LATERAL pg_catalog.aclexplode(d.defaclacl) a
 ORDER BY creator,object_kind,grantee,a.privilege_type;
-- Provider/operator effective privileges must remain identical after hardening.
SELECT r.rolname,pg_catalog.has_database_privilege(r.oid,'neondb','CONNECT') AS connect,
 pg_catalog.has_database_privilege(r.oid,'neondb','CREATE') AS create_objects,
 pg_catalog.has_database_privilege(r.oid,'neondb','TEMPORARY') AS temporary,
 pg_catalog.has_schema_privilege(r.oid,'public','CREATE') AS schema_create,
 pg_catalog.has_schema_privilege(r.oid,'public','USAGE') AS schema_usage
 FROM pg_catalog.pg_roles r WHERE r.rolname IN
 ('cloud_admin','neon_superuser','neon_service','neondb_owner') ORDER BY r.rolname;
-- Effective FUTURE app defaults include implicit global defaults if no stored row.
-- Per-schema grants ADD to globals; never assume pg_default_acl absence means deny.
-- Post-hardening this query must return ZERO PUBLIC/runtime entries.
WITH kinds(kind) AS (VALUES ('r'::"char"),('S'::"char"),('f'::"char"),
 ('T'::"char"),('n'::"char"),('L'::"char")),
 creator AS (SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner'),
 effective AS (
 SELECT k.kind, 'global' AS scope,COALESCE(d.defaclacl,pg_catalog.acldefault(k.kind,c.oid)) AS acl
 FROM kinds k CROSS JOIN creator c LEFT JOIN pg_catalog.pg_default_acl d
 ON d.defaclrole=c.oid AND d.defaclnamespace=0 AND d.defaclobjtype=k.kind
 UNION ALL
 SELECT d.defaclobjtype,'public schema',d.defaclacl FROM pg_catalog.pg_default_acl d
 JOIN creator c ON c.oid=d.defaclrole
 WHERE d.defaclnamespace=(SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='public'))
SELECT e.kind,e.scope,a.grantee,a.privilege_type,a.is_grantable
 FROM effective e CROSS JOIN LATERAL pg_catalog.aclexplode(e.acl) a
 WHERE a.grantee=0 OR a.grantee=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime')
 ORDER BY e.kind,e.scope,a.grantee,a.privilege_type;
-- Future table exposure checks: zero rows required before granting runtime access.
-- PUBLIC/runtime ACL scans do not certify arbitrary SECURITY DEFINER/view code.
SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner')
 AND c.relkind IN ('r','p') AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);
-- Package A: database PUBLIC ACL/TEMP must remain equal to pre-state.
-- Package A ownership delta is ONLY two neondb_owner global default-ACL records,
-- not unchanged total ownership. The typed offline checker enforces the full delta.
SELECT pg_catalog.pg_get_userbyid(d.defaclrole) AS creator,d.defaclnamespace,
 d.defaclobjtype,d.defaclacl FROM pg_catalog.pg_default_acl d
 WHERE d.defaclrole=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner')
 ORDER BY d.defaclnamespace,d.defaclobjtype;
-- Do not assume the connecting operator is the recorded grantor: public's actual
-- owner is pg_database_owner, held implicitly by the database owner.
SELECT n.nspname,pg_catalog.pg_get_userbyid(n.nspowner) AS actual_schema_owner,
 pg_catalog.pg_get_userbyid(a.grantor) AS grantor,a.privilege_type,a.is_grantable,
 (a.grantor=n.nspowner AND a.privilege_type='USAGE' AND NOT a.is_grantable) AS expected_runtime_schema_grant
 FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a
 WHERE n.nspname='public' AND a.grantee=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime');
-- Package B: only PUBLIC TEMP removed; no default ACL or provider-right changes.
-- Potential consumers include NOLOGIN role identities used through SET ROLE;
-- this is a privilege-path inventory, NOT proof of actual external service usage.
WITH d AS (SELECT oid,COALESCE(datacl,pg_catalog.acldefault('d',datdba)) AS acl
 FROM pg_catalog.pg_database WHERE datname='neondb')
SELECT r.rolname,r.rolcanlogin,r.rolsuper,
 pg_catalog.has_database_privilege(r.oid,d.oid,'CONNECT') AS can_connect,
 pg_catalog.has_database_privilege(r.oid,d.oid,'TEMPORARY') AS has_temp,
 r.rolsuper OR EXISTS(SELECT 1 FROM pg_catalog.aclexplode(d.acl) a
   WHERE a.privilege_type='TEMPORARY' AND a.grantee<>0
   AND pg_catalog.pg_has_role(r.oid,a.grantee,'USAGE')) AS temp_without_public
 FROM pg_catalog.pg_roles r CROSS JOIN d
 WHERE pg_catalog.has_database_privilege(r.oid,d.oid,'TEMPORARY') ORDER BY r.rolname;
COMMIT;
-- STOP on wrong/missing identity, permission denied, unexpected consumers/objects.
-- Reconcile Neon project/branch with trusted control plane; custom GUCs alone are
-- not independent evidence against a malicious administrator.
