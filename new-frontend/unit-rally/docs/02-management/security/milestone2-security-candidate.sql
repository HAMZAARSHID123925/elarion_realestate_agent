-- OFFLINE CANDIDATE. NOT APPROVED/APPLIED. Not part of the executed Phase 1 batch.
-- Requires a separately guarded runner, exact target/ACL/ownership checks and approval.
-- NO passwords, LOGIN, Package B, business seeds or operational mutation grants.
-- pgcrypto 1.4 availability/ownership must be verified on Neon; this candidate
-- deliberately refuses execution until the operator removes this explicit interlock.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
DO $gate$
BEGIN
 IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'M2B_PREPARE_NOLOGIN'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 THEN RAISE EXCEPTION 'OFFLINE CANDIDATE: exact target/operator and separate approval required'; END IF;
 IF NOT pg_try_advisory_xact_lock(184721,4) THEN RAISE EXCEPTION 'Another activation operator is active'; END IF;
 IF current_setting('server_version_num')::integer NOT BETWEEN 180000 AND 189999
 OR (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) IS DISTINCT FROM false
 OR NOT has_database_privilege(current_user,current_database(),'CREATE')
 THEN RAISE EXCEPTION 'Operator/version prerequisite mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname IN ('unitrally_security','unitrally_crypto'))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('unitrally_policy_owner','unitrally_auth_runtime','unitrally_access_owner'))
 THEN RAISE EXCEPTION 'Existing security package: reconcile, do not reapply'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_runtime' AND NOT(rolcanlogin OR rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='unitrally_runtime'))
 THEN RAISE EXCEPTION 'Runtime role drift'; END IF;
 IF (SELECT array_agg(n.nspname||'.'||c.relname ORDER BY n.nspname||'.'||c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r') IS DISTINCT FROM ARRAY['public.audit_events','public.blocks','public.companies','public.company_memberships','public.delegation_allowed_permissions','public.delegation_allowed_roles','public.delegation_authorities','public.floors','public.invitation_grants','public.invitations','public.membership_roles','public.permissions','public.profiles','public.properties','public.provisioning_requests','public.role_permissions','public.roles','public.units','unitrally_auth.account','unitrally_auth.session','unitrally_auth.user','unitrally_auth.verification']::text[] THEN RAISE EXCEPTION 'Exact table inventory drift'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r')<>22
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'neondb_owner'))
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname IN ('public','unitrally_auth'))
 THEN RAISE EXCEPTION 'Foundation/RLS baseline drift'; END IF;
 IF (SELECT array_agg(hash ORDER BY created_at) FROM drizzle.__drizzle_migrations) IS DISTINCT FROM ARRAY[
 'c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e',
 '3d38a1c22bc237986f6dc96055c64eba35de8635afe934f8165a5e6e5ad635eb']::text[]
 THEN RAISE EXCEPTION 'Foundation journal mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_available_extension_versions WHERE name='pgcrypto' AND version='1.4' AND trusted)
 OR EXISTS(SELECT 1 FROM pg_extension WHERE extname='pgcrypto')
 THEN RAISE EXCEPTION 'pgcrypto capability/ownership review required'; END IF;
 IF (SELECT datacl::text FROM pg_database WHERE datname=current_database()) IS DISTINCT FROM
 '{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner}'
 THEN RAISE EXCEPTION 'Database ACL baseline drift'; END IF;
 -- Provider/default preservation also requires the separately captured full snapshot.
 IF (SELECT jsonb_agg(jsonb_build_array(r.rolname,coalesce(n.nspname,'global'),d.defaclobjtype::text,d.defaclacl::text) ORDER BY r.rolname,coalesce(n.nspname,'global'),d.defaclobjtype)
 FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace) IS DISTINCT FROM
 '[["cloud_admin","public","S","{neon_superuser=r*w*U*/cloud_admin}"],
 ["cloud_admin","public","r","{neon_superuser=a*r*w*d*D*m*/cloud_admin}"],
 ["neondb_owner","global","T","{neondb_owner=U/neondb_owner}"],
 ["neondb_owner","global","f","{neondb_owner=X/neondb_owner}"]]'::jsonb
 THEN RAISE EXCEPTION 'Default/provider ACL baseline drift'; END IF;
 IF (SELECT nspacl::text FROM pg_namespace WHERE nspname='public') IS DISTINCT FROM
 '{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner,unitrally_runtime=U/pg_database_owner}'
 THEN RAISE EXCEPTION 'Public schema ACL drift'; END IF;
