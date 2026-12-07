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
