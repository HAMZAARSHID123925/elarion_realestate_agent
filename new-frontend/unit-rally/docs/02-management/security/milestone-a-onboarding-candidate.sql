-- OFFLINE CANDIDATE, NOT APPROVED/APPLIED. Requires reviewed M2B A then B.
-- No approval records, keys, credentials, LOGIN, PUBLIC TEMP or provider ACL changes.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $gate$ BEGIN
 IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'MILESTONE_A_NOLOGIN'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 THEN RAISE EXCEPTION 'Separate exact-package approval required'; END IF;
 IF NOT pg_try_advisory_xact_lock(184721,4) THEN RAISE EXCEPTION 'Another activation is active'; END IF;
 IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='unitrally_onboarding')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_onboarding_owner')
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_access_owner' AND NOT rolcanlogin AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Onboarding baseline differs; reconcile without retry'; END IF;
END $gate$;
CREATE ROLE unitrally_onboarding_owner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT unitrally_onboarding_owner,unitrally_policy_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
SET ROLE unitrally_policy_owner;
GRANT USAGE,CREATE ON SCHEMA unitrally_security TO neondb_owner;
SET ROLE neondb_owner;
CREATE SCHEMA unitrally_onboarding;
REVOKE ALL ON SCHEMA unitrally_onboarding FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
CREATE TABLE unitrally_onboarding.recipes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), approval_ref text NOT NULL CHECK(length(approval_ref)>0),
 permissions text[] NOT NULL CHECK(cardinality(permissions)>0),
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)), revoked_at timestamptz,
 CHECK(permissions @> ARRAY['company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage']::text[]),
 CHECK(permissions <@ ARRAY['company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage','property.read','property.create','property.update','property.archive','property.restore','unit.read','unit.create','unit.update','unit.archive','unit.restore','dashboard.executive.read']::text[])
);
CREATE TABLE unitrally_onboarding.operators (
 subject text PRIMARY KEY REFERENCES unitrally_auth."user"(id), recipe_id uuid NOT NULL REFERENCES unitrally_onboarding.recipes(id),
 approval_ref text NOT NULL CHECK(length(approval_ref)>0), can_recover boolean NOT NULL DEFAULT false,
 valid_until timestamptz NOT NULL CHECK(isfinite(valid_until)), revoked_at timestamptz
);
CREATE TABLE unitrally_onboarding.intents (
 request_id uuid PRIMARY KEY REFERENCES public.provisioning_requests(id), company_id uuid NOT NULL,
 recipe_id uuid NOT NULL REFERENCES unitrally_onboarding.recipes(id), company_name text NOT NULL CHECK(length(btrim(company_name)) BETWEEN 1 AND 200),
 kind text NOT NULL CHECK(kind IN ('create','recovery')), reason_ref text NOT NULL CHECK(length(reason_ref)>0),
 token_digest text NOT NULL UNIQUE CHECK(token_digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)), revoked_at timestamptz, activated_subject text REFERENCES unitrally_auth."user"(id)
);
CREATE TABLE unitrally_onboarding.ownership_challenges (
 digest text PRIMARY KEY CHECK(digest ~ '^[a-f0-9]{64}$'), intent_kind text NOT NULL CHECK(intent_kind IN ('invitation','provisioning')),
 intent_id uuid NOT NULL, capability_digest text NOT NULL, recipient_email text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 consumed_at timestamptz, revoked_at timestamptz,
 CHECK(isfinite(expires_at) AND expires_at>created_at AND expires_at<=created_at+interval '15 minutes')
);
CREATE INDEX ownership_capability_idx ON unitrally_onboarding.ownership_challenges(capability_digest,created_at);
CREATE TABLE unitrally_onboarding.request_limits (
 bucket text NOT NULL CHECK(bucket ~ '^[a-f0-9]{64}$'), action text NOT NULL,
 window_id bigint NOT NULL, attempts integer NOT NULL CHECK(attempts>0),
 PRIMARY KEY(bucket,action)
);
DO $private$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['recipes','operators','intents','ownership_challenges','request_limits'] LOOP
  EXECUTE format('ALTER TABLE unitrally_onboarding.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE unitrally_onboarding.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE unitrally_onboarding.%I FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime',t);
  EXECUTE format('CREATE POLICY onboarding_owner ON unitrally_onboarding.%I TO unitrally_onboarding_owner USING(true) WITH CHECK(true)',t);
 END LOOP;
