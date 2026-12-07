-- OFFLINE REVIEW CANDIDATE ONLY. Apply together with 0000 in ONE reviewed transaction.
-- No policies, data grants, login activation, provider-role/default changes or signing keys.
-- Native exclusion constraints serialize conflicting grants, including concurrent writers.
CREATE SCHEMA unitrally_extensions;
--> statement-breakpoint
REVOKE ALL ON SCHEMA unitrally_extensions FROM PUBLIC, unitrally_runtime;
--> statement-breakpoint
CREATE EXTENSION btree_gist WITH SCHEMA unitrally_extensions VERSION '1.8';
--> statement-breakpoint
-- Trusted extension members belong to the bootstrap superuser, not this operator.
-- Preserve their provider ACLs. Deny schema lookup/creation; verify extension
-- membership, bootstrap ownership, invoker behavior and effective access separately.
ALTER TABLE public.membership_roles ADD CONSTRAINT grant_company_no_overlap
EXCLUDE USING gist (
 company_id unitrally_extensions.gist_uuid_ops WITH =,
 membership_id unitrally_extensions.gist_uuid_ops WITH =,
 role_id unitrally_extensions.gist_uuid_ops WITH =,
 (CASE WHEN revoked_at IS NOT NULL AND revoked_at <= valid_from THEN 'empty'::tstzrange
  ELSE tstzrange(valid_from, least(valid_to, revoked_at), '[)') END) WITH &&
) WHERE (scope_type = 'company');
--> statement-breakpoint
ALTER TABLE public.membership_roles ADD CONSTRAINT grant_property_no_overlap
EXCLUDE USING gist (
 company_id unitrally_extensions.gist_uuid_ops WITH =,
 membership_id unitrally_extensions.gist_uuid_ops WITH =,
 role_id unitrally_extensions.gist_uuid_ops WITH =,
 property_id unitrally_extensions.gist_uuid_ops WITH =,
 (CASE WHEN revoked_at IS NOT NULL AND revoked_at <= valid_from THEN 'empty'::tstzrange
  ELSE tstzrange(valid_from, least(valid_to, revoked_at), '[)') END) WITH &&
) WHERE (scope_type = 'property');
--> statement-breakpoint
REVOKE ALL ON SCHEMA unitrally_auth FROM PUBLIC, unitrally_runtime;
--> statement-breakpoint
DO $deny$
DECLARE t record;
BEGIN
 FOR t IN
   SELECT * FROM (VALUES
     ('public','audit_events'),('public','blocks'),('public','companies'),
     ('public','company_memberships'),('public','delegation_allowed_permissions'),
     ('public','delegation_allowed_roles'),('public','delegation_authorities'),
     ('public','floors'),('public','invitation_grants'),('public','invitations'),
     ('public','membership_roles'),('public','permissions'),('public','profiles'),
     ('public','properties'),('public','provisioning_requests'),
     ('public','role_permissions'),('public','roles'),('public','units'),
     ('unitrally_auth','account'),('unitrally_auth','session'),
     ('unitrally_auth','user'),('unitrally_auth','verification')) AS approved(nspname,relname)
 LOOP
   EXECUTE pg_catalog.format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',t.nspname,t.relname);
   EXECUTE pg_catalog.format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',t.nspname,t.relname);
   EXECUTE pg_catalog.format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC, unitrally_runtime',t.nspname,t.relname);
 END LOOP;
END;
$deny$;
--> statement-breakpoint
CREATE FUNCTION public.reject_audit_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $audit$
BEGIN
 RAISE EXCEPTION 'Audit events are append-only' USING ERRCODE='42501';
END;
$audit$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reject_audit_mutation() FROM PUBLIC, unitrally_runtime;
--> statement-breakpoint
CREATE TRIGGER audit_no_update_delete BEFORE UPDATE OR DELETE ON public.audit_events
FOR EACH ROW EXECUTE FUNCTION public.reject_audit_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON public.audit_events
FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();
-- Default-deny until a separately reviewed verifier/policy/Auth-role migration.
-- No permissive placeholder policy based on unsigned GUCs is accepted.
