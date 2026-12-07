-- OFFLINE CANDIDATE: depends on reviewed Milestones A and B; no live authorization.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
DO $gate$ BEGIN
 IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'MILESTONE_C_REVIEWED' OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904' OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv' THEN RAISE EXCEPTION 'OFFLINE CANDIDATE'; END IF;
END $gate$;
DO $prerequisite$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_buildings' AND p.proname='allowed' AND pg_get_userbyid(p.proowner)='unitrally_building_owner')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_staff_owner') OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='unitrally_staff') THEN RAISE EXCEPTION 'Prerequisite/conflict requires reconciliation'; END IF;
END $prerequisite$;
CREATE ROLE unitrally_staff_owner NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
GRANT unitrally_staff_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
CREATE SCHEMA unitrally_staff AUTHORIZATION unitrally_staff_owner;
SET ROLE unitrally_staff_owner;
REVOKE ALL ON SCHEMA unitrally_staff FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SET ROLE neondb_owner;
GRANT USAGE ON SCHEMA public,unitrally_auth TO unitrally_staff_owner;
GRANT SELECT(id,user_id,expires_at) ON unitrally_auth.session TO unitrally_staff_owner;
GRANT SELECT(id,email_verified) ON unitrally_auth."user" TO unitrally_staff_owner;
CREATE POLICY staff_session_reader ON unitrally_auth.session FOR SELECT TO unitrally_staff_owner USING(true);
CREATE POLICY staff_verified_reader ON unitrally_auth."user" FOR SELECT TO unitrally_staff_owner USING(true);
GRANT unitrally_policy_owner,unitrally_building_owner,unitrally_onboarding_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
SET ROLE unitrally_policy_owner;
GRANT USAGE ON SCHEMA unitrally_security TO unitrally_staff_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.verified_context(),unitrally_security.lock_identity() TO unitrally_staff_owner;
SET ROLE unitrally_building_owner;
GRANT USAGE ON SCHEMA unitrally_buildings TO unitrally_staff_owner;
GRANT EXECUTE ON FUNCTION unitrally_buildings.allowed(uuid,uuid,text) TO unitrally_staff_owner;
SET ROLE unitrally_onboarding_owner;
GRANT USAGE ON SCHEMA unitrally_onboarding TO unitrally_staff_owner;
GRANT EXECUTE ON FUNCTION unitrally_onboarding.may_assign(uuid,uuid,uuid) TO unitrally_staff_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.issue_invitation(uuid,text,text,uuid,uuid,timestamptz,timestamptz,timestamptz),unitrally_security.revoke_invitation(uuid),unitrally_security.revoke_membership(uuid) TO unitrally_staff_owner;
SET ROLE neondb_owner;
DO $acl$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['companies','properties','blocks','floors','units','profiles','company_memberships','membership_roles','roles','role_permissions','permissions','invitations','invitation_grants','delegation_authorities','delegation_allowed_roles','delegation_allowed_permissions'] LOOP
  EXECUTE format('GRANT SELECT ON public.%I TO unitrally_staff_owner',t);
  EXECUTE format('CREATE POLICY staff_reader ON public.%I FOR SELECT TO unitrally_staff_owner USING(true)',t);
 END LOOP;