END $private$;
CREATE FUNCTION unitrally_security.take_rate_limit(bucket_digest text,wanted_action text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $rate$
DECLARE max_attempts integer; current_window bigint; used integer;
BEGIN
 max_attempts:=CASE wanted_action WHEN '/api/auth/sign-in/email' THEN 5 WHEN '/api/auth/request-password-reset' THEN 3 WHEN '/api/auth/reset-password' THEN 5 WHEN 'request' THEN 3 WHEN 'enroll' THEN 5 WHEN 'accept' THEN 5 ELSE 10 END;
 IF bucket_digest IS NULL OR bucket_digest !~ '^[a-f0-9]{64}$' OR wanted_action IS NULL OR wanted_action NOT IN ('/api/auth/sign-in/email','/api/auth/request-password-reset','/api/auth/reset-password','/api/auth/sign-out','/api/auth/get-session','request','enroll','accept') THEN RETURN false; END IF;
 current_window:=floor(extract(epoch FROM clock_timestamp())/60)::bigint;
 INSERT INTO unitrally_onboarding.request_limits AS limits(bucket,action,window_id,attempts) VALUES(bucket_digest,wanted_action,current_window,1)
 ON CONFLICT(bucket,action) DO UPDATE SET attempts=CASE WHEN limits.window_id=excluded.window_id THEN least(limits.attempts+1,max_attempts+1) ELSE 1 END,window_id=excluded.window_id RETURNING attempts INTO used;
 RETURN used<=max_attempts;
END $rate$;
GRANT USAGE ON SCHEMA public,unitrally_crypto TO unitrally_onboarding_owner;
GRANT USAGE ON SCHEMA unitrally_auth TO unitrally_onboarding_owner;
GRANT SELECT(id,email_verified) ON unitrally_auth."user" TO unitrally_onboarding_owner;
CREATE POLICY onboarding_identity_reader ON unitrally_auth."user" FOR SELECT TO unitrally_onboarding_owner USING(true);
SET ROLE unitrally_policy_owner;
GRANT USAGE,CREATE ON SCHEMA unitrally_security TO neondb_owner;
GRANT USAGE ON SCHEMA unitrally_security TO unitrally_onboarding_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.verified_context(),unitrally_security.lock_identity(),unitrally_security.verified_email(),unitrally_security.verified_display_name() TO unitrally_onboarding_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.authorize(uuid,uuid,text,uuid,uuid) TO unitrally_onboarding_owner;
SET ROLE neondb_owner;
DO $data$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','companies','properties','company_memberships','membership_roles','roles','role_permissions','permissions','provisioning_requests','invitations'] LOOP
  EXECUTE format('GRANT SELECT ON public.%I TO unitrally_onboarding_owner',t);
  EXECUTE format('CREATE POLICY onboarding_reader ON public.%I FOR SELECT TO unitrally_onboarding_owner USING(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['profiles','companies','company_memberships','membership_roles','roles','role_permissions','permissions','provisioning_requests','audit_events'] LOOP
  EXECUTE format('GRANT INSERT ON public.%I TO unitrally_onboarding_owner',t);
  EXECUTE format('CREATE POLICY onboarding_insert ON public.%I FOR INSERT TO unitrally_onboarding_owner WITH CHECK(true)',t);
 END LOOP;
END $data$;
GRANT UPDATE(company_id,completed_at,updated_at) ON public.provisioning_requests TO unitrally_onboarding_owner;
CREATE POLICY onboarding_complete ON public.provisioning_requests FOR UPDATE TO unitrally_onboarding_owner USING(true) WITH CHECK(true);
GRANT UPDATE(revoked_at,authorization_version,updated_at) ON public.company_memberships TO unitrally_onboarding_owner;
CREATE POLICY onboarding_revoke ON public.company_memberships FOR UPDATE TO unitrally_onboarding_owner USING(true) WITH CHECK(true);
GRANT INSERT ON public.invitations,public.invitation_grants TO unitrally_onboarding_owner;
GRANT SELECT ON public.invitation_grants,public.delegation_authorities,public.delegation_allowed_roles,public.delegation_allowed_permissions TO unitrally_onboarding_owner;
CREATE POLICY onboarding_invite_insert ON public.invitations FOR INSERT TO unitrally_onboarding_owner WITH CHECK(true);
CREATE POLICY onboarding_intent_insert ON public.invitation_grants FOR INSERT TO unitrally_onboarding_owner WITH CHECK(true);
CREATE POLICY onboarding_intent_reader ON public.invitation_grants FOR SELECT TO unitrally_onboarding_owner USING(true);
CREATE POLICY onboarding_delegation_reader ON public.delegation_authorities FOR SELECT TO unitrally_onboarding_owner USING(true);
CREATE POLICY onboarding_ceiling_roles ON public.delegation_allowed_roles FOR SELECT TO unitrally_onboarding_owner USING(true);
CREATE POLICY onboarding_ceiling_permissions ON public.delegation_allowed_permissions FOR SELECT TO unitrally_onboarding_owner USING(true);

CREATE FUNCTION unitrally_onboarding.may_assign(c uuid,wanted_role uuid,property uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $assign$
DECLARE p jsonb; member_id uuid; own text[]; target text[]; now_at timestamptz:=clock_timestamp();
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR p->>4<>c::text OR NOT EXISTS(SELECT 1 FROM public.companies WHERE id=c AND archived_at IS NULL AND suspended_at IS NULL)
 OR (property IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.properties WHERE id=property AND company_id=c AND archived_at IS NULL)) THEN RETURN false; END IF;
 SELECT m.id INTO member_id FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id
 WHERE m.company_id=c AND pr.auth_subject=p->>2 AND pr.suspended_at IS NULL AND m.suspended_at IS NULL AND m.revoked_at IS NULL AND m.valid_from<=now_at AND (m.valid_to IS NULL OR m.valid_to>now_at);
 IF member_id IS NULL THEN RETURN false; END IF;
 SELECT array_agg(rp.permission_key ORDER BY rp.permission_key) INTO target FROM public.roles r JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=c
 JOIN public.permissions perm ON perm.key=rp.permission_key AND perm.catalog_version=1 WHERE r.id=wanted_role AND r.company_id=c AND r.archived_at IS NULL;
 IF target IS NULL OR cardinality(target)<>(SELECT count(*) FROM public.role_permissions WHERE company_id=c AND role_id=wanted_role) OR NOT target <@ ARRAY['property.read','property.create','property.update','property.archive','property.restore','unit.read','unit.create','unit.update','unit.archive','unit.restore','company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage','property.access.delegate','dashboard.executive.read','dashboard.property.read']::text[] THEN RETURN false; END IF;
 SELECT array_agg(DISTINCT rp.permission_key) INTO own FROM public.membership_roles g JOIN public.roles r ON r.id=g.role_id AND r.company_id=c AND r.archived_at IS NULL JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=c
 WHERE g.company_id=c AND g.membership_id=member_id AND g.scope_type='company' AND g.revoked_at IS NULL AND g.valid_from<=now_at AND (g.valid_to IS NULL OR g.valid_to>now_at);
 IF coalesce(own @> ARRAY['company.members.invite',CASE WHEN property IS NULL THEN 'company.roles.manage' ELSE 'property.access.manage' END]::text[],false) THEN RETURN true; END IF;
 IF property IS NULL OR target && ARRAY['company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.create','property.access.manage','property.access.delegate','dashboard.executive.read']::text[] THEN RETURN false; END IF;
 SELECT array_agg(DISTINCT rp.permission_key) INTO own FROM public.membership_roles g JOIN public.roles r ON r.id=g.role_id AND r.company_id=c AND r.archived_at IS NULL JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=c
 WHERE g.company_id=c AND g.membership_id=member_id AND (g.scope_type='company' OR g.property_id=property) AND g.revoked_at IS NULL AND g.valid_from<=now_at AND (g.valid_to IS NULL OR g.valid_to>now_at);
 RETURN coalesce('property.access.delegate'=ANY(own) AND target <@ own AND EXISTS(
 SELECT 1 FROM public.delegation_authorities d JOIN public.delegation_allowed_roles ar ON ar.delegation_id=d.id AND ar.company_id=c AND ar.role_id=wanted_role
 WHERE d.company_id=c AND d.membership_id=member_id AND d.property_id=property AND d.revoked_at IS NULL AND d.valid_from<=now_at AND (d.valid_to IS NULL OR d.valid_to>now_at)
 AND target <@ ARRAY(SELECT ap.permission_key FROM public.delegation_allowed_permissions ap WHERE ap.delegation_id=d.id AND ap.company_id=c)),false);
END $assign$;
CREATE FUNCTION unitrally_security.issue_invitation(request_key uuid,recipient text,capability_digest text,wanted_role uuid,property uuid,valid_from timestamptz,valid_to timestamptz,expires timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $issue$
DECLARE p jsonb; member_id uuid; old public.invitations%ROWTYPE; now_at timestamptz;
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR p->>5 NOT IN ('company.members.invite','property.access.delegate') OR request_key IS NULL
 OR recipient IS NULL OR recipient<>lower(btrim(recipient)) OR recipient !~ '^[!-~]+@[!-~]+$' OR lower(unitrally_security.verified_email())=recipient
 OR capability_digest IS NULL OR capability_digest !~ '^[a-f0-9]{64}$' OR valid_from IS NULL OR NOT isfinite(valid_from)
 OR (valid_to IS NOT NULL AND (NOT isfinite(valid_to) OR valid_to<=valid_from OR valid_to<=clock_timestamp()))
 OR expires IS NULL OR NOT isfinite(expires) OR expires<=clock_timestamp() OR expires>clock_timestamp()+interval '24 hours'
 THEN RAISE EXCEPTION 'Invitation denied'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>4,72461)); p:=unitrally_security.lock_identity(); now_at:=clock_timestamp();
 IF p IS NULL OR NOT unitrally_security.authorize((p->>4)::uuid,property,p->>5) OR NOT unitrally_onboarding.may_assign((p->>4)::uuid,wanted_role,property)
 THEN RAISE EXCEPTION 'Invitation denied'; END IF;
 SELECT m.id INTO STRICT member_id FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id WHERE m.company_id=(p->>4)::uuid AND pr.auth_subject=p->>2;
 SELECT * INTO old FROM public.invitations WHERE id=request_key;
 IF FOUND THEN
  IF old.company_id<>(p->>4)::uuid OR old.inviter_membership_id<>member_id OR old.token_digest<>capability_digest OR old.recipient_email<>recipient OR old.expires_at<>expires
  OR old.revoked_at IS NOT NULL OR old.superseded_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.invitation_grants ig WHERE ig.invitation_id=old.id AND ig.role_id=wanted_role AND ig.property_id IS NOT DISTINCT FROM property AND ig.grant_valid_from=valid_from AND ig.grant_valid_to IS NOT DISTINCT FROM valid_to)
  THEN RAISE EXCEPTION 'Idempotency conflict'; END IF;
  RETURN old.id;
 END IF;
 INSERT INTO public.invitations(id,company_id,inviter_membership_id,recipient_email,token_digest,dedupe_key,expires_at) VALUES(request_key,(p->>4)::uuid,member_id,recipient,capability_digest,request_key::text,expires);
 INSERT INTO public.invitation_grants(company_id,invitation_id,role_id,scope_type,property_id,grant_valid_from,grant_valid_to) VALUES((p->>4)::uuid,request_key,wanted_role,CASE WHEN property IS NULL THEN 'company' ELSE 'property' END,property,valid_from,valid_to);
 INSERT INTO public.audit_events(company_id,actor_type,actor_id,action,entity_type,entity_id) SELECT (p->>4)::uuid,'profile',m.user_id::text,'invitation.issue','invitation',request_key::text FROM public.company_memberships m WHERE m.id=member_id;
 RETURN request_key;
