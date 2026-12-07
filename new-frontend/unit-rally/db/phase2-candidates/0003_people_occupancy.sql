-- OFFLINE PHASE 2 CANDIDATE. Separate migration/security approval required.
BEGIN;
SET LOCAL search_path=pg_catalog,public,unitrally_extensions,pg_temp;
CREATE TABLE "public"."occupancies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"primary_person_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	CONSTRAINT "p2_occupancy_scope_id" UNIQUE("company_id","property_id","id"),
	CONSTRAINT "p2_occupancy_dates" CHECK ("occupancies"."end_date" IS NULL OR "occupancies"."end_date">"occupancies"."start_date")
);

ALTER TABLE "public"."occupancies" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."occupancy_members" (
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"occupancy_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	CONSTRAINT "occupancy_members_company_id_property_id_occupancy_id_person_id_pk" PRIMARY KEY("company_id","property_id","occupancy_id","person_id")
);

ALTER TABLE "public"."occupancy_members" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."occupancy_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"occupancy_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text,
	CONSTRAINT "p2_movement_once" UNIQUE("company_id","occupancy_id","kind"),
	CONSTRAINT "p2_movement_kind" CHECK ("occupancy_movements"."kind" IN ('move-in','move-out'))
);

ALTER TABLE "public"."occupancy_movements" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."occupancy_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"digest" text NOT NULL,
	CONSTRAINT "p2_request_digest" CHECK ("occupancy_requests"."digest" ~ '^[a-f0-9]{64}$')
);

ALTER TABLE "public"."occupancy_requests" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."occupancy_workspaces" (
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "occupancy_workspaces_company_id_property_id_pk" PRIMARY KEY("company_id","property_id"),
	CONSTRAINT "p2_workspace_revision" CHECK ("occupancy_workspaces"."revision">=0)
);

ALTER TABLE "public"."occupancy_workspaces" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"resident" boolean NOT NULL,
	"owner" boolean NOT NULL,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "p2_person_company_id_uq" UNIQUE("company_id","id"),
	CONSTRAINT "p2_person_name" CHECK (length(btrim("people"."full_name")) BETWEEN 1 AND 200),
	CONSTRAINT "p2_person_role" CHECK ("people"."resident" OR "people"."owner"),
	CONSTRAINT "p2_person_version" CHECK ("people"."version">0)
);

ALTER TABLE "public"."people" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."person_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "p2_person_contact_kind" UNIQUE("company_id","person_id","kind"),
	CONSTRAINT "p2_contact_kind" CHECK ("person_contacts"."kind" IN ('email','phone')),
	CONSTRAINT "p2_contact_size" CHECK (length("person_contacts"."value") BETWEEN 1 AND 320)
);

ALTER TABLE "public"."person_contacts" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."person_properties" (
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	CONSTRAINT "person_properties_company_id_property_id_person_id_pk" PRIMARY KEY("company_id","property_id","person_id")
);

ALTER TABLE "public"."person_properties" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."unit_ownerships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	CONSTRAINT "p2_ownership_dates" CHECK ("unit_ownerships"."end_date" IS NULL OR "unit_ownerships"."end_date">"unit_ownerships"."start_date")
);

