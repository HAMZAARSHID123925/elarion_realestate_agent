-- OFFLINE REVIEW ONLY. Separate from the applied migrations and Package B/TEMP.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
DO $gate$ BEGIN IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'M2B_PREPARE_NOLOGIN' OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner' OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904' OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv' THEN RAISE EXCEPTION 'OFFLINE CANDIDATE'; END IF; END $gate$;
GRANT unitrally_policy_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
SET ROLE unitrally_policy_owner;
GRANT USAGE,CREATE ON SCHEMA unitrally_security TO neondb_owner;
CREATE POLICY key_locker ON unitrally_security.context_keys FOR UPDATE TO unitrally_policy_owner USING(true) WITH CHECK(false);
SET ROLE neondb_owner;
-- Explicit stored grant intervals; no inferred duration/default operational grant.
-- Existing invitation intents need manual review; never silently backfill authority.
DO $empty$ BEGIN IF EXISTS(SELECT 1 FROM public.invitation_grants) THEN RAISE EXCEPTION 'Existing intents require interval review'; END IF; END $empty$;
ALTER TABLE public.invitation_grants ADD COLUMN grant_valid_from timestamptz NOT NULL;
ALTER TABLE public.invitation_grants ADD COLUMN grant_valid_to timestamptz;
ALTER TABLE public.invitation_grants ADD CONSTRAINT invitation_grant_dates CHECK(
 isfinite(grant_valid_from) AND (grant_valid_to IS NULL OR (isfinite(grant_valid_to) AND grant_valid_to>grant_valid_from)));
CREATE ROLE unitrally_access_owner NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
GRANT unitrally_access_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
GRANT USAGE ON SCHEMA public,unitrally_crypto TO unitrally_access_owner;
SET ROLE unitrally_policy_owner;
GRANT USAGE ON SCHEMA unitrally_security TO unitrally_access_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.verified_context() TO unitrally_access_owner;
SET ROLE neondb_owner;
-- Allow only the NOLOGIN verifier owner to acquire row locks protecting session/key
-- checks. WITH CHECK false prevents ordinary update statements under these policies.
GRANT UPDATE(id) ON unitrally_auth.session,unitrally_auth."user" TO unitrally_policy_owner;
CREATE POLICY identity_locker ON unitrally_auth.session FOR UPDATE TO unitrally_policy_owner USING(true) WITH CHECK(false);
CREATE POLICY identity_locker ON unitrally_auth."user" FOR UPDATE TO unitrally_policy_owner USING(true) WITH CHECK(false);
CREATE FUNCTION unitrally_security.lock_identity() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE
SET search_path=pg_catalog,pg_temp AS $lock$
DECLARE p jsonb;
BEGIN
 p:=unitrally_security.verified_context(); IF p IS NULL THEN RETURN NULL; END IF;
 PERFORM 1 FROM unitrally_security.context_keys WHERE key_id=p->>1 FOR SHARE;
 PERFORM 1 FROM unitrally_auth.session s JOIN unitrally_auth."user" u ON u.id=s.user_id WHERE s.id=p->>3 AND u.id=p->>2 FOR SHARE OF s,u;
 RETURN unitrally_security.verified_context();
END $lock$;
REVOKE ALL ON FUNCTION unitrally_security.lock_identity() FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.lock_identity() TO unitrally_access_owner;
CREATE FUNCTION unitrally_security.verified_email() RETURNS text LANGUAGE sql SECURITY DEFINER VOLATILE
SET search_path=pg_catalog,pg_temp AS $email$
 SELECT u.email FROM unitrally_auth."user" u WHERE u.id=unitrally_security.verified_context()->>2 AND u.email_verified
$email$;
REVOKE ALL ON FUNCTION unitrally_security.verified_email() FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.verified_email() TO unitrally_access_owner;
CREATE FUNCTION unitrally_security.verified_display_name() RETURNS text LANGUAGE sql SECURITY DEFINER VOLATILE
SET search_path=pg_catalog,pg_temp AS $name$
 SELECT u.name FROM unitrally_auth."user" u WHERE u.id=unitrally_security.verified_context()->>2 AND u.email_verified