END $issue$;

-- Restricted operator stages immutable intent. Company Admin permissions do not suffice.
CREATE FUNCTION unitrally_security.prepare_company(request_key uuid, recipient text, company_name text, recipe uuid, capability_digest text, expires timestamptz, kind text, reason_ref text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $prepare$
DECLARE p jsonb; op unitrally_onboarding.operators%ROWTYPE; old public.provisioning_requests%ROWTYPE; intent unitrally_onboarding.intents%ROWTYPE;
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR p->>5<>'company.provision.prepare' OR request_key IS NULL OR recipe IS NULL
 OR recipient IS NULL OR recipient<>lower(btrim(recipient)) OR recipient !~ '^[!-~]+@[!-~]+$'
 OR company_name IS NULL OR length(btrim(company_name)) NOT BETWEEN 1 AND 200 OR capability_digest IS NULL OR capability_digest !~ '^[a-f0-9]{64}$'
 OR expires IS NULL OR NOT isfinite(expires) OR expires<=clock_timestamp() OR expires>clock_timestamp()+interval '24 hours'
 OR kind IS NULL OR kind NOT IN ('create','recovery') OR reason_ref IS NULL OR length(reason_ref)=0
 THEN RAISE EXCEPTION 'Provisioning denied' USING ERRCODE='42501'; END IF;
 -- One lock namespace for all company authorization/lifecycle mutations.
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>4,72461));
 p:=unitrally_security.lock_identity(); IF p IS NULL THEN RAISE EXCEPTION 'Provisioning denied'; END IF;
 SELECT * INTO STRICT op FROM unitrally_onboarding.operators WHERE subject=p->>2 FOR SHARE;
 IF op.revoked_at IS NOT NULL OR op.valid_until<=clock_timestamp() OR op.recipe_id<>recipe OR (kind='recovery' AND NOT op.can_recover)
 OR NOT EXISTS(SELECT 1 FROM unitrally_onboarding.recipes r WHERE r.id=recipe AND r.revoked_at IS NULL AND r.valid_until>clock_timestamp())
 THEN RAISE EXCEPTION 'Operator/recipe approval required'; END IF;
 SELECT * INTO old FROM public.provisioning_requests WHERE id=request_key;
 IF FOUND THEN
  SELECT * INTO STRICT intent FROM unitrally_onboarding.intents WHERE request_id=request_key;
  IF old.operator_ref<>op.subject OR old.recipient_email<>recipient OR intent.company_id<>(p->>4)::uuid OR intent.recipe_id<>recipe
  OR intent.company_name<>btrim(company_name) OR intent.token_digest<>capability_digest OR intent.kind<>kind OR intent.reason_ref<>reason_ref OR intent.expires_at<>expires
  THEN RAISE EXCEPTION 'Idempotency conflict'; END IF;
  RETURN old.id;
 END IF;
 IF (kind='create' AND EXISTS(SELECT 1 FROM public.companies WHERE id=(p->>4)::uuid))
 OR (kind='recovery' AND NOT EXISTS(SELECT 1 FROM public.companies WHERE id=(p->>4)::uuid AND archived_at IS NULL AND suspended_at IS NULL))
 THEN RAISE EXCEPTION 'Company state differs'; END IF;
 INSERT INTO public.provisioning_requests(id,operator_ref,recipient_email,dedupe_key) VALUES(request_key,op.subject,recipient,request_key::text);
 INSERT INTO unitrally_onboarding.intents VALUES(request_key,(p->>4)::uuid,recipe,btrim(company_name),kind,reason_ref,capability_digest,expires,NULL,NULL);
 INSERT INTO public.audit_events(company_id,provisioning_request_id,actor_type,actor_id,action,entity_type,entity_id)
 VALUES(NULL,request_key,'operator',op.subject,'company.provision.prepare','provisioning_request',request_key::text);
 RETURN request_key;
