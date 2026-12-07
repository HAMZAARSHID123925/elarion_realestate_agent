-- Milestone E forward-only worker candidate; does not modify A/B/C or activate LOGIN.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
DO $gate$ BEGIN
 IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'MILESTONE_E_REVIEWED' OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner' OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904' OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv' THEN RAISE EXCEPTION 'Reviewed target/package required'; END IF;
END $gate$;
DO $pre$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_mail_runtime') OR NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='unitrally_staff') THEN RAISE EXCEPTION 'Worker prerequisite/conflict'; END IF; END $pre$;
CREATE ROLE unitrally_mail_runtime NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
GRANT CONNECT ON DATABASE neondb TO unitrally_mail_runtime;
GRANT unitrally_staff_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
SET ROLE unitrally_staff_owner;
ALTER TABLE unitrally_staff.invitation_outbox ADD COLUMN delivery_state text NOT NULL DEFAULT 'pending' CHECK(delivery_state IN ('pending','leased','submitted','suppressed'));
ALTER TABLE unitrally_staff.invitation_outbox ADD COLUMN lease_token uuid;
ALTER TABLE unitrally_staff.invitation_outbox ADD COLUMN lease_until timestamptz;
ALTER TABLE unitrally_staff.invitation_outbox ADD COLUMN submitted_at timestamptz;
ALTER TABLE unitrally_staff.invitation_outbox ADD CONSTRAINT delivery_lease_shape CHECK((delivery_state='pending' AND lease_token IS NULL AND lease_until IS NULL) OR (delivery_state<>'pending' AND lease_token IS NOT NULL AND lease_until IS NOT NULL));
CREATE POLICY outbox_update ON unitrally_staff.invitation_outbox FOR UPDATE TO unitrally_staff_owner USING(true) WITH CHECK(true);
CREATE FUNCTION unitrally_staff.claim_delivery(token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE row unitrally_staff.invitation_outbox%ROWTYPE;
BEGIN
 IF token IS NULL THEN RAISE EXCEPTION 'Missing lease'; END IF;
 SELECT * INTO row FROM unitrally_staff.invitation_outbox WHERE delivery_state='pending' ORDER BY created_at,request_id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE unitrally_staff.invitation_outbox SET delivery_state='leased',lease_token=token,lease_until=clock_timestamp()+interval '2 minutes' WHERE request_id=row.request_id;
 RETURN jsonb_build_object('companyId',row.company_id,'requestId',row.request_id,'keyId',row.key_id,'nonce',encode(row.nonce,'hex'),'ciphertext',encode(row.ciphertext,'hex'),'tag',encode(row.tag,'hex'));
END $fn$;
CREATE FUNCTION unitrally_staff.delivery_intent(request uuid,token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE box unitrally_staff.invitation_outbox%ROWTYPE; inv public.invitations%ROWTYPE; g record; admin_invite boolean; now_at timestamptz;
BEGIN
 SELECT * INTO box FROM unitrally_staff.invitation_outbox WHERE request_id=request;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(box.company_id::text,72461));
 SELECT * INTO box FROM unitrally_staff.invitation_outbox WHERE request_id=request FOR UPDATE;
 now_at:=clock_timestamp();
 IF box.delivery_state<>'leased' OR box.lease_token IS DISTINCT FROM token OR box.lease_until<=now_at THEN RETURN NULL; END IF;
 SELECT * INTO inv FROM public.invitations WHERE id=request AND company_id=box.company_id;
 IF NOT FOUND OR inv.consumed_at IS NOT NULL OR inv.revoked_at IS NOT NULL OR inv.superseded_at IS NOT NULL OR inv.expires_at<=now_at OR NOT EXISTS(SELECT 1 FROM public.companies WHERE id=inv.company_id AND archived_at IS NULL AND suspended_at IS NULL) THEN RETURN NULL; END IF;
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

 RETURN jsonb_build_object('companyId',inv.company_id,'requestId',inv.id,'allowed',true,'recipient',inv.recipient_email,'capabilityDigest',inv.token_digest,'expiresAt',to_char(inv.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
EXCEPTION WHEN insufficient_privilege THEN RETURN NULL;
END $fn$;
CREATE FUNCTION unitrally_staff.finish_delivery(request uuid,token uuid,state text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE changed integer;
BEGIN
 IF state IS NULL OR state NOT IN ('submitted','suppressed') THEN RAISE EXCEPTION 'Invalid delivery disposition'; END IF;
 UPDATE unitrally_staff.invitation_outbox SET delivery_state=state,submitted_at=CASE WHEN state='submitted' THEN clock_timestamp() END WHERE request_id=request AND delivery_state='leased' AND lease_token=token;
 GET DIAGNOSTICS changed=ROW_COUNT; RETURN changed=1;
END $fn$;
REVOKE ALL ON FUNCTION unitrally_staff.claim_delivery(uuid),unitrally_staff.delivery_intent(uuid,uuid),unitrally_staff.finish_delivery(uuid,uuid,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA unitrally_staff TO unitrally_mail_runtime;
GRANT EXECUTE ON FUNCTION unitrally_staff.claim_delivery(uuid),unitrally_staff.delivery_intent(uuid,uuid),unitrally_staff.finish_delivery(uuid,uuid,text) TO unitrally_mail_runtime;
SET ROLE neondb_owner;
REVOKE unitrally_staff_owner FROM neondb_owner;
DO $post$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_mail_runtime' AND NOT(rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)) OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='unitrally_mail_runtime')) OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='unitrally_staff' AND c.relname='invitation_outbox' AND has_table_privilege('unitrally_mail_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE')) OR pg_has_role('neondb_owner','unitrally_staff_owner','SET') THEN RAISE EXCEPTION 'Worker boundary failed'; END IF;
END $post$;
COMMIT;