ALTER TABLE "public"."unit_ownerships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."occupancies" ADD CONSTRAINT "occupancies_company_id_property_id_unit_id_units_company_id_property_id_id_fk" FOREIGN KEY ("company_id","property_id","unit_id") REFERENCES "public"."units"("company_id","property_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."occupancies" ADD CONSTRAINT "occupancies_company_id_property_id_primary_person_id_person_properties_company_id_property_id_person_id_fk" FOREIGN KEY ("company_id","property_id","primary_person_id") REFERENCES "public"."person_properties"("company_id","property_id","person_id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."occupancy_members" ADD CONSTRAINT "occupancy_members_company_id_property_id_occupancy_id_occupancies_company_id_property_id_id_fk" FOREIGN KEY ("company_id","property_id","occupancy_id") REFERENCES "public"."occupancies"("company_id","property_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."occupancy_members" ADD CONSTRAINT "occupancy_members_company_id_property_id_person_id_person_properties_company_id_property_id_person_id_fk" FOREIGN KEY ("company_id","property_id","person_id") REFERENCES "public"."person_properties"("company_id","property_id","person_id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."occupancy_movements" ADD CONSTRAINT "occupancy_movements_company_id_property_id_occupancy_id_occupancies_company_id_property_id_id_fk" FOREIGN KEY ("company_id","property_id","occupancy_id") REFERENCES "public"."occupancies"("company_id","property_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."occupancy_requests" ADD CONSTRAINT "occupancy_requests_company_id_property_id_properties_company_id_id_fk" FOREIGN KEY ("company_id","property_id") REFERENCES "public"."properties"("company_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."occupancy_workspaces" ADD CONSTRAINT "occupancy_workspaces_company_id_property_id_properties_company_id_id_fk" FOREIGN KEY ("company_id","property_id") REFERENCES "public"."properties"("company_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."people" ADD CONSTRAINT "people_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."person_contacts" ADD CONSTRAINT "person_contacts_company_id_person_id_people_company_id_id_fk" FOREIGN KEY ("company_id","person_id") REFERENCES "public"."people"("company_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."person_properties" ADD CONSTRAINT "person_properties_company_id_person_id_people_company_id_id_fk" FOREIGN KEY ("company_id","person_id") REFERENCES "public"."people"("company_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."person_properties" ADD CONSTRAINT "person_properties_company_id_property_id_properties_company_id_id_fk" FOREIGN KEY ("company_id","property_id") REFERENCES "public"."properties"("company_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."unit_ownerships" ADD CONSTRAINT "unit_ownerships_company_id_property_id_unit_id_units_company_id_property_id_id_fk" FOREIGN KEY ("company_id","property_id","unit_id") REFERENCES "public"."units"("company_id","property_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "public"."unit_ownerships" ADD CONSTRAINT "unit_ownerships_company_id_property_id_person_id_person_properties_company_id_property_id_person_id_fk" FOREIGN KEY ("company_id","property_id","person_id") REFERENCES "public"."person_properties"("company_id","property_id","person_id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "p2_occupancy_unit_history" ON "occupancies" USING btree ("company_id","property_id","unit_id","start_date");
CREATE INDEX "p2_members_person" ON "occupancy_members" USING btree ("company_id","property_id","person_id");
CREATE INDEX "p2_movement_scope" ON "occupancy_movements" USING btree ("company_id","property_id","effective_date");
CREATE INDEX "p2_person_directory" ON "people" USING btree ("company_id","archived_at","full_name");
CREATE INDEX "p2_owner_unit_history" ON "unit_ownerships" USING btree ("company_id","property_id","unit_id","start_date");
-- Appended to the separately reviewed Phase 2 forward candidate. No grant or role activation.
-- Founder confirmed one household per unit, with multiple members (2026-10-31).
ALTER TABLE public.occupancies ADD CONSTRAINT p2_household_no_overlap EXCLUDE USING gist
 (company_id unitrally_extensions.gist_uuid_ops WITH =, unit_id unitrally_extensions.gist_uuid_ops WITH =,
  daterange(start_date,end_date,'[)') WITH &&);
ALTER TABLE public.unit_ownerships ADD CONSTRAINT p2_same_owner_no_overlap EXCLUDE USING gist
 (company_id unitrally_extensions.gist_uuid_ops WITH =, unit_id unitrally_extensions.gist_uuid_ops WITH =,
  person_id unitrally_extensions.gist_uuid_ops WITH =, daterange(start_date,end_date,'[)') WITH &&);
ALTER TABLE public.occupancies ADD CONSTRAINT p2_finite_occupancy_dates CHECK(isfinite(start_date) AND (end_date IS NULL OR isfinite(end_date)));
ALTER TABLE public.unit_ownerships ADD CONSTRAINT p2_finite_ownership_dates CHECK(isfinite(start_date) AND (end_date IS NULL OR isfinite(end_date)));
-- The primary contact must belong to this same household by transaction commit.
ALTER TABLE public.occupancies ADD CONSTRAINT p2_primary_household_member
 FOREIGN KEY(company_id,property_id,id,primary_person_id)
 REFERENCES public.occupancy_members(company_id,property_id,occupancy_id,person_id)
 DEFERRABLE INITIALLY DEFERRED;
-- End a historical period once; never repurpose it for a different unit/person/date.
CREATE FUNCTION public.p2_preserve_period() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Occupancy and ownership history cannot be deleted'; END IF;
 IF (to_jsonb(NEW)-'end_date') IS DISTINCT FROM (to_jsonb(OLD)-'end_date')
 OR OLD.end_date IS NOT NULL THEN RAISE EXCEPTION 'Historical period is immutable'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.p2_preserve_period() FROM PUBLIC;
CREATE TRIGGER p2_occupancy_history BEFORE UPDATE OR DELETE ON public.occupancies
FOR EACH ROW EXECUTE FUNCTION public.p2_preserve_period();
CREATE FUNCTION public.p2_validate_relationship() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.units u JOIN public.floors f ON f.company_id=u.company_id AND f.property_id=u.property_id AND f.id=u.floor_id
 JOIN public.properties p ON p.company_id=u.company_id AND p.id=u.property_id
 LEFT JOIN public.blocks b ON b.company_id=f.company_id AND b.property_id=f.property_id AND b.id=f.block_id
 WHERE u.company_id=NEW.company_id AND u.property_id=NEW.property_id AND u.id=NEW.unit_id
 AND u.archived_at IS NULL AND f.archived_at IS NULL AND p.archived_at IS NULL AND (f.block_id IS NULL OR b.archived_at IS NULL))
 THEN RAISE EXCEPTION 'Active unit and ancestors required'; END IF;
 IF TG_TABLE_NAME='unit_ownerships' THEN
  IF NOT EXISTS(SELECT 1 FROM public.people WHERE company_id=NEW.company_id AND id=NEW.person_id AND owner AND archived_at IS NULL)
  THEN RAISE EXCEPTION 'Active recorded owner required'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.people WHERE company_id=NEW.company_id AND id=NEW.primary_person_id AND resident AND archived_at IS NULL)
  THEN RAISE EXCEPTION 'Active resident primary contact required'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.p2_validate_relationship() FROM PUBLIC;
CREATE TRIGGER p2_occupancy_parent BEFORE INSERT ON public.occupancies FOR EACH ROW EXECUTE FUNCTION public.p2_validate_relationship();
CREATE TRIGGER p2_ownership_parent BEFORE INSERT ON public.unit_ownerships FOR EACH ROW EXECUTE FUNCTION public.p2_validate_relationship();
CREATE FUNCTION public.p2_preserve_member() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$ BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Historical members cannot be overwritten or deleted'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.people WHERE company_id=NEW.company_id AND id=NEW.person_id AND resident AND archived_at IS NULL)
 THEN RAISE EXCEPTION 'Active household resident required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.occupancies WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.occupancy_id AND end_date IS NULL)
 THEN RAISE EXCEPTION 'Open household required'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.p2_preserve_member() FROM PUBLIC;
CREATE TRIGGER p2_household_members BEFORE INSERT OR UPDATE OR DELETE ON public.occupancy_members FOR EACH ROW EXECUTE FUNCTION public.p2_preserve_member();
CREATE FUNCTION public.p2_movement_history() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$ BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Move events are append-only'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.occupancies o WHERE o.company_id=NEW.company_id AND o.property_id=NEW.property_id AND o.id=NEW.occupancy_id
 AND ((NEW.kind='move-in' AND NEW.effective_date=o.start_date) OR (NEW.kind='move-out' AND NEW.effective_date=o.end_date)))
 THEN RAISE EXCEPTION 'Move event must match household boundary'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.p2_movement_history() FROM PUBLIC;
CREATE TRIGGER p2_movement_boundary BEFORE INSERT OR UPDATE OR DELETE ON public.occupancy_movements FOR EACH ROW EXECUTE FUNCTION public.p2_movement_history();
CREATE TRIGGER p2_ownership_history BEFORE UPDATE OR DELETE ON public.unit_ownerships
FOR EACH ROW EXECUTE FUNCTION public.p2_preserve_period();
-- Contact audience, operation permissions and reviewed helper ownership remain pending.
-- No P1 permission is treated as resident/owner permission. Deny even inherited default grants.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['people','person_properties','person_contacts','unit_ownerships','occupancies','occupancy_members','occupancy_movements','occupancy_workspaces','occupancy_requests'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime',t);
  EXECUTE format('CREATE POLICY p2_pending_deny ON public.%I AS RESTRICTIVE FOR ALL USING(false) WITH CHECK(false)',t);
 END LOOP;
END $$;

COMMIT;