END $prepare$;

-- No membership or identity is returned to anonymous callers. Only this helper's
-- NOLOGIN owner can resolve stored recipients; outer RPCs require two capabilities.
CREATE FUNCTION unitrally_onboarding.enrollment_intent(capability_digest text)
RETURNS TABLE(kind text,id uuid,email text,expires timestamptz,company_id uuid) LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $intent$
 SELECT 'invitation',i.id,i.recipient_email,i.expires_at,i.company_id FROM public.invitations i
 JOIN public.companies c ON c.id=i.company_id AND c.archived_at IS NULL AND c.suspended_at IS NULL
 JOIN public.company_memberships m ON m.id=i.inviter_membership_id AND m.company_id=i.company_id AND m.revoked_at IS NULL AND m.suspended_at IS NULL
 JOIN public.profiles pr ON pr.id=m.user_id AND pr.suspended_at IS NULL
 WHERE i.token_digest=capability_digest AND i.consumed_at IS NULL AND i.revoked_at IS NULL AND i.superseded_at IS NULL
 AND i.expires_at>clock_timestamp() AND m.valid_from<=clock_timestamp() AND (m.valid_to IS NULL OR m.valid_to>clock_timestamp())
 UNION ALL
 SELECT 'provisioning',i.request_id,r.recipient_email,i.expires_at,i.company_id FROM unitrally_onboarding.intents i
 JOIN public.provisioning_requests r ON r.id=i.request_id AND r.completed_at IS NULL
 JOIN unitrally_onboarding.operators o ON o.subject=r.operator_ref AND o.revoked_at IS NULL AND o.valid_until>clock_timestamp() AND o.recipe_id=i.recipe_id
 JOIN unitrally_onboarding.recipes recipe ON recipe.id=i.recipe_id AND recipe.revoked_at IS NULL AND recipe.valid_until>clock_timestamp()
 WHERE i.token_digest=capability_digest AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()