$name$;
REVOKE ALL ON FUNCTION unitrally_security.verified_display_name() FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.verified_display_name() TO unitrally_access_owner;
DO $acl$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['companies','properties','profiles','company_memberships','membership_roles','roles','role_permissions','permissions','invitations','invitation_grants','delegation_authorities','delegation_allowed_roles','delegation_allowed_permissions'] LOOP
  EXECUTE format('GRANT SELECT ON TABLE public.%I TO unitrally_access_owner',t);
  EXECUTE format('CREATE POLICY access_reader ON public.%I FOR SELECT TO unitrally_access_owner USING(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['profiles','company_memberships','membership_roles','audit_events'] LOOP
  EXECUTE format('GRANT INSERT ON TABLE public.%I TO unitrally_access_owner',t);
  EXECUTE format('CREATE POLICY access_insert ON public.%I FOR INSERT TO unitrally_access_owner WITH CHECK(true)',t);
 END LOOP;
END $acl$;
GRANT UPDATE(consumed_at,accepted_by,updated_at) ON public.invitations TO unitrally_access_owner;
CREATE POLICY access_consume ON public.invitations FOR UPDATE TO unitrally_access_owner USING(true) WITH CHECK(true);

CREATE FUNCTION unitrally_security.accept_invitation(capability text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $accept$
DECLARE p jsonb; inv public.invitations%ROWTYPE; actor uuid; target_member uuid; g record;
 admin_invite boolean; actor_email text; digest text; now_at timestamptz;
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR p->>5<>'invitation.accept' OR capability!~'^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 digest:=encode(unitrally_crypto.digest(convert_to('unitrally:invitation:v1','UTF8')||decode('00','hex')||convert_to(capability,'UTF8'),'sha256'),'hex');
 IF NOT EXISTS(SELECT 1 FROM public.invitations WHERE token_digest=digest AND company_id=(p->>4)::uuid) THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 -- All company authority/lifecycle writers MUST use this same key before row locks.
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>4,72461));
 p:=unitrally_security.lock_identity(); now_at:=clock_timestamp();
 IF p IS NULL THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT inv FROM public.invitations WHERE token_digest=digest AND company_id=(p->>4)::uuid FOR UPDATE;
 actor_email:=unitrally_security.verified_email();
 IF inv.consumed_at IS NOT NULL OR inv.revoked_at IS NOT NULL OR inv.superseded_at IS NOT NULL OR inv.expires_at<=now_at
 OR actor_email IS NULL OR actor_email!~'^[!-~]+@[!-~]+$' OR lower(btrim(inv.recipient_email))<>lower(actor_email)
 OR NOT EXISTS(SELECT 1 FROM public.companies WHERE id=inv.company_id AND archived_at IS NULL AND suspended_at IS NULL)
 THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 -- Resolve STORED inviter and current authority; recipient never supplies inviter/grants.
 IF NOT EXISTS(SELECT 1 FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id
 WHERE m.id=inv.inviter_membership_id AND m.company_id=inv.company_id AND m.suspended_at IS NULL AND m.revoked_at IS NULL
 AND m.valid_from<=now_at AND (m.valid_to IS NULL OR m.valid_to>now_at) AND pr.suspended_at IS NULL)
 THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 admin_invite:=EXISTS(SELECT 1 FROM public.membership_roles r JOIN public.roles live ON live.id=r.role_id AND live.company_id=r.company_id AND live.archived_at IS NULL JOIN public.role_permissions rp ON rp.role_id=r.role_id AND rp.company_id=r.company_id
 WHERE r.membership_id=inv.inviter_membership_id AND r.company_id=inv.company_id AND r.scope_type='company' AND rp.permission_key='company.members.invite'
 AND r.revoked_at IS NULL AND r.valid_from<=now_at AND (r.valid_to IS NULL OR r.valid_to>now_at));
 IF NOT EXISTS(SELECT 1 FROM public.invitation_grants WHERE invitation_id=inv.id AND company_id=inv.company_id) THEN RAISE EXCEPTION 'Invitation has no grants'; END IF;
 FOR g IN SELECT ig.* FROM public.invitation_grants ig JOIN public.roles r ON r.id=ig.role_id AND r.company_id=ig.company_id
 WHERE ig.invitation_id=inv.id AND ig.company_id=inv.company_id AND r.archived_at IS NULL LOOP
  IF g.grant_valid_to IS NOT NULL AND g.grant_valid_to<=now_at THEN RAISE EXCEPTION 'Expired grant intent'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.role_permissions WHERE role_id=g.role_id AND company_id=g.company_id)
   OR EXISTS(SELECT 1 FROM public.role_permissions rp JOIN public.permissions perm ON perm.key=rp.permission_key
    WHERE rp.role_id=g.role_id AND rp.company_id=g.company_id AND (perm.catalog_version<>1 OR perm.key NOT IN
    ('property.read','property.create','property.update','property.archive','property.restore','unit.read','unit.create','unit.update','unit.archive','unit.restore','company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage','property.access.delegate','dashboard.executive.read','dashboard.property.read')))
   THEN RAISE EXCEPTION 'Role contents require approval'; END IF;
  IF g.scope_type='property' AND NOT EXISTS(SELECT 1 FROM public.properties WHERE id=g.property_id AND company_id=inv.company_id AND archived_at IS NULL) THEN RAISE EXCEPTION 'Inactive property'; END IF;
  IF admin_invite THEN
   IF NOT EXISTS(SELECT 1 FROM public.membership_roles mr JOIN public.roles live ON live.id=mr.role_id AND live.company_id=mr.company_id AND live.archived_at IS NULL JOIN public.role_permissions rp ON rp.role_id=mr.role_id AND rp.company_id=mr.company_id
    WHERE mr.membership_id=inv.inviter_membership_id AND mr.company_id=inv.company_id AND mr.scope_type='company'
    AND rp.permission_key=CASE WHEN g.scope_type='company' THEN 'company.roles.manage' ELSE 'property.access.manage' END
    AND mr.revoked_at IS NULL AND mr.valid_from<=now_at AND (mr.valid_to IS NULL OR mr.valid_to>now_at)) THEN RAISE EXCEPTION 'Inviter authority revoked'; END IF;
  ELSE
   IF g.scope_type<>'property' OR NOT EXISTS(
    SELECT 1 FROM public.delegation_authorities d JOIN public.delegation_allowed_roles ar ON ar.company_id=d.company_id AND ar.delegation_id=d.id AND ar.role_id=g.role_id
    WHERE d.company_id=inv.company_id AND d.membership_id=inv.inviter_membership_id AND d.property_id=g.property_id AND d.revoked_at IS NULL
    AND d.valid_from<=now_at AND (d.valid_to IS NULL OR d.valid_to>now_at)
    AND EXISTS(SELECT 1 FROM public.membership_roles mr JOIN public.roles live ON live.id=mr.role_id AND live.company_id=mr.company_id AND live.archived_at IS NULL JOIN public.role_permissions rp ON rp.role_id=mr.role_id AND rp.company_id=mr.company_id
     WHERE mr.membership_id=d.membership_id AND mr.company_id=d.company_id AND mr.scope_type='property' AND mr.property_id=d.property_id
     AND rp.permission_key='property.access.delegate' AND mr.revoked_at IS NULL AND mr.valid_from<=now_at AND (mr.valid_to IS NULL OR mr.valid_to>now_at))
    AND NOT EXISTS(SELECT 1 FROM public.role_permissions target WHERE target.role_id=g.role_id AND target.company_id=g.company_id AND (
     target.permission_key LIKE 'company.%' OR target.permission_key IN ('property.create','property.access.manage','property.access.delegate','dashboard.executive.read','audit.read')
     OR NOT EXISTS(SELECT 1 FROM public.delegation_allowed_permissions ap WHERE ap.company_id=d.company_id AND ap.delegation_id=d.id AND ap.permission_key=target.permission_key)
     OR NOT EXISTS(SELECT 1 FROM public.membership_roles own JOIN public.roles live ON live.id=own.role_id AND live.company_id=own.company_id AND live.archived_at IS NULL JOIN public.role_permissions op ON op.role_id=own.role_id AND op.company_id=own.company_id
      WHERE own.membership_id=d.membership_id AND own.company_id=d.company_id AND (own.scope_type='company' OR own.property_id=d.property_id)
      AND op.permission_key=target.permission_key AND own.revoked_at IS NULL AND own.valid_from<=now_at AND (own.valid_to IS NULL OR own.valid_to>now_at)))))
    THEN RAISE EXCEPTION 'Delegation ceiling denied'; END IF;
  END IF;
 END LOOP;
 -- Archived/missing roles must not disappear silently from the validation loop.
 IF EXISTS(SELECT 1 FROM public.invitation_grants ig LEFT JOIN public.roles r ON r.id=ig.role_id AND r.company_id=ig.company_id
 WHERE ig.invitation_id=inv.id AND (r.id IS NULL OR r.archived_at IS NOT NULL)) THEN RAISE EXCEPTION 'Inactive role'; END IF;
 SELECT id INTO actor FROM public.profiles WHERE auth_subject=p->>2 AND auth_issuer='unitrally:better-auth' AND suspended_at IS NULL;
 IF actor IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.profiles WHERE auth_subject=p->>2) THEN RAISE EXCEPTION 'Profile requires administrator review'; END IF;
  INSERT INTO public.profiles(auth_subject,auth_issuer,display_name) VALUES(p->>2,'unitrally:better-auth',unitrally_security.verified_display_name()) RETURNING id INTO actor;
 END IF;
 IF EXISTS(SELECT 1 FROM public.company_memberships WHERE id=inv.inviter_membership_id AND user_id=actor) THEN RAISE EXCEPTION 'Self grant denied'; END IF;
 IF EXISTS(SELECT 1 FROM public.company_memberships WHERE user_id=actor AND company_id<>inv.company_id)
 THEN RAISE EXCEPTION 'Multi-company eligibility requires separate approval'; END IF;
 SELECT id INTO target_member FROM public.company_memberships WHERE company_id=inv.company_id AND user_id=actor AND suspended_at IS NULL AND revoked_at IS NULL
 AND valid_from<=now_at AND (valid_to IS NULL OR valid_to>now_at);
 IF target_member IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.company_memberships WHERE company_id=inv.company_id AND user_id=actor) THEN RAISE EXCEPTION 'Membership requires administrator review'; END IF;
  INSERT INTO public.company_memberships(company_id,user_id,valid_from) VALUES(inv.company_id,actor,now_at) RETURNING id INTO target_member;
 END IF;
 INSERT INTO public.membership_roles(company_id,membership_id,role_id,scope_type,property_id,granted_by,valid_from,valid_to)
 SELECT inv.company_id,target_member,ig.role_id,ig.scope_type,ig.property_id,m.user_id,ig.grant_valid_from,ig.grant_valid_to
 FROM public.invitation_grants ig JOIN public.company_memberships m ON m.id=inv.inviter_membership_id
 WHERE ig.invitation_id=inv.id;
 UPDATE public.invitations SET consumed_at=now_at,accepted_by=actor,updated_at=now_at WHERE id=inv.id;
 INSERT INTO public.audit_events(company_id,actor_type,actor_id,action,entity_type,entity_id)
 VALUES(inv.company_id,'profile',actor::text,'invitation.accept','invitation',inv.id::text);
 RETURN target_member;