END $acl$;
GRANT INSERT ON public.membership_roles,public.audit_events TO unitrally_staff_owner;
CREATE POLICY staff_grant_insert ON public.membership_roles FOR INSERT TO unitrally_staff_owner WITH CHECK(true);
CREATE POLICY staff_audit_insert ON public.audit_events FOR INSERT TO unitrally_staff_owner WITH CHECK(true);
GRANT UPDATE(revoked_at,updated_at) ON public.membership_roles TO unitrally_staff_owner;
CREATE POLICY staff_grant_remove ON public.membership_roles FOR UPDATE TO unitrally_staff_owner USING(true) WITH CHECK(true);
GRANT UPDATE(suspended_at,authorization_version,updated_at) ON public.company_memberships TO unitrally_staff_owner;
CREATE POLICY staff_membership_change ON public.company_memberships FOR UPDATE TO unitrally_staff_owner USING(true) WITH CHECK(true);
GRANT UPDATE(superseded_at,updated_at) ON public.invitations TO unitrally_staff_owner;
CREATE POLICY staff_supersede ON public.invitations FOR UPDATE TO unitrally_staff_owner USING(true) WITH CHECK(true);
GRANT REFERENCES(company_id,id) ON public.invitations TO unitrally_staff_owner;
SET ROLE unitrally_staff_owner;
CREATE TABLE unitrally_staff.invitation_outbox(
 company_id uuid NOT NULL,request_id uuid PRIMARY KEY,key_id text NOT NULL CHECK(key_id ~ '^[A-Za-z0-9_-]{1,32}$'),
 nonce bytea NOT NULL CHECK(octet_length(nonce)=12),ciphertext bytea NOT NULL CHECK(octet_length(ciphertext) BETWEEN 1 AND 4096),tag bytea NOT NULL CHECK(octet_length(tag)=16),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),FOREIGN KEY(company_id,request_id) REFERENCES public.invitations(company_id,id)
);
ALTER TABLE unitrally_staff.invitation_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE unitrally_staff.invitation_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY outbox_insert ON unitrally_staff.invitation_outbox FOR INSERT TO unitrally_staff_owner WITH CHECK(true);
CREATE POLICY outbox_read ON unitrally_staff.invitation_outbox FOR SELECT TO unitrally_staff_owner USING(true);

CREATE FUNCTION unitrally_staff.context(c uuid,purpose text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE p jsonb; BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR c IS NULL OR purpose IS NULL OR p->>4<>c::text OR p->>5<>purpose THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(c::text,72461)); p:=unitrally_security.lock_identity();
 IF p IS NULL OR (p->>10)::bigint<=floor(extract(epoch FROM clock_timestamp()))::bigint OR NOT EXISTS(SELECT 1 FROM unitrally_auth.session WHERE id=p->>3 AND user_id=p->>2 AND expires_at>clock_timestamp()) THEN RAISE EXCEPTION 'Access expired' USING ERRCODE='42501'; END IF;
 RETURN p;
END $f$;
CREATE FUNCTION unitrally_staff.may_assign(c uuid,r uuid,b uuid,delegated boolean) RETURNS boolean LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
 SELECT b IS NOT NULL AND EXISTS(SELECT 1 FROM public.properties WHERE id=b AND company_id=c AND archived_at IS NULL)
 AND EXISTS(SELECT 1 FROM public.roles WHERE id=r AND company_id=c AND archived_at IS NULL)
 AND EXISTS(SELECT 1 FROM public.role_permissions WHERE company_id=c AND role_id=r)
 AND NOT EXISTS(SELECT 1 FROM public.role_permissions rp LEFT JOIN public.permissions p ON p.key=rp.permission_key AND p.catalog_version=1 WHERE rp.company_id=c AND rp.role_id=r AND (p.key IS NULL OR rp.permission_key LIKE 'company.%' OR rp.permission_key IN ('property.create','property.access.manage','dashboard.executive.read','audit.read') OR delegated AND rp.permission_key='property.access.delegate'))
 AND CASE WHEN delegated THEN unitrally_buildings.allowed(c,b,'property.access.delegate') AND unitrally_onboarding.may_assign(c,r,b)
 AND NOT EXISTS(SELECT 1 FROM public.role_permissions rp WHERE rp.company_id=c AND rp.role_id=r AND NOT unitrally_buildings.allowed(c,b,rp.permission_key))
 AND EXISTS(SELECT 1 FROM public.delegation_authorities d JOIN public.company_memberships m ON m.company_id=c AND m.id=d.membership_id JOIN public.profiles pr ON pr.id=m.user_id JOIN public.delegation_allowed_roles ar ON ar.company_id=c AND ar.delegation_id=d.id AND ar.role_id=r WHERE d.company_id=c AND d.property_id=b AND pr.auth_subject=unitrally_security.verified_context()->>2 AND d.revoked_at IS NULL AND d.valid_from<=clock_timestamp() AND (d.valid_to IS NULL OR d.valid_to>clock_timestamp()) AND NOT EXISTS(SELECT 1 FROM public.role_permissions rp WHERE rp.company_id=c AND rp.role_id=r AND NOT EXISTS(SELECT 1 FROM public.delegation_allowed_permissions ap WHERE ap.company_id=c AND ap.delegation_id=d.id AND ap.permission_key=rp.permission_key)))
 ELSE unitrally_buildings.allowed(c,NULL,'property.access.manage') END