$intent$;
CREATE FUNCTION unitrally_security.begin_ownership(capability text, challenge_digest text)
RETURNS TABLE(recipient_email text,expires_at timestamptz,company_id uuid,intent_kind text) LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $begin$
DECLARE d text; i record; now_at timestamptz:=clock_timestamp(); expiry timestamptz;
BEGIN
 IF capability IS NULL OR capability !~ '^[A-Za-z0-9_-]{43}$' OR challenge_digest IS NULL OR challenge_digest !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invitation unavailable'; END IF;
 d:=encode(unitrally_crypto.digest(convert_to('unitrally:invitation:v1','UTF8')||decode('00','hex')||convert_to(capability,'UTF8'),'sha256'),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(d,72462));
 SELECT * INTO STRICT i FROM unitrally_onboarding.enrollment_intent(d);
 IF (SELECT count(*) FROM unitrally_onboarding.ownership_challenges c WHERE c.capability_digest=d AND c.created_at>now_at-interval '1 hour')>=5 THEN RAISE EXCEPTION 'Try later'; END IF;
 expiry:=least(i.expires,now_at+interval '15 minutes');
 UPDATE unitrally_onboarding.ownership_challenges c SET revoked_at=now_at WHERE c.capability_digest=d AND c.consumed_at IS NULL AND c.revoked_at IS NULL;
 INSERT INTO unitrally_onboarding.ownership_challenges(digest,intent_kind,intent_id,capability_digest,recipient_email,created_at,expires_at) VALUES(challenge_digest,i.kind,i.id,d,i.email,now_at,expiry);
 RETURN QUERY SELECT i.email::text,expiry,i.company_id::uuid,i.kind::text;
END $begin$;
CREATE FUNCTION unitrally_security.consume_ownership(capability text, challenge_digest text)
RETURNS TABLE(invite_id uuid,recipient_email text,expires_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $consume$
DECLARE d text; i record; c unitrally_onboarding.ownership_challenges%ROWTYPE;
BEGIN
 IF capability IS NULL OR capability !~ '^[A-Za-z0-9_-]{43}$' OR challenge_digest IS NULL OR challenge_digest !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Verification unavailable'; END IF;
 d:=encode(unitrally_crypto.digest(convert_to('unitrally:invitation:v1','UTF8')||decode('00','hex')||convert_to(capability,'UTF8'),'sha256'),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(d,72462));
 SELECT * INTO STRICT i FROM unitrally_onboarding.enrollment_intent(d);
 SELECT * INTO STRICT c FROM unitrally_onboarding.ownership_challenges WHERE digest=challenge_digest AND capability_digest=d FOR UPDATE;
 IF c.consumed_at IS NOT NULL OR c.revoked_at IS NOT NULL OR c.expires_at<=clock_timestamp() OR c.intent_id<>i.id OR c.intent_kind<>i.kind OR c.recipient_email<>i.email THEN RAISE EXCEPTION 'Verification unavailable'; END IF;
 UPDATE unitrally_onboarding.ownership_challenges SET consumed_at=clock_timestamp() WHERE digest=challenge_digest;
 RETURN QUERY SELECT c.intent_id,c.recipient_email,c.expires_at;
END $consume$;

CREATE FUNCTION unitrally_security.activate_company(capability text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $activate$
DECLARE p jsonb; d text; i unitrally_onboarding.intents%ROWTYPE; req public.provisioning_requests%ROWTYPE; recipe unitrally_onboarding.recipes%ROWTYPE;
 actor uuid; member_id uuid; role_id uuid; permission text; now_at timestamptz;
BEGIN
 p:=unitrally_security.verified_context();
 IF p IS NULL OR p->>5<>'company.provision' OR capability IS NULL OR capability !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'Activation denied'; END IF;
 d:=encode(unitrally_crypto.digest(convert_to('unitrally:invitation:v1','UTF8')||decode('00','hex')||convert_to(capability,'UTF8'),'sha256'),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>4,72461));
 p:=unitrally_security.lock_identity(); IF p IS NULL THEN RAISE EXCEPTION 'Activation denied'; END IF;
 now_at:=clock_timestamp();
 SELECT * INTO STRICT i FROM unitrally_onboarding.intents WHERE token_digest=d AND company_id=(p->>4)::uuid FOR UPDATE;
 SELECT * INTO STRICT req FROM public.provisioning_requests WHERE id=i.request_id FOR UPDATE;
 IF lower(unitrally_security.verified_email()) IS DISTINCT FROM req.recipient_email THEN RAISE EXCEPTION 'Wrong recipient'; END IF;
 PERFORM 1 FROM unitrally_onboarding.operators o WHERE o.subject=req.operator_ref AND o.recipe_id=i.recipe_id AND o.revoked_at IS NULL AND o.valid_until>now_at AND (i.kind='create' OR o.can_recover) FOR SHARE;
 IF NOT FOUND OR i.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'Operator authorization withdrawn'; END IF;
 SELECT * INTO STRICT recipe FROM unitrally_onboarding.recipes WHERE id=i.recipe_id AND revoked_at IS NULL AND valid_until>now_at FOR SHARE;
 SELECT id INTO actor FROM public.profiles WHERE auth_subject=p->>2 AND auth_issuer='unitrally:better-auth' AND suspended_at IS NULL;
 IF req.completed_at IS NOT NULL THEN
  IF i.activated_subject IS DISTINCT FROM p->>2 OR req.company_id IS DISTINCT FROM i.company_id
  OR NOT EXISTS(SELECT 1 FROM public.company_memberships m JOIN public.companies c ON c.id=m.company_id WHERE m.company_id=i.company_id AND m.user_id=actor
   AND m.revoked_at IS NULL AND m.suspended_at IS NULL AND m.valid_from<=now_at AND (m.valid_to IS NULL OR m.valid_to>now_at) AND c.archived_at IS NULL AND c.suspended_at IS NULL)
  THEN RAISE EXCEPTION 'Completed activation requires reconciliation'; END IF;
  RETURN i.company_id; -- A retry returns the result, NEVER restores revoked access.
 END IF;
 IF i.expires_at<=now_at THEN RAISE EXCEPTION 'Activation expired'; END IF;
 IF actor IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.profiles WHERE auth_subject=p->>2) THEN RAISE EXCEPTION 'Profile requires review'; END IF;
  INSERT INTO public.profiles(auth_issuer,auth_subject,display_name) VALUES('unitrally:better-auth',p->>2,unitrally_security.verified_display_name()) RETURNING id INTO actor;
 END IF;
 IF EXISTS(SELECT 1 FROM public.company_memberships WHERE user_id=actor AND company_id<>i.company_id) THEN RAISE EXCEPTION 'Multi-company eligibility pending'; END IF;
 IF i.kind='create' THEN
  IF EXISTS(SELECT 1 FROM public.companies WHERE id=i.company_id) THEN RAISE EXCEPTION 'Company already exists'; END IF;
  INSERT INTO public.companies(id,name) VALUES(i.company_id,i.company_name);
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.companies WHERE id=i.company_id AND archived_at IS NULL AND suspended_at IS NULL) THEN RAISE EXCEPTION 'Company recovery requires review'; END IF;
 END IF;
 SELECT id INTO member_id FROM public.company_memberships WHERE user_id=actor AND company_id=i.company_id AND revoked_at IS NULL AND suspended_at IS NULL AND valid_from<=now_at AND (valid_to IS NULL OR valid_to>now_at);
 IF member_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.company_memberships WHERE user_id=actor AND company_id=i.company_id) THEN RAISE EXCEPTION 'Suspended/revoked membership requires distinct reviewed recovery'; END IF;
  INSERT INTO public.company_memberships(company_id,user_id,valid_from) VALUES(i.company_id,actor,now_at) RETURNING id INTO member_id;
 END IF;
 INSERT INTO public.roles(company_id,name,is_system) VALUES(i.company_id,'Approved company administrator',true) RETURNING id INTO role_id;
 FOREACH permission IN ARRAY recipe.permissions LOOP
  INSERT INTO public.permissions(key,catalog_version,description) VALUES(permission,1,'Phase 1 canonical permission') ON CONFLICT DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.permissions WHERE key=permission AND catalog_version=1) THEN RAISE EXCEPTION 'Catalog version conflict'; END IF;
  INSERT INTO public.role_permissions VALUES(i.company_id,role_id,permission);
 END LOOP;
 INSERT INTO public.membership_roles(company_id,membership_id,role_id,scope_type,granted_by,valid_from) VALUES(i.company_id,member_id,role_id,'company',actor,now_at);
 UPDATE public.provisioning_requests SET company_id=i.company_id,completed_at=now_at,updated_at=now_at WHERE id=req.id;
 UPDATE unitrally_onboarding.intents SET activated_subject=p->>2 WHERE request_id=req.id;
 INSERT INTO public.audit_events(company_id,provisioning_request_id,actor_type,actor_id,action,entity_type,entity_id,metadata)
 VALUES(i.company_id,req.id,'profile',actor::text,'company.'||i.kind||'.activate','company',i.company_id::text,jsonb_build_object('operatorRef',req.operator_ref,'approvalRef',recipe.approval_ref,'reasonRef',i.reason_ref));
 RETURN i.company_id;