END $gate$;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE ROLE unitrally_auth_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE unitrally_policy_owner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
-- Temporary owner-assignment authority; remove before COMMIT. Must be absent before/after.
GRANT unitrally_policy_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA unitrally_security;
REVOKE ALL ON SCHEMA unitrally_security FROM PUBLIC, unitrally_runtime, unitrally_auth_runtime;
-- Separate private crypto namespace: provider-owned functions must not be altered.
CREATE SCHEMA unitrally_crypto;
REVOKE ALL ON SCHEMA unitrally_crypto FROM PUBLIC, unitrally_runtime, unitrally_auth_runtime;
CREATE EXTENSION pgcrypto WITH SCHEMA unitrally_crypto VERSION '1.4';
GRANT USAGE ON SCHEMA unitrally_crypto TO unitrally_policy_owner;
-- Trusted extension member ACLs stay untouched; PUBLIC EXECUTE plus private-schema
-- USAGE permits only this helper role to resolve hmac. Verify actual member ACLs.
CREATE TABLE unitrally_security.context_keys (
 key_id text PRIMARY KEY, secret bytea NOT NULL CHECK(octet_length(secret)=32),
 valid_from timestamptz NOT NULL, valid_to timestamptz NOT NULL,
 max_lifetime_seconds integer NOT NULL CHECK(max_lifetime_seconds>0),
 CHECK(valid_to>valid_from)
);
ALTER TABLE unitrally_security.context_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE unitrally_security.context_keys FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE unitrally_security.context_keys FROM PUBLIC, unitrally_runtime, unitrally_auth_runtime;
CREATE POLICY key_reader ON unitrally_security.context_keys FOR SELECT TO unitrally_policy_owner USING(true);
-- No key rows inserted. Separate secure key provisioning/custody approval required.
GRANT USAGE ON SCHEMA public, unitrally_auth TO unitrally_policy_owner;
DO $readers$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','companies','company_memberships','membership_roles','roles','role_permissions','permissions','properties','blocks','floors'] LOOP
  EXECUTE format('GRANT SELECT ON TABLE public.%I TO unitrally_policy_owner',t);
  EXECUTE format('CREATE POLICY policy_reader ON public.%I FOR SELECT TO unitrally_policy_owner USING(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['session','user'] LOOP
  EXECUTE format('CREATE POLICY policy_reader ON unitrally_auth.%I FOR SELECT TO unitrally_policy_owner USING(true)',t);
 END LOOP;
END $readers$;
GRANT SELECT(id,user_id,expires_at) ON unitrally_auth.session TO unitrally_policy_owner;
GRANT SELECT(id,email,email_verified,name) ON unitrally_auth."user" TO unitrally_policy_owner;

CREATE FUNCTION unitrally_security.verified_context()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE
SET search_path=pg_catalog,pg_temp AS $verify$
DECLARE raw text; signature text; p jsonb; k record; expected bytea; actual bytea;
 difference integer := 0; i integer; issued bigint; expires bigint; clock bigint;
BEGIN
 raw := current_setting('unitrally.context',true);
 signature := current_setting('unitrally.mac',true);
 IF raw IS NULL OR octet_length(raw)>4096 OR signature IS NULL OR signature !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 p := raw::jsonb;
 IF jsonb_typeof(p)<>'array' OR jsonb_array_length(p)<>12 OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(p) a WHERE jsonb_typeof(a)<>'string') OR
    p->>0<>'unitrally-db-v1' OR
    p->>6<>current_database() OR p->>7<>pg_backend_pid()::text OR
    p->>8<>pg_current_xact_id()::text OR (p->>11)!~'^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO STRICT k FROM unitrally_security.context_keys WHERE key_id=p->>1
  AND valid_from<=statement_timestamp() AND valid_to>statement_timestamp();
 expected := unitrally_crypto.hmac(convert_to(raw,'UTF8'),k.secret,'sha256');
 actual := decode(signature,'hex');
 -- Fixed-length full comparison; PL/pgSQL is not a proven constant-time primitive.
 -- Independent cryptographic/timing review remains an activation gate.
 FOR i IN 0..31 LOOP difference := difference | (get_byte(expected,i) # get_byte(actual,i)); END LOOP;
 IF difference<>0 THEN RETURN NULL; END IF;
 issued := (p->>9)::bigint; expires := (p->>10)::bigint;
 clock := floor(extract(epoch FROM statement_timestamp()))::bigint;
 IF issued>clock OR expires<=clock OR expires<=issued OR expires-issued>k.max_lifetime_seconds
    OR to_timestamp(expires)>k.valid_to THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM unitrally_auth.session s JOIN unitrally_auth."user" u ON u.id=s.user_id
 WHERE s.id=p->>3 AND s.user_id=p->>2 AND s.expires_at>statement_timestamp() AND u.email_verified) THEN RETURN NULL; END IF;
 RETURN p;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $verify$;