$f$;
CREATE FUNCTION unitrally_staff.snapshot(q jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE p jsonb;c uuid;b uuid;mode text;actor_member uuid;target uuid;pg integer;sz integer;directory boolean;items jsonb;total bigint;invites jsonb;choices jsonb;props jsonb;can_invite boolean;can_assign boolean;
BEGIN
 c:=(q->>'companyId')::uuid;b:=(q->>'propertyId')::uuid;mode:=q->>'mode';target:=(q->>'targetId')::uuid;pg:=(q->>'page')::integer;sz:=(q->>'pageSize')::integer;
 IF mode IS NULL OR mode NOT IN ('company','property') OR pg IS NULL OR pg<1 OR pg>100000 OR sz IS NULL OR sz<1 OR sz>50 OR length(q->>'search')>200 THEN RAISE EXCEPTION 'Invalid query'; END IF;
 p:=unitrally_staff.context(c,CASE WHEN mode='company' THEN 'company.members.read' ELSE 'property.access.delegate' END);
 directory:=mode='company' AND unitrally_buildings.allowed(c,NULL,'company.members.read');
 SELECT m.id INTO actor_member FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id WHERE m.company_id=c AND pr.auth_subject=p->>2 AND pr.auth_issuer='unitrally:better-auth';
 IF mode='company' AND NOT directory OR mode='property' AND (b IS NULL OR NOT unitrally_buildings.allowed(c,b,'property.access.delegate') OR NOT EXISTS(SELECT 1 FROM public.delegation_authorities WHERE company_id=c AND membership_id=actor_member AND property_id=b AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_to IS NULL OR valid_to>clock_timestamp())) OR NOT EXISTS(SELECT 1 FROM public.properties WHERE id=b AND company_id=c AND archived_at IS NULL)) THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 WITH visible AS (
 SELECT m.*,pr.display_name,pr.suspended_at AS profile_suspended FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id
 WHERE m.company_id=c AND (directory OR m.id=target AND m.id<>actor_member AND m.revoked_at IS NULL AND m.suspended_at IS NULL AND pr.suspended_at IS NULL AND m.valid_from<=clock_timestamp() AND (m.valid_to IS NULL OR m.valid_to>clock_timestamp()))
 AND (target IS NULL OR m.id=target) AND strpos(lower(pr.display_name),lower(coalesce(q->>'search','')))>0
 ), page AS(SELECT * FROM visible ORDER BY display_name COLLATE "C",id LIMIT sz OFFSET (pg-1)*sz)
 SELECT (SELECT count(*) FROM visible),coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'displayName',m.display_name,'state',CASE WHEN m.revoked_at IS NOT NULL THEN 'revoked' WHEN m.suspended_at IS NOT NULL OR m.profile_suspended IS NOT NULL THEN 'suspended' WHEN m.valid_from>clock_timestamp() THEN 'scheduled' WHEN m.valid_to<=clock_timestamp() THEN 'expired' ELSE 'active' END,'version',m.authorization_version,'grants',coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'roleId',g.role_id,'roleName',r.name,'propertyId',g.property_id,'propertyName',bp.name,'validFrom',g.valid_from,'validTo',g.valid_to,'state',CASE WHEN g.revoked_at IS NOT NULL OR r.archived_at IS NOT NULL OR bp.archived_at IS NOT NULL THEN 'revoked' WHEN g.valid_from>clock_timestamp() THEN 'scheduled' WHEN g.valid_to<=clock_timestamp() THEN 'expired' ELSE 'active' END)) FROM public.membership_roles g JOIN public.roles r ON r.id=g.role_id AND r.company_id=c LEFT JOIN public.properties bp ON bp.id=g.property_id AND bp.company_id=c WHERE g.company_id=c AND g.membership_id=m.id AND (directory OR g.property_id=b AND unitrally_staff.may_assign(c,g.role_id,b,true))),'[]'::jsonb))) FROM page m),'[]'::jsonb) INTO total,items;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'recipient',i.recipient_email,'propertyId',ig.property_id,'roleName',r.name,'expiresAt',i.expires_at,'state',CASE WHEN i.consumed_at IS NOT NULL THEN 'accepted' WHEN i.superseded_at IS NOT NULL THEN 'superseded' WHEN i.revoked_at IS NOT NULL THEN 'cancelled' WHEN i.expires_at<=clock_timestamp() THEN 'expired' ELSE 'pending' END) ORDER BY i.created_at DESC),'[]'::jsonb) INTO invites FROM (SELECT * FROM public.invitations WHERE company_id=c AND (directory OR inviter_membership_id=actor_member AND EXISTS(SELECT 1 FROM public.invitation_grants WHERE invitation_id=invitations.id AND company_id=c AND property_id=b)) ORDER BY created_at DESC,id LIMIT 50) i JOIN public.invitation_grants ig ON ig.company_id=c AND ig.invitation_id=i.id JOIN public.roles r ON r.company_id=c AND r.id=ig.role_id WHERE directory OR ig.property_id=b;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id),'[]'::jsonb) INTO choices FROM public.roles r WHERE r.company_id=c AND r.archived_at IS NULL AND ((b IS NOT NULL AND unitrally_staff.may_assign(c,r.id,b,mode='property')) OR b IS NULL AND directory AND unitrally_onboarding.may_assign(c,r.id,NULL));
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id),'[]'::jsonb) INTO props FROM public.properties bp WHERE bp.company_id=c AND bp.archived_at IS NULL AND (directory OR bp.id=b);
 can_assign:=CASE WHEN mode='company' THEN unitrally_buildings.allowed(c,NULL,'property.access.manage') ELSE true END;
 can_invite:=CASE WHEN mode='company' THEN unitrally_buildings.allowed(c,NULL,'company.members.invite') ELSE true END;
 RETURN jsonb_build_object('companyId',c,'mode',mode,'propertyId',b,'members',items,'total',total,'page',pg,'pageSize',sz,'invitations',invites,'roles',choices,'properties',props,'capabilities',jsonb_build_object('directory',directory,'invite',can_invite,'assign',can_assign,'manage',directory AND unitrally_buildings.allowed(c,NULL,'company.members.manage') AND unitrally_buildings.allowed(c,NULL,'company.roles.manage')),'auditAvailable',false);