END $activate$;

CREATE FUNCTION unitrally_security.revoke_membership(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $revoke$
DECLARE p jsonb; c uuid; actor uuid; now_at timestamptz;
BEGIN
 p:=unitrally_security.verified_context(); IF p IS NULL OR p->>5<>'company.members.manage' THEN RAISE EXCEPTION 'Access denied'; END IF;
 c:=(p->>4)::uuid; PERFORM pg_advisory_xact_lock(hashtextextended(c::text,72461));
 p:=unitrally_security.lock_identity(); now_at:=clock_timestamp();
 IF p IS NULL OR NOT unitrally_security.authorize(c,NULL,'company.members.manage') THEN RAISE EXCEPTION 'Access denied'; END IF;
 -- Separate role-management authority, using independent context is unnecessary:
 -- inspect the same freshly verified actor's company-scoped current grants.
 SELECT pr.id INTO STRICT actor FROM public.profiles pr JOIN public.company_memberships m ON m.user_id=pr.id AND m.company_id=c
 JOIN public.membership_roles g ON g.membership_id=m.id AND g.company_id=c AND g.scope_type='company'
 JOIN public.roles r ON r.id=g.role_id AND r.company_id=c AND r.archived_at IS NULL
 JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=c AND rp.permission_key='company.roles.manage'
 WHERE pr.auth_subject=p->>2 AND pr.suspended_at IS NULL AND m.revoked_at IS NULL AND m.suspended_at IS NULL
 AND m.valid_from<=now_at AND (m.valid_to IS NULL OR m.valid_to>now_at) AND g.revoked_at IS NULL AND g.valid_from<=now_at AND (g.valid_to IS NULL OR g.valid_to>now_at) LIMIT 1;
 PERFORM 1 FROM public.company_memberships WHERE id=target AND company_id=c FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Access denied'; END IF;
 UPDATE public.company_memberships SET revoked_at=now_at,authorization_version=authorization_version+1,updated_at=now_at WHERE id=target AND company_id=c AND revoked_at IS NULL;
 IF NOT FOUND THEN RETURN; END IF;
 -- Do not remove the final currently effective, verified administrator. Union of
 -- current company grants is evaluated, never a role title or stale session claim.
 IF NOT EXISTS(SELECT m.id FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id
  JOIN public.membership_roles g ON g.membership_id=m.id AND g.company_id=c AND g.scope_type='company'
  JOIN public.roles r ON r.id=g.role_id AND r.company_id=c AND r.archived_at IS NULL
  JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=c
  WHERE m.company_id=c AND m.revoked_at IS NULL AND m.suspended_at IS NULL AND pr.suspended_at IS NULL
  AND EXISTS(SELECT 1 FROM unitrally_auth."user" u WHERE u.id=pr.auth_subject AND u.email_verified)
  AND m.valid_from<=now_at AND (m.valid_to IS NULL OR m.valid_to>now_at) AND g.revoked_at IS NULL AND g.valid_from<=now_at AND (g.valid_to IS NULL OR g.valid_to>now_at)
  GROUP BY m.id HAVING array_agg(DISTINCT rp.permission_key) @> ARRAY['company.members.read','company.members.invite','company.members.manage','company.roles.manage','property.access.manage']::text[])
 THEN RAISE EXCEPTION 'Final administrator protection'; END IF;
 INSERT INTO public.audit_events(company_id,actor_type,actor_id,action,entity_type,entity_id) VALUES(c,'profile',actor::text,'company.members.revoke','company_membership',target::text);
END $revoke$;

CREATE FUNCTION unitrally_security.self_access() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $self$
DECLARE p jsonb; result jsonb;
BEGIN
 p:=unitrally_security.verified_context(); IF p IS NULL OR p->>5<>'access.self' THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('companyId',c.id,'companyName',c.name,'scopes',coalesce((
  SELECT jsonb_agg(jsonb_build_object('propertyId',gr.property_id,'propertyName',b.name,'permission',rp.permission_key) ORDER BY gr.property_id,rp.permission_key)
  FROM public.membership_roles gr JOIN public.roles r ON r.id=gr.role_id AND r.company_id=c.id AND r.archived_at IS NULL
  JOIN public.role_permissions rp ON rp.role_id=r.id AND rp.company_id=c.id
  JOIN public.permissions perm ON perm.key=rp.permission_key AND perm.catalog_version=1 AND perm.key<>'audit.read'
  LEFT JOIN public.properties b ON b.id=gr.property_id AND b.company_id=c.id AND b.archived_at IS NULL
  WHERE gr.membership_id=m.id AND gr.company_id=c.id AND gr.revoked_at IS NULL AND gr.valid_from<=statement_timestamp() AND (gr.valid_to IS NULL OR gr.valid_to>statement_timestamp())
  AND ((gr.scope_type='company' AND gr.property_id IS NULL) OR (gr.scope_type='property' AND b.id IS NOT NULL AND rp.permission_key NOT LIKE 'company.%' AND rp.permission_key NOT IN ('property.create','property.access.manage','dashboard.executive.read')))
 ),'[]'::jsonb)) INTO result FROM public.company_memberships m JOIN public.profiles pr ON pr.id=m.user_id
 JOIN public.companies c ON c.id=m.company_id AND c.archived_at IS NULL AND c.suspended_at IS NULL
 WHERE m.company_id=(p->>4)::uuid AND pr.auth_subject=p->>2 AND pr.auth_issuer='unitrally:better-auth' AND pr.suspended_at IS NULL
 AND m.suspended_at IS NULL AND m.revoked_at IS NULL AND m.valid_from<=statement_timestamp() AND (m.valid_to IS NULL OR m.valid_to>statement_timestamp());
 RETURN result;
END $self$;

GRANT UPDATE(revoked_at,updated_at) ON public.membership_roles,public.invitations TO unitrally_onboarding_owner;
CREATE POLICY onboarding_grant_revoke ON public.membership_roles FOR UPDATE TO unitrally_onboarding_owner USING(true) WITH CHECK(true);
CREATE POLICY onboarding_invite_revoke ON public.invitations FOR UPDATE TO unitrally_onboarding_owner USING(true) WITH CHECK(true);
CREATE FUNCTION unitrally_security.revoke_property_grant(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $revoke$
DECLARE p jsonb; g public.membership_roles%ROWTYPE; actor uuid;
BEGIN
 p:=unitrally_security.verified_context(); IF p IS NULL OR p->>5 NOT IN ('property.access.manage','property.access.delegate') THEN RAISE EXCEPTION 'Access denied'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>4,72461)); p:=unitrally_security.lock_identity();
 IF p IS NULL THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT * INTO STRICT g FROM public.membership_roles WHERE id=target AND company_id=(p->>4)::uuid FOR UPDATE;
 SELECT id INTO STRICT actor FROM public.profiles WHERE auth_subject=p->>2 AND auth_issuer='unitrally:better-auth' AND suspended_at IS NULL;
 IF g.scope_type<>'property' OR g.property_id IS NULL OR NOT unitrally_security.authorize(g.company_id,g.property_id,p->>5)
 THEN RAISE EXCEPTION 'Access denied'; END IF;
 IF p->>5='property.access.delegate' AND (EXISTS(SELECT 1 FROM public.company_memberships WHERE id=g.membership_id AND user_id=actor)
 OR NOT unitrally_onboarding.may_assign(g.company_id,g.role_id,g.property_id)) THEN RAISE EXCEPTION 'Delegation denied'; END IF;
 IF g.revoked_at IS NOT NULL THEN RETURN; END IF;
 UPDATE public.membership_roles SET revoked_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=g.id;
 INSERT INTO public.audit_events(company_id,property_id,actor_type,actor_id,action,entity_type,entity_id) VALUES(g.company_id,g.property_id,'profile',actor::text,'property.access.revoke','membership_role',g.id::text);