REVOKE ALL ON FUNCTION unitrally_security.verified_context() FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
CREATE FUNCTION unitrally_security.authorize(wanted_company uuid,wanted_property uuid,wanted_permission text,wanted_floor uuid DEFAULT NULL,wanted_block uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $verify$
DECLARE p jsonb;
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR wanted_company IS NULL OR wanted_permission IS NULL OR p->>4<>wanted_company::text OR p->>5<>wanted_permission THEN RETURN false; END IF;
 IF wanted_permission NOT IN ('property.read','property.create','property.update','property.archive','property.restore','unit.read','unit.create','unit.update','unit.archive','unit.restore','company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage','property.access.delegate','dashboard.executive.read','dashboard.property.read') THEN RETURN false; END IF;
 IF wanted_floor IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM public.floors f WHERE f.id=wanted_floor AND f.company_id=wanted_company AND f.property_id=wanted_property AND f.archived_at IS NULL
  AND (f.block_id IS NULL OR EXISTS(SELECT 1 FROM public.blocks b WHERE b.id=f.block_id AND b.company_id=f.company_id AND b.property_id=f.property_id AND b.archived_at IS NULL))) THEN RETURN false; END IF;
 IF wanted_block IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.blocks b WHERE b.id=wanted_block AND b.company_id=wanted_company AND b.property_id=wanted_property AND b.archived_at IS NULL) THEN RETURN false; END IF;
 RETURN EXISTS (
 SELECT 1 FROM unitrally_auth.session s
 JOIN unitrally_auth."user" u ON u.id=s.user_id AND u.email_verified
 JOIN public.profiles pr ON pr.auth_subject=u.id AND pr.auth_issuer='unitrally:better-auth' AND pr.suspended_at IS NULL
 JOIN public.company_memberships m ON m.user_id=pr.id AND m.company_id=wanted_company
 JOIN public.companies c ON c.id=m.company_id AND c.suspended_at IS NULL AND c.archived_at IS NULL
 JOIN public.membership_roles g ON g.membership_id=m.id AND g.company_id=m.company_id
 JOIN public.roles r ON r.id=g.role_id AND r.company_id=g.company_id AND r.archived_at IS NULL
 JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=r.company_id AND rp.permission_key=wanted_permission
 JOIN public.permissions perm ON perm.key=rp.permission_key AND perm.catalog_version=1
 WHERE s.id=p->>3 AND s.user_id=p->>2 AND s.expires_at>statement_timestamp()
 AND m.suspended_at IS NULL AND m.revoked_at IS NULL AND m.valid_from<=statement_timestamp() AND (m.valid_to IS NULL OR m.valid_to>statement_timestamp())
 AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_to IS NULL OR g.valid_to>statement_timestamp())
 AND ((g.scope_type='company' AND g.property_id IS NULL) OR (wanted_property IS NOT NULL AND g.scope_type='property' AND g.property_id=wanted_property AND wanted_permission NOT LIKE 'company.%' AND wanted_permission NOT IN ('property.create','property.access.manage','dashboard.executive.read')))
 AND (wanted_property IS NULL OR EXISTS(SELECT 1 FROM public.properties b WHERE b.id=wanted_property AND b.company_id=wanted_company AND b.archived_at IS NULL))
 );