END $f$;

CREATE FUNCTION unitrally_staff.has_administrator(c uuid,excluded uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
 SELECT EXISTS(SELECT m.id FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id AND pr.auth_issuer='unitrally:better-auth' AND pr.suspended_at IS NULL
 JOIN unitrally_auth."user" au ON au.id=pr.auth_subject AND au.email_verified
 JOIN public.membership_roles g ON g.company_id=c AND g.membership_id=m.id AND g.scope_type='company'
 JOIN public.roles r ON r.company_id=c AND r.id=g.role_id AND r.archived_at IS NULL
 JOIN public.role_permissions rp ON rp.company_id=c AND rp.role_id=r.id JOIN public.permissions perm ON perm.key=rp.permission_key AND perm.catalog_version=1
 WHERE m.company_id=c AND (excluded IS NULL OR m.id<>excluded) AND m.revoked_at IS NULL AND m.suspended_at IS NULL AND m.valid_from<=clock_timestamp() AND (m.valid_to IS NULL OR m.valid_to>clock_timestamp())
 AND g.revoked_at IS NULL AND g.valid_from<=clock_timestamp() AND (g.valid_to IS NULL OR g.valid_to>clock_timestamp())
 GROUP BY m.id HAVING array_agg(DISTINCT rp.permission_key) @> ARRAY['company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage']::text[])
$f$;
CREATE FUNCTION unitrally_staff.mutate(q jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE p jsonb;c uuid;b uuid;op text;purpose text;delegated boolean;actor uuid;actor_member uuid;request uuid;target uuid;role_id uuid;from_at timestamptz;to_at timestamptz;m public.company_memberships%ROWTYPE;g public.membership_roles%ROWTYPE;i public.invitations%ROWTYPE;ig public.invitation_grants%ROWTYPE;affected uuid;version integer;
BEGIN
 c:=(q->>'companyId')::uuid;b:=(q->>'propertyId')::uuid;op:=q->>'operation';delegated:=(q->>'delegated')::boolean;request:=(q->>'requestId')::uuid;
 IF op IS NULL OR op NOT IN ('assign','remove','suspend','resume','revoke','invite','resend','cancel') OR delegated IS NULL OR request IS NULL OR delegated AND b IS NULL OR op IN ('suspend','resume','revoke') AND b IS NOT NULL THEN RAISE EXCEPTION 'Invalid command'; END IF;
 purpose:=CASE WHEN delegated THEN 'property.access.delegate' WHEN op IN ('invite','resend','cancel') THEN 'company.members.invite' WHEN op IN ('assign','remove') THEN 'property.access.manage' ELSE 'company.members.manage' END;
 p:=unitrally_staff.context(c,purpose);
 IF NOT unitrally_buildings.allowed(c,CASE WHEN delegated THEN b ELSE NULL END,purpose) THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 SELECT pr.id,cm.id INTO STRICT actor,actor_member FROM public.profiles pr JOIN public.company_memberships cm ON cm.user_id=pr.id WHERE cm.company_id=c AND pr.auth_subject=p->>2 AND pr.auth_issuer='unitrally:better-auth';
 IF op IN ('assign','suspend','resume','revoke') THEN
  SELECT * INTO m FROM public.company_memberships WHERE id=(q->>'membershipId')::uuid AND company_id=c FOR UPDATE;
  IF m.id IS NULL OR (q->>'expectedVersion')::integer IS NULL OR m.authorization_version<>(q->>'expectedVersion')::integer THEN RAISE EXCEPTION 'Stale membership' USING ERRCODE='P0002'; END IF;
 END IF;
 IF op='assign' THEN
  role_id:=(q->>'roleId')::uuid;from_at:=(q->>'validFrom')::timestamptz;to_at:=(q->>'validTo')::timestamptz;
  IF NOT unitrally_staff.may_assign(c,role_id,b,delegated) OR delegated AND m.id=actor_member OR m.suspended_at IS NOT NULL OR m.revoked_at IS NOT NULL OR m.valid_from>clock_timestamp() OR m.valid_to<=clock_timestamp() OR NOT EXISTS(SELECT 1 FROM public.profiles pr JOIN unitrally_auth."user" au ON au.id=pr.auth_subject AND au.email_verified WHERE pr.id=m.user_id AND pr.auth_issuer='unitrally:better-auth' AND pr.suspended_at IS NULL) THEN RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
  IF from_at IS NULL OR NOT isfinite(from_at) OR NOT q ? 'validTo' OR to_at IS NOT NULL AND (NOT isfinite(to_at) OR to_at<=from_at OR to_at<=clock_timestamp()) THEN RAISE EXCEPTION 'Invalid interval'; END IF;
  INSERT INTO public.membership_roles(id,company_id,membership_id,role_id,scope_type,property_id,granted_by,valid_from,valid_to) VALUES(request,c,m.id,role_id,'property',b,actor,from_at,to_at);
  UPDATE public.company_memberships SET authorization_version=authorization_version+1,updated_at=clock_timestamp() WHERE id=m.id AND company_id=c;affected:=request;
 ELSIF op='remove' THEN
  SELECT * INTO g FROM public.membership_roles WHERE id=(q->>'grantId')::uuid AND company_id=c FOR UPDATE;
  IF g.id IS NULL OR g.scope_type<>'property' OR g.property_id IS DISTINCT FROM b OR NOT unitrally_staff.may_assign(c,g.role_id,b,delegated) OR delegated AND g.membership_id=actor_member THEN RAISE EXCEPTION 'Removal denied' USING ERRCODE='42501'; END IF;
  UPDATE public.membership_roles SET revoked_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=g.id AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Grant already revoked' USING ERRCODE='P0002'; END IF;
  UPDATE public.company_memberships SET authorization_version=authorization_version+1,updated_at=clock_timestamp() WHERE id=g.membership_id AND company_id=c;affected:=g.id;
 ELSIF op IN ('suspend','resume','revoke') THEN
  IF delegated OR NOT unitrally_buildings.allowed(c,NULL,'company.roles.manage') OR nullif(btrim(q->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'Membership change denied' USING ERRCODE='42501'; END IF;
  IF op='revoke' THEN
   IF NOT unitrally_staff.has_administrator(c,m.id) THEN RAISE EXCEPTION 'Final administrator protection' USING ERRCODE='42501'; END IF;
   PERFORM unitrally_security.revoke_membership(m.id);
  ELSE
   IF m.revoked_at IS NOT NULL OR m.valid_to<=clock_timestamp() OR op='resume' AND (m.suspended_at IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles pr JOIN unitrally_auth."user" au ON au.id=pr.auth_subject AND au.email_verified WHERE pr.id=m.user_id AND pr.auth_issuer='unitrally:better-auth' AND pr.suspended_at IS NULL)) THEN RAISE EXCEPTION 'Controlled recovery required' USING ERRCODE='P0002'; END IF;
   UPDATE public.company_memberships SET suspended_at=CASE WHEN op='suspend' THEN clock_timestamp() END,authorization_version=authorization_version+1,updated_at=clock_timestamp() WHERE id=m.id;
   IF NOT unitrally_staff.has_administrator(c,NULL) THEN RAISE EXCEPTION 'Final administrator protection' USING ERRCODE='42501'; END IF;
  END IF;affected:=m.id;
 ELSE
  IF op IN ('resend','cancel') THEN
   SELECT * INTO i FROM public.invitations WHERE id=(q->>'invitationId')::uuid AND company_id=c FOR UPDATE;
   IF i.id IS NULL OR i.consumed_at IS NOT NULL OR i.revoked_at IS NOT NULL OR i.superseded_at IS NOT NULL OR (SELECT count(*) FROM public.invitation_grants WHERE company_id=c AND invitation_id=i.id)<>1 THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='P0002'; END IF;
   SELECT * INTO STRICT ig FROM public.invitation_grants WHERE company_id=c AND invitation_id=i.id;
   IF ig.property_id IS DISTINCT FROM b OR delegated AND i.inviter_membership_id<>actor_member THEN RAISE EXCEPTION 'Invitation denied' USING ERRCODE='42501'; END IF;
   IF (delegated OR op='resend' AND b IS NOT NULL) AND NOT unitrally_staff.may_assign(c,ig.role_id,b,delegated) THEN RAISE EXCEPTION 'Delegation or role changed' USING ERRCODE='42501'; END IF;
   IF op='cancel' THEN PERFORM unitrally_security.revoke_invitation(i.id);affected:=i.id;
   ELSE
    PERFORM unitrally_security.issue_invitation(request,i.recipient_email,q->>'capabilityDigest',ig.role_id,b,ig.grant_valid_from,ig.grant_valid_to,(q->>'expiresAt')::timestamptz);
    UPDATE public.invitations SET superseded_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=i.id;affected:=request;
   END IF;
  ELSE
   IF (delegated OR b IS NOT NULL) AND NOT unitrally_staff.may_assign(c,(q->>'roleId')::uuid,b,delegated) THEN RAISE EXCEPTION 'Role/delegation denied' USING ERRCODE='42501'; END IF;
   PERFORM unitrally_security.issue_invitation(request,q->>'recipient',q->>'capabilityDigest',(q->>'roleId')::uuid,b,(q->>'validFrom')::timestamptz,(q->>'validTo')::timestamptz,(q->>'expiresAt')::timestamptz);affected:=request;
  END IF;
 END IF;
 INSERT INTO public.audit_events(company_id,property_id,actor_type,actor_id,action,entity_type,entity_id,before_ref,after_ref,metadata) VALUES(c,b,'profile',actor::text,'staff.'||op,'staff_access',affected::text,CASE WHEN op='resend' THEN i.id::text END,affected::text,jsonb_build_object('requestId',request,'membershipId',coalesce(m.id,g.membership_id),'beforeVersion',m.authorization_version,'afterVersion',(SELECT cm.authorization_version FROM public.company_memberships cm WHERE cm.company_id=c AND cm.id=coalesce(m.id,g.membership_id)),'reason',q->>'reason'));
 RETURN jsonb_build_object('companyId',c,'requestId',request,'id',affected,'operation',op);
END $f$;

CREATE FUNCTION unitrally_staff.overview(q jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE c uuid;b uuid;v text;key text;p jsonb;props jsonb;buildings bigint;units bigint;can_units boolean;
BEGIN
 c:=(q->>'companyId')::uuid;b:=(q->>'propertyId')::uuid;v:=q->>'view';
 IF v IS NULL OR v NOT IN ('executive','property') THEN RAISE EXCEPTION 'Invalid view'; END IF;
 key:='dashboard.'||v||'.read';p:=unitrally_staff.context(c,key);
 IF v='executive' AND NOT unitrally_buildings.allowed(c,NULL,key) OR v='property' AND NOT (unitrally_buildings.allowed(c,NULL,key) OR EXISTS(SELECT 1 FROM public.properties WHERE company_id=c AND archived_at IS NULL AND unitrally_buildings.allowed(c,id,key))) THEN RAISE EXCEPTION 'Dashboard unavailable' USING ERRCODE='42501'; END IF;
 WITH visible AS (SELECT bp.id,bp.name,unitrally_buildings.allowed(c,bp.id,'unit.read') AS unit_allowed FROM public.properties bp WHERE bp.company_id=c AND bp.archived_at IS NULL AND (b IS NULL OR bp.id=b) AND unitrally_buildings.allowed(c,bp.id,key) AND unitrally_buildings.allowed(c,bp.id,'property.read')),
 counts AS (SELECT bp.*,(SELECT count(DISTINCT u.id) FROM public.units u JOIN public.floors f ON f.company_id=c AND f.property_id=bp.id AND f.id=u.floor_id AND f.archived_at IS NULL LEFT JOIN public.blocks bl ON bl.company_id=c AND bl.property_id=bp.id AND bl.id=f.block_id WHERE u.company_id=c AND u.property_id=bp.id AND u.archived_at IS NULL AND (f.block_id IS NULL OR bl.id IS NOT NULL AND bl.archived_at IS NULL)) AS unit_count FROM visible bp)
 SELECT count(*),coalesce(sum(unit_count) FILTER(WHERE unit_allowed),0),coalesce(bool_or(unit_allowed),false) OR unitrally_buildings.allowed(c,NULL,'unit.read'),coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'units',CASE WHEN unit_allowed THEN unit_count END) ORDER BY name COLLATE "C",id),'[]'::jsonb) INTO buildings,units,can_units,props FROM counts;
 RETURN jsonb_build_object('companyId',c,'view',v,'propertyId',b,'asOf',clock_timestamp(),'activeBuildings',buildings,'activeUnits',CASE WHEN can_units THEN units END,'properties',props,'auditAvailable',false);
END $f$;
CREATE FUNCTION unitrally_staff.stage_delivery(c uuid,request uuid,k text,n bytea,ct bytea,t bytea) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE p jsonb;member_id uuid;i public.invitations%ROWTYPE;old unitrally_staff.invitation_outbox%ROWTYPE;
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR p->>5 NOT IN ('company.members.invite','property.access.delegate') THEN RAISE EXCEPTION 'Delivery unavailable' USING ERRCODE='42501'; END IF;
 p:=unitrally_staff.context(c,p->>5);
 SELECT m.id INTO member_id FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id WHERE m.company_id=c AND pr.auth_subject=p->>2 AND pr.auth_issuer='unitrally:better-auth';
 SELECT * INTO i FROM public.invitations WHERE company_id=c AND id=request AND inviter_membership_id=member_id AND consumed_at IS NULL AND revoked_at IS NULL AND superseded_at IS NULL AND expires_at>clock_timestamp();
 IF i.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.invitation_grants g WHERE g.company_id=c AND g.invitation_id=i.id)
 OR EXISTS(SELECT 1 FROM public.invitation_grants g WHERE g.company_id=c AND g.invitation_id=i.id AND NOT (unitrally_buildings.allowed(c,CASE WHEN p->>5='property.access.delegate' THEN g.property_id END,p->>5) AND CASE WHEN p->>5='property.access.delegate' THEN unitrally_staff.may_assign(c,g.role_id,g.property_id,true) ELSE unitrally_onboarding.may_assign(c,g.role_id,g.property_id) END)) THEN RAISE EXCEPTION 'Delivery unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM unitrally_staff.invitation_outbox WHERE request_id=request;
 IF FOUND THEN IF old.company_id IS DISTINCT FROM c OR old.key_id IS DISTINCT FROM k OR old.nonce IS DISTINCT FROM n OR old.ciphertext IS DISTINCT FROM ct OR old.tag IS DISTINCT FROM t THEN RAISE EXCEPTION 'Staging conflict' USING ERRCODE='P0002'; END IF;RETURN true;END IF;
 INSERT INTO unitrally_staff.invitation_outbox(company_id,request_id,key_id,nonce,ciphertext,tag) VALUES(c,request,k,n,ct,t);
 RETURN true;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA unitrally_staff FROM PUBLIC;