END $revoke$;
CREATE FUNCTION unitrally_security.revoke_invitation(target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $revoke$
DECLARE p jsonb; i public.invitations%ROWTYPE; actor uuid; g record;
BEGIN
 p:=unitrally_security.verified_context(); IF p IS NULL OR p->>5 NOT IN ('company.members.invite','property.access.delegate') THEN RAISE EXCEPTION 'Access denied'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>4,72461)); p:=unitrally_security.lock_identity();
 IF p IS NULL THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT * INTO STRICT i FROM public.invitations WHERE id=target AND company_id=(p->>4)::uuid;
 SELECT id INTO STRICT actor FROM public.profiles WHERE auth_subject=p->>2 AND auth_issuer='unitrally:better-auth' AND suspended_at IS NULL;
 IF p->>5='property.access.delegate' AND NOT EXISTS(SELECT 1 FROM public.company_memberships WHERE id=i.inviter_membership_id AND user_id=actor) THEN RAISE EXCEPTION 'Access denied'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.invitation_grants WHERE invitation_id=i.id) THEN RAISE EXCEPTION 'Access denied'; END IF;
 FOR g IN SELECT * FROM public.invitation_grants WHERE invitation_id=i.id LOOP
  IF NOT unitrally_security.authorize(i.company_id,g.property_id,p->>5) OR NOT unitrally_onboarding.may_assign(i.company_id,g.role_id,g.property_id) THEN RAISE EXCEPTION 'Access denied'; END IF;
 END LOOP;
 IF i.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'Invitation already consumed'; END IF;
 IF i.revoked_at IS NOT NULL THEN RETURN; END IF;
 UPDATE public.invitations SET revoked_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=i.id;
 INSERT INTO public.audit_events(company_id,actor_type,actor_id,action,entity_type,entity_id) VALUES(i.company_id,'profile',actor::text,'invitation.revoke','invitation',i.id::text);