EXCEPTION WHEN OTHERS THEN RETURN false;
END $verify$;
REVOKE ALL ON FUNCTION unitrally_security.authorize(uuid,uuid,text,uuid,uuid) FROM PUBLIC,unitrally_auth_runtime;
GRANT USAGE ON SCHEMA unitrally_security TO unitrally_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.authorize(uuid,uuid,text,uuid,uuid) TO unitrally_runtime;
-- Only SELECT for hierarchy. No membership/grant/audit mutation authority.
GRANT SELECT ON public.properties,public.blocks,public.floors,public.units TO unitrally_runtime;
CREATE POLICY runtime_read ON public.properties FOR SELECT TO unitrally_runtime
 USING(archived_at IS NULL AND unitrally_security.authorize(company_id,id,'property.read'));
CREATE POLICY runtime_read ON public.blocks FOR SELECT TO unitrally_runtime
 USING(archived_at IS NULL AND unitrally_security.authorize(company_id,property_id,'property.read',NULL,id));
CREATE POLICY runtime_read ON public.floors FOR SELECT TO unitrally_runtime
 USING(archived_at IS NULL AND unitrally_security.authorize(company_id,property_id,'property.read',id,NULL));
CREATE POLICY runtime_read ON public.units FOR SELECT TO unitrally_runtime
 USING(archived_at IS NULL AND unitrally_security.authorize(company_id,property_id,'unit.read',floor_id,NULL));
-- Trusted Auth credential controls sessions/credentials ONLY, never company access.
GRANT CONNECT ON DATABASE neondb TO unitrally_auth_runtime;
GRANT USAGE ON SCHEMA unitrally_auth TO unitrally_auth_runtime;
DO $auth$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['account','session','user','verification'] LOOP
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE unitrally_auth.%I TO unitrally_auth_runtime',t);
  EXECUTE format('CREATE POLICY trusted_auth_adapter ON unitrally_auth.%I TO unitrally_auth_runtime USING(true) WITH CHECK(true)',t);
 END LOOP;
END $auth$;
-- Remove temporary SET/INHERIT access after ownership assignment. PostgreSQL may
-- retain the provider-granted creator ADMIN membership with SET/INHERIT false;
-- the trusted migration operator can administer roles, never an application role.
GRANT USAGE,CREATE ON SCHEMA unitrally_security TO unitrally_policy_owner;
ALTER TABLE unitrally_security.context_keys OWNER TO unitrally_policy_owner;
ALTER FUNCTION unitrally_security.authorize(uuid,uuid,text,uuid,uuid) OWNER TO unitrally_policy_owner;
ALTER FUNCTION unitrally_security.verified_context() OWNER TO unitrally_policy_owner;
ALTER SCHEMA unitrally_security OWNER TO unitrally_policy_owner;
REVOKE unitrally_policy_owner FROM neondb_owner;
DO $post$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto' AND e.extversion='1.4' AND n.nspname='unitrally_crypto' AND pg_get_userbyid(e.extowner)='neondb_owner')
 OR has_schema_privilege('unitrally_runtime','unitrally_crypto','USAGE')
 OR has_schema_privilege('unitrally_auth_runtime','unitrally_crypto','USAGE')
 OR COALESCE(has_function_privilege('unitrally_runtime',(SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security' AND p.proname='verified_context' AND p.pronargs=0),'EXECUTE'),true)
 OR COALESCE(has_table_privilege('unitrally_auth_runtime',(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='unitrally_security' AND c.relname='context_keys'),'SELECT'),true)
 THEN RAISE EXCEPTION 'Verifier/crypto/key boundary failed'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_depend d ON d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.refclassid='pg_extension'::regclass AND d.deptype='e'
 JOIN pg_extension e ON e.oid=d.refobjid JOIN pg_roles r ON r.oid=p.proowner JOIN pg_language l ON l.oid=p.prolang
 WHERE e.extname='pgcrypto' AND (p.proowner<>10 OR NOT r.rolsuper OR p.prosecdef OR l.lanname<>'c'))
 THEN RAISE EXCEPTION 'Unreviewed pgcrypto function ownership'; END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member IN
  (SELECT oid FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_policy_owner')))
  OR pg_has_role('neondb_owner','unitrally_policy_owner','SET')
  OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_policy_owner')
   AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication))
 THEN RAISE EXCEPTION 'Restricted role attributes/memberships failed'; END IF;
END $post$;
COMMIT;