GRANT USAGE ON SCHEMA unitrally_staff TO unitrally_runtime;
GRANT EXECUTE ON FUNCTION unitrally_staff.snapshot(jsonb),unitrally_staff.mutate(jsonb),unitrally_staff.overview(jsonb) TO unitrally_runtime;
GRANT EXECUTE ON FUNCTION unitrally_staff.stage_delivery(uuid,uuid,text,bytea,bytea,bytea) TO unitrally_runtime;
SET ROLE neondb_owner;
REVOKE unitrally_policy_owner,unitrally_building_owner,unitrally_onboarding_owner,unitrally_staff_owner FROM neondb_owner;
DO $post$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_staff_owner') OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_staff_owner' AND (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='unitrally_staff_owner')) OR pg_has_role('neondb_owner','unitrally_staff_owner','SET')
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_staff')<>7
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_staff' AND (NOT p.prosecdef OR pg_get_userbyid(p.proowner)<>'unitrally_staff_owner' OR NOT coalesce('search_path=pg_catalog, pg_temp'=ANY(p.proconfig),false) OR p.proname IN ('context','may_assign','has_administrator') AND has_function_privilege('unitrally_runtime',p.oid,'EXECUTE')))
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname='unitrally_staff' AND a.grantee=0 AND a.privilege_type='EXECUTE')
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('company_memberships','membership_roles','invitations','audit_events') AND (NOT c.relforcerowsecurity OR NOT c.relrowsecurity OR has_table_privilege('unitrally_runtime',c.oid,'INSERT,UPDATE,DELETE')))
 OR has_column_privilege('unitrally_staff_owner','unitrally_auth.session','token','SELECT')
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='unitrally_staff' AND c.relname='invitation_outbox' AND (NOT c.relforcerowsecurity OR NOT c.relrowsecurity OR has_table_privilege('unitrally_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE')))
 THEN RAISE EXCEPTION 'Staff boundary failed'; END IF;
END $post$;
-- No live users, defaults/ceilings, email, login, provider privileges or TEMP changes.
COMMIT;