END $revoke$;

-- Default-deny every new function, including private intent resolvers.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA unitrally_onboarding FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
REVOKE ALL ON FUNCTION unitrally_security.revoke_property_grant(uuid),unitrally_security.revoke_invitation(uuid) FROM PUBLIC,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.revoke_property_grant(uuid),unitrally_security.revoke_invitation(uuid) TO unitrally_runtime;
REVOKE ALL ON FUNCTION unitrally_security.self_access() FROM PUBLIC,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.self_access() TO unitrally_runtime;
REVOKE ALL ON FUNCTION unitrally_security.take_rate_limit(text,text) FROM PUBLIC,unitrally_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.take_rate_limit(text,text) TO unitrally_auth_runtime;
REVOKE ALL ON FUNCTION unitrally_security.issue_invitation(uuid,text,text,uuid,uuid,timestamptz,timestamptz,timestamptz) FROM PUBLIC,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.issue_invitation(uuid,text,text,uuid,uuid,timestamptz,timestamptz,timestamptz) TO unitrally_runtime;
REVOKE ALL ON FUNCTION unitrally_security.prepare_company(uuid,text,text,uuid,text,timestamptz,text,text),unitrally_security.activate_company(text),unitrally_security.revoke_membership(uuid),unitrally_security.begin_ownership(text,text),unitrally_security.consume_ownership(text,text) FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime;
GRANT EXECUTE ON FUNCTION unitrally_security.prepare_company(uuid,text,text,uuid,text,timestamptz,text,text),unitrally_security.activate_company(text),unitrally_security.revoke_membership(uuid) TO unitrally_runtime;
SET ROLE unitrally_policy_owner;
GRANT USAGE ON SCHEMA unitrally_security TO unitrally_auth_runtime;
SET ROLE neondb_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.begin_ownership(text,text),unitrally_security.consume_ownership(text,text) TO unitrally_auth_runtime;
GRANT USAGE,CREATE ON SCHEMA unitrally_onboarding TO unitrally_onboarding_owner;
DO $owners$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['recipes','operators','intents','ownership_challenges','request_limits'] LOOP EXECUTE format('ALTER TABLE unitrally_onboarding.%I OWNER TO unitrally_onboarding_owner',t); END LOOP;
END $owners$;
ALTER FUNCTION unitrally_onboarding.enrollment_intent(text) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_onboarding.may_assign(uuid,uuid,uuid) OWNER TO unitrally_onboarding_owner;
SET ROLE unitrally_policy_owner;
GRANT CREATE ON SCHEMA unitrally_security TO unitrally_onboarding_owner;
SET ROLE neondb_owner;
ALTER FUNCTION unitrally_security.prepare_company(uuid,text,text,uuid,text,timestamptz,text,text) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.activate_company(text) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.revoke_membership(uuid) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.begin_ownership(text,text) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.consume_ownership(text,text) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.issue_invitation(uuid,text,text,uuid,uuid,timestamptz,timestamptz,timestamptz) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.take_rate_limit(text,text) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.self_access() OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.revoke_property_grant(uuid) OWNER TO unitrally_onboarding_owner;
ALTER FUNCTION unitrally_security.revoke_invitation(uuid) OWNER TO unitrally_onboarding_owner;
ALTER SCHEMA unitrally_onboarding OWNER TO unitrally_onboarding_owner;
SET ROLE unitrally_policy_owner;
REVOKE CREATE ON SCHEMA unitrally_security FROM unitrally_onboarding_owner;
REVOKE USAGE,CREATE ON SCHEMA unitrally_security FROM neondb_owner;
SET ROLE neondb_owner;
REVOKE unitrally_onboarding_owner,unitrally_policy_owner FROM neondb_owner;
DO $post$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_onboarding_owner' AND (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='unitrally_onboarding_owner'))
 OR has_schema_privilege('unitrally_runtime','unitrally_onboarding','USAGE') OR has_schema_privilege('unitrally_auth_runtime','unitrally_onboarding','USAGE')
 OR has_schema_privilege('unitrally_onboarding_owner','unitrally_security','CREATE')
 THEN RAISE EXCEPTION 'Onboarding role/schema boundary failed'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='unitrally_onboarding' AND t.relkind='r'
 AND (NOT t.relrowsecurity OR NOT t.relforcerowsecurity OR has_table_privilege('unitrally_runtime',t.oid,'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('unitrally_auth_runtime',t.oid,'SELECT,INSERT,UPDATE,DELETE')))
 THEN RAISE EXCEPTION 'Private onboarding table boundary failed'; END IF;
END $post$;
COMMIT;
