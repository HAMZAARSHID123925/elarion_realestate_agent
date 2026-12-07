-- P1-T02I PACKAGE B: DATABASE PUBLIC TEMP ONLY. NOT APPROVED OR EXECUTED.
-- Requires its own exact-file/hash approval and captured ACL/default-ACL baseline.
-- Only persistent effect: PUBLIC TEMP removal on neondb after verified Package A.
-- Runtime stays NOLOGIN. Not a migration and never bundled with first role creation.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15s';
DO $guard$
DECLARE
 r pg_catalog.pg_roles%ROWTYPE;
 provider_defaults pg_catalog.jsonb;
 observed_provider_grants pg_catalog.jsonb;
 provider_privileges pg_catalog.jsonb;
 all_defaults pg_catalog.jsonb;
 public_database_acl pg_catalog.jsonb;
BEGIN
 IF pg_catalog.current_database() <> 'neondb'
 OR pg_catalog.current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR pg_catalog.current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 OR CURRENT_USER <> 'neondb_owner' OR SESSION_USER <> 'neondb_owner'
 OR pg_catalog.current_setting('server_version_num')::integer NOT BETWEEN 180000 AND 189999 THEN
   RAISE EXCEPTION 'Wrong target/operator/version';
 END IF;
 SELECT * INTO STRICT r FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime';
 IF r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication
 OR r.rolbypassrls OR r.rolcanlogin OR r.rolconnlimit <> -1 OR r.rolvaliduntil IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members WHERE member=r.oid)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.roleid=r.oid AND
   (m.member <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname=CURRENT_USER)
    OR NOT m.admin_option OR m.inherit_option OR m.set_option))
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_db_role_setting WHERE setrole=r.oid)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_shdepend
   WHERE refclassid='pg_catalog.pg_authid'::pg_catalog.regclass AND refobjid=r.oid AND deptype='o') THEN
   RAISE EXCEPTION 'Unexpected role/ownership/membership/settings; no repair';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname NOT IN
    ('pg_catalog','pg_toast','information_schema','public')
    AND nspname !~ '^pg_(toast_)?temp_[0-9]+$')
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema'))
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema'))
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid=t.typnamespace
    WHERE n.nspname NOT IN ('pg_catalog','pg_toast','information_schema'))
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_operator o JOIN pg_catalog.pg_namespace n ON n.oid=o.oprnamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema'))
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_extension WHERE extname <> 'plpgsql')
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_event_trigger)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_foreign_server)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_largeobject_metadata)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_publication)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_subscription) THEN
   RAISE EXCEPTION 'Not the reviewed empty database; stop';
 END IF;
 -- Only the EXACT observed managed defaults are allowed, not every cloud_admin ACL.
 SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
   pg_catalog.pg_get_userbyid(d.defaclrole),n.nspname,d.defaclobjtype::text,
   pg_catalog.pg_get_userbyid(a.grantee),pg_catalog.pg_get_userbyid(a.grantor),
   a.privilege_type,a.is_grantable)
   ORDER BY d.defaclobjtype,a.privilege_type),'[]'::pg_catalog.jsonb)
 INTO observed_provider_grants
 FROM pg_catalog.pg_default_acl d
 LEFT JOIN pg_catalog.pg_namespace n ON n.oid=d.defaclnamespace
 CROSS JOIN LATERAL pg_catalog.aclexplode(d.defaclacl) a
 WHERE d.defaclrole <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner');
 IF observed_provider_grants IS DISTINCT FROM
 '[["cloud_admin","public","S","neon_superuser","cloud_admin","SELECT",true],
   ["cloud_admin","public","S","neon_superuser","cloud_admin","UPDATE",true],
   ["cloud_admin","public","S","neon_superuser","cloud_admin","USAGE",true],
   ["cloud_admin","public","r","neon_superuser","cloud_admin","DELETE",true],
   ["cloud_admin","public","r","neon_superuser","cloud_admin","INSERT",true],
   ["cloud_admin","public","r","neon_superuser","cloud_admin","MAINTAIN",true],
   ["cloud_admin","public","r","neon_superuser","cloud_admin","SELECT",true],
   ["cloud_admin","public","r","neon_superuser","cloud_admin","TRUNCATE",true],
   ["cloud_admin","public","r","neon_superuser","cloud_admin","UPDATE",true]]'::pg_catalog.jsonb
 OR (SELECT count(*) FROM pg_catalog.pg_default_acl
     WHERE defaclrole<>(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner')) <> 2 THEN
   RAISE EXCEPTION 'Provider defaults differ from reviewed baseline; preserve and stop';
 END IF;
 SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(d) ORDER BY d.oid)
 INTO provider_defaults FROM pg_catalog.pg_default_acl d
 WHERE d.defaclrole<>(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner');
 -- Application defaults may exist only for this actual creator, globally/public.
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_default_acl d
   WHERE d.defaclrole=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner')
   AND d.defaclnamespace<>0 AND d.defaclnamespace<>
     (SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='public'))
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_default_acl d
   CROSS JOIN LATERAL pg_catalog.aclexplode(d.defaclacl) a
   WHERE d.defaclrole=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner')
   AND ((d.defaclnamespace<>0 AND d.defaclnamespace<>
        (SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='public'))
     OR a.grantee NOT IN (0,r.oid,d.defaclrole))) THEN
   RAISE EXCEPTION 'Unreviewed application creator/default grant; no silent repair';
 END IF;
 -- Reject explicit runtime dependencies beyond this stage's reviewed ACL targets.
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_shdepend s
   WHERE s.refclassid='pg_catalog.pg_authid'::pg_catalog.regclass AND s.refobjid=r.oid
   AND NOT (s.deptype='a' AND (
     (s.classid='pg_catalog.pg_database'::pg_catalog.regclass AND s.objid=
       (SELECT oid FROM pg_catalog.pg_database WHERE datname='neondb'))
     OR (s.dbid=(SELECT oid FROM pg_catalog.pg_database WHERE datname='neondb')
       AND s.classid IN ('pg_catalog.pg_namespace'::pg_catalog.regclass,
                         'pg_catalog.pg_default_acl'::pg_catalog.regclass))))) THEN
   RAISE EXCEPTION 'Unexpected runtime dependency; stop';
 END IF;
 -- Explicit provider grants and effective privileges must remain intact.
 SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(p.rolname,
   pg_catalog.has_database_privilege(p.oid,'neondb','CONNECT'),
   pg_catalog.has_database_privilege(p.oid,'neondb','CREATE'),
   pg_catalog.has_database_privilege(p.oid,'neondb','TEMPORARY'),
   pg_catalog.has_schema_privilege(p.oid,'public','CREATE'),
   pg_catalog.has_schema_privilege(p.oid,'public','USAGE')) ORDER BY p.rolname)
 INTO provider_privileges FROM pg_catalog.pg_roles p
 WHERE p.rolname IN ('cloud_admin','neon_superuser','neon_service','neondb_owner');
 IF (SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname IN
   ('cloud_admin','neon_superuser','neon_service','neondb_owner')) <> 4 THEN
   RAISE EXCEPTION 'Missing operator/provider role evidence';
 END IF;
 -- Require Package A effective default-deny state first; no defaults changed here.
 IF EXISTS(
   WITH kinds(kind) AS (VALUES ('r'::"char"),('S'::"char"),('f'::"char"),
     ('T'::"char"),('n'::"char"),('L'::"char")),
   creator AS (SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner'),
   effective AS (
     SELECT COALESCE(d.defaclacl,pg_catalog.acldefault(k.kind,c.oid)) AS acl
     FROM kinds k CROSS JOIN creator c LEFT JOIN pg_catalog.pg_default_acl d
       ON d.defaclrole=c.oid AND d.defaclnamespace=0 AND d.defaclobjtype=k.kind
     UNION ALL
     SELECT d.defaclacl FROM pg_catalog.pg_default_acl d JOIN creator c ON c.oid=d.defaclrole
       WHERE d.defaclnamespace=(SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='public'))
   SELECT 1 FROM effective e CROSS JOIN LATERAL pg_catalog.aclexplode(e.acl) a
     WHERE a.grantee IN (0,r.oid)) THEN
   RAISE EXCEPTION 'Residual PUBLIC/runtime default grant for application creator';
 END IF;
 -- No explicit runtime grants except reviewed CONNECT / USAGE without grant option.
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_database d
   CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a
   WHERE d.datname='neondb' AND a.grantee=r.oid AND a.privilege_type='CONNECT' AND NOT a.is_grantable)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_database d
   CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a
   WHERE d.datname='neondb' AND a.grantee=r.oid AND (a.privilege_type<>'CONNECT' OR a.is_grantable))
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n
   CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a
   WHERE n.nspname='public' AND a.grantee=r.oid AND a.privilege_type='USAGE' AND NOT a.is_grantable)
 OR EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n
   CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a
   WHERE n.nspname='public' AND a.grantee=r.oid AND (a.privilege_type<>'USAGE' OR a.is_grantable)) THEN
   RAISE EXCEPTION 'Package A explicit runtime grant evidence missing/unexpected';
 END IF;
 SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(d) ORDER BY d.oid) INTO all_defaults
   FROM pg_catalog.pg_default_acl d;
 SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) ORDER BY a.privilege_type,a.grantor)
 INTO public_database_acl FROM pg_catalog.pg_database d
 CROSS JOIN LATERAL pg_catalog.aclexplode(COALESCE(d.datacl,pg_catalog.acldefault('d',d.datdba))) a
 WHERE d.datname='neondb' AND a.grantee=0 AND a.privilege_type<>'TEMPORARY';
 -- SOLE PERSISTENT OPERATION IN PACKAGE B. Separate founder/consumer-impact approval.
 REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC;
 IF public_database_acl IS DISTINCT FROM (SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) ORDER BY a.privilege_type,a.grantor)
   FROM pg_catalog.pg_database d
   CROSS JOIN LATERAL pg_catalog.aclexplode(COALESCE(d.datacl,pg_catalog.acldefault('d',d.datdba))) a
   WHERE d.datname='neondb' AND a.grantee=0 AND a.privilege_type<>'TEMPORARY')
 OR all_defaults IS DISTINCT FROM (SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(d) ORDER BY d.oid)
   FROM pg_catalog.pg_default_acl d) THEN
   RAISE EXCEPTION 'Package B changed more than PUBLIC TEMP';
 END IF;
 IF provider_defaults IS DISTINCT FROM (SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(d) ORDER BY d.oid)
   FROM pg_catalog.pg_default_acl d
   WHERE d.defaclrole<>(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='neondb_owner')) THEN
   RAISE EXCEPTION 'Provider default ACL changed; rollback';
 END IF;
 IF provider_privileges IS DISTINCT FROM (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(p.rolname,
   pg_catalog.has_database_privilege(p.oid,'neondb','CONNECT'),
   pg_catalog.has_database_privilege(p.oid,'neondb','CREATE'),
   pg_catalog.has_database_privilege(p.oid,'neondb','TEMPORARY'),
   pg_catalog.has_schema_privilege(p.oid,'public','CREATE'),
   pg_catalog.has_schema_privilege(p.oid,'public','USAGE')) ORDER BY p.rolname)
   FROM pg_catalog.pg_roles p
   WHERE p.rolname IN ('cloud_admin','neon_superuser','neon_service','neondb_owner')) THEN
   RAISE EXCEPTION 'Provider/operator effective privileges changed; rollback';
 END IF;
 IF pg_catalog.has_database_privilege(r.oid,'neondb','TEMPORARY')
 OR pg_catalog.has_database_privilege(r.oid,'neondb','CREATE')
 OR pg_catalog.has_schema_privilege(r.oid,'public','CREATE')
 OR NOT pg_catalog.has_database_privilege(r.oid,'neondb','CONNECT')
 OR NOT pg_catalog.has_schema_privilege(r.oid,'public','USAGE')
 OR (SELECT rolcanlogin OR rolbypassrls FROM pg_catalog.pg_roles WHERE oid=r.oid) THEN
   RAISE EXCEPTION 'Package B runtime privilege/NOLOGIN postcondition failed';
 END IF;
END;
$guard$;
COMMIT;
-- No role/default-privilege/schema/table changes; no runtime grants or login.
-- Must remain separately approved. Reconcile unknown commits read-only.
-- Before schema delivery only; repeat requires same guards and Package A state.