END $accept$;
REVOKE ALL ON FUNCTION unitrally_security.accept_invitation(text) FROM PUBLIC,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.accept_invitation(text) TO unitrally_runtime;
SET ROLE unitrally_policy_owner;
GRANT CREATE ON SCHEMA unitrally_security TO unitrally_access_owner;
SET ROLE neondb_owner;
ALTER FUNCTION unitrally_security.lock_identity() OWNER TO unitrally_policy_owner;
ALTER FUNCTION unitrally_security.verified_email() OWNER TO unitrally_policy_owner;
ALTER FUNCTION unitrally_security.verified_display_name() OWNER TO unitrally_policy_owner;
ALTER FUNCTION unitrally_security.accept_invitation(text) OWNER TO unitrally_access_owner;
REVOKE unitrally_access_owner FROM neondb_owner;
SET ROLE unitrally_policy_owner;
REVOKE CREATE ON SCHEMA unitrally_security FROM unitrally_access_owner;
REVOKE USAGE,CREATE ON SCHEMA unitrally_security FROM neondb_owner;
SET ROLE neondb_owner;
REVOKE unitrally_policy_owner FROM neondb_owner;
DO $post$ BEGIN
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security')<>6
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security'
  AND p.proname NOT IN ('authorize','accept_invitation') AND has_function_privilege('unitrally_runtime',p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Unexpected helper execution exposure'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_policy_owner','unitrally_access_owner')
 AND (rolcanlogin OR rolsuper OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member IN (SELECT oid FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_policy_owner','unitrally_access_owner')))
 OR pg_has_role('neondb_owner','unitrally_policy_owner','SET') OR pg_has_role('neondb_owner','unitrally_access_owner','SET')
 OR has_schema_privilege('unitrally_access_owner','unitrally_security','CREATE')
 OR COALESCE(has_function_privilege('unitrally_runtime',(SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security' AND p.proname='verified_context' AND p.pronargs=0),'EXECUTE'),true)
 OR COALESCE(has_function_privilege('unitrally_runtime',(SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security' AND p.proname='verified_email' AND p.pronargs=0),'EXECUTE'),true)
 OR COALESCE(has_function_privilege('unitrally_runtime',(SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security' AND p.proname='lock_identity' AND p.pronargs=0),'EXECUTE'),true)
 OR has_table_privilege('unitrally_runtime','public.company_memberships','INSERT,UPDATE,DELETE')
 OR has_table_privilege('unitrally_runtime','public.audit_events','INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'Access helper boundary failed'; END IF;
END $post$;
COMMIT;
