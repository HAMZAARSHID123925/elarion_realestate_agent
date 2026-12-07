-- OFFLINE CANDIDATE ONLY. Requires separately reviewed Milestone A activation.
-- Do not append to or replay the applied foundation / Milestone A packages.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
DO $gate$ BEGIN
 IF current_setting('unitrally.activation_package',true) IS DISTINCT FROM 'MILESTONE_B_REVIEWED'
 OR current_database()<>'neondb' OR current_user<>'neondb_owner' OR session_user<>'neondb_owner'
 OR current_setting('neon.project_id',true) IS DISTINCT FROM 'damp-sun-42828904'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-solitary-dawn-b400xlnv'
 THEN RAISE EXCEPTION 'OFFLINE CANDIDATE'; END IF;
END $gate$;
DO $prerequisite$ BEGIN
 -- Catalog OIDs avoid requiring the operator to resolve names through private
 -- schema USAGE, which Milestone A deliberately removes from that operator.
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security' AND p.proname='lock_identity' AND p.pronargs=0 AND pg_get_userbyid(p.proowner)='unitrally_policy_owner')
 OR NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security' AND p.proname='revoke_membership' AND p.pronargs=1 AND p.proargtypes[0]='uuid'::regtype AND pg_get_userbyid(p.proowner)='unitrally_onboarding_owner')
 THEN RAISE EXCEPTION 'Milestone A prerequisites missing'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_building_owner')
 OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='unitrally_buildings')
 THEN RAISE EXCEPTION 'Existing building package requires read-only reconciliation'; END IF;
END $prerequisite$;
CREATE ROLE unitrally_building_owner NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
GRANT unitrally_building_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
CREATE SCHEMA unitrally_buildings AUTHORIZATION unitrally_building_owner;
SET ROLE unitrally_building_owner;
REVOKE ALL ON SCHEMA unitrally_buildings FROM PUBLIC;
SET ROLE neondb_owner;
GRANT USAGE ON SCHEMA public TO unitrally_building_owner;
-- Fresh expiry after a lock wait; no bearer token, email, password or Auth writes.
GRANT USAGE ON SCHEMA unitrally_auth TO unitrally_building_owner;
GRANT SELECT(id,user_id,expires_at) ON unitrally_auth.session TO unitrally_building_owner;
CREATE POLICY buildings_session_reader ON unitrally_auth.session FOR SELECT TO unitrally_building_owner USING(true);
GRANT unitrally_policy_owner TO neondb_owner WITH INHERIT FALSE,SET TRUE;
SET ROLE unitrally_policy_owner;
GRANT USAGE ON SCHEMA unitrally_security TO unitrally_building_owner;
GRANT EXECUTE ON FUNCTION unitrally_security.verified_context(),unitrally_security.lock_identity() TO unitrally_building_owner;
SET ROLE neondb_owner;
DO $acl$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['profiles','companies','company_memberships','membership_roles','roles','role_permissions','permissions','properties','blocks','floors','units'] LOOP
  EXECUTE format('GRANT SELECT ON public.%I TO unitrally_building_owner',t);
  EXECUTE format('CREATE POLICY buildings_reader ON public.%I FOR SELECT TO unitrally_building_owner USING(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['properties','blocks','floors','units'] LOOP
  EXECUTE format('GRANT INSERT,UPDATE ON public.%I TO unitrally_building_owner',t);
  EXECUTE format('CREATE POLICY buildings_insert ON public.%I FOR INSERT TO unitrally_building_owner WITH CHECK(true)',t);
  EXECUTE format('CREATE POLICY buildings_update ON public.%I FOR UPDATE TO unitrally_building_owner USING(true) WITH CHECK(true)',t);
 END LOOP;
END $acl$;
GRANT INSERT ON public.audit_events TO unitrally_building_owner;
CREATE POLICY buildings_audit ON public.audit_events FOR INSERT TO unitrally_building_owner WITH CHECK(true);
SET ROLE unitrally_building_owner;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Private helper. Authenticated scope is independent of property lifecycle so
-- an explicitly authorized archived property can be restored. It grants nothing
-- to callers: entry points bind the signed purpose and validate lifecycle below.
CREATE FUNCTION unitrally_buildings.allowed(c uuid,b uuid,k text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
 SELECT EXISTS(
 SELECT 1 FROM public.profiles pr
 JOIN unitrally_auth.session live_session ON live_session.user_id=pr.auth_subject
 AND live_session.id=unitrally_security.verified_context()->>3 AND live_session.expires_at>clock_timestamp()
 JOIN public.company_memberships m ON m.user_id=pr.id AND m.company_id=c
 JOIN public.companies co ON co.id=m.company_id AND co.suspended_at IS NULL AND co.archived_at IS NULL
 JOIN public.membership_roles g ON g.company_id=m.company_id AND g.membership_id=m.id
 JOIN public.roles r ON r.company_id=g.company_id AND r.id=g.role_id AND r.archived_at IS NULL
 JOIN public.role_permissions rp ON rp.company_id=r.company_id AND rp.role_id=r.id AND rp.permission_key=k
 JOIN public.permissions pe ON pe.key=rp.permission_key AND pe.catalog_version=1
 WHERE pr.auth_subject=unitrally_security.verified_context()->>2 AND pr.auth_issuer='unitrally:better-auth' AND pr.suspended_at IS NULL
 AND unitrally_security.verified_context()->>4=c::text
 AND (unitrally_security.verified_context()->>10)::bigint>floor(extract(epoch FROM clock_timestamp()))::bigint
 AND m.suspended_at IS NULL AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp() AND (m.valid_to IS NULL OR m.valid_to>clock_timestamp())
 AND g.revoked_at IS NULL AND g.valid_from<=clock_timestamp() AND (g.valid_to IS NULL OR g.valid_to>clock_timestamp())
 AND ((g.scope_type='company' AND g.property_id IS NULL) OR (b IS NOT NULL AND g.scope_type='property' AND g.property_id=b AND k<>'property.create'))
 AND (b IS NULL OR EXISTS(SELECT 1 FROM public.properties p WHERE p.id=b AND p.company_id=c))
 )
$f$;
REVOKE ALL ON FUNCTION unitrally_buildings.allowed(uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION unitrally_buildings.records(c uuid,k text) RETURNS SETOF jsonb
LANGUAGE sql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
 SELECT jsonb_build_object('id',x.id,'companyId',c,'propertyId',x.property_id,'kind',k,'version',x.version,'archivedAt',x.archived_at,'fields',x.fields,
 'capabilities',(SELECT coalesce(jsonb_agg(a),'[]'::jsonb) FROM unnest(ARRAY['update','archive','restore']) a WHERE unitrally_buildings.allowed(c,x.property_id,CASE WHEN k='unit' THEN 'unit.'||a ELSE 'property.'||a END)))
 FROM (
 SELECT p.id,p.id AS property_id,p.version,p.archived_at,jsonb_build_object('name',p.name,'location',coalesce(p.address->>'display','')) AS fields FROM public.properties p WHERE k='building' AND p.company_id=c
 UNION ALL SELECT b.id,b.property_id,b.version,b.archived_at,jsonb_build_object('name',b.name) FROM public.blocks b WHERE k='block' AND b.company_id=c
 UNION ALL SELECT f.id,f.property_id,f.version,f.archived_at,jsonb_build_object('name',f.label,'blockId',f.block_id,'levelNumber',f.level_number) FROM public.floors f WHERE k='floor' AND f.company_id=c
 UNION ALL SELECT u.id,u.property_id,u.version,u.archived_at,jsonb_build_object('name',u.unit_number,'floorId',u.floor_id,'unitType',u.unit_type,'area',u.area,'areaUnit',u.area_unit) FROM public.units u WHERE k='unit' AND u.company_id=c
 ) x
$f$;
REVOKE ALL ON FUNCTION unitrally_buildings.records(uuid,text) FROM PUBLIC;

CREATE FUNCTION unitrally_buildings.list(q jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE p jsonb; c uuid; b uuid; k text; permission text; n integer; size integer; total bigint; items jsonb;
BEGIN
 p:=unitrally_security.verified_context(); c:=(q->>'companyId')::uuid; b:=(q->>'propertyId')::uuid; k:=q->>'kind';
 permission:=CASE WHEN k='unit' THEN 'unit.read' ELSE 'property.read' END;
 IF p IS NULL OR c IS NULL OR k IS NULL OR p->>4<>c::text OR p->>5<>permission OR k NOT IN ('building','block','floor','unit')
 OR (k<>'building' AND b IS NULL) OR q->>'status' IS NULL OR q->>'status' NOT IN ('active','archived','all')
 THEN RAISE EXCEPTION 'Workspace unavailable' USING ERRCODE='42501'; END IF;
 n:=(q->>'page')::integer; size:=(q->>'pageSize')::integer;
 IF n IS NULL OR n<1 OR n>100000 OR size IS NULL OR size<1 OR size>50 OR length(q->>'search')>200 THEN RAISE EXCEPTION 'Invalid query'; END IF;
 -- Serialize with the same company lock as grant revocation; refresh identity
 -- after waiting. This is deliberately coarse for the initial solo-dev system.
 PERFORM pg_advisory_xact_lock(hashtextextended(c::text,72461));
 p:=unitrally_security.lock_identity(); IF p IS NULL THEN RAISE EXCEPTION 'Access revoked' USING ERRCODE='42501'; END IF;
 WITH visible AS (
 SELECT r FROM unitrally_buildings.records(c,k) r
 WHERE unitrally_buildings.allowed(c,(r->>'propertyId')::uuid,permission)
 AND (b IS NULL OR r->>'propertyId'=b::text)
 AND (q->>'id' IS NULL OR r->>'id'=q->>'id')
 AND (q->>'status'='all' OR (q->>'status'='active')=(r->>'archivedAt' IS NULL))
 AND strpos(lower(r->'fields'->>'name'),lower(coalesce(q->>'search','')))>0
 ), page AS (SELECT r FROM visible ORDER BY (r->'fields'->>'name') COLLATE "C",r->>'id' LIMIT size OFFSET (n-1)*size)
 SELECT (SELECT count(*) FROM visible),coalesce((SELECT jsonb_agg(r) FROM page),'[]'::jsonb) INTO total,items;
 RETURN jsonb_build_object('items',items,'total',total,'page',n,'pageSize',size,'canCreate',unitrally_buildings.allowed(c,CASE WHEN k='building' THEN NULL ELSE b END,CASE WHEN k='building' THEN 'property.create' WHEN k='unit' THEN 'unit.create' ELSE 'property.update' END) AND (k='building' OR EXISTS(SELECT 1 FROM public.properties WHERE id=b AND company_id=c AND archived_at IS NULL)));
END $f$;
REVOKE ALL ON FUNCTION unitrally_buildings.list(jsonb) FROM PUBLIC;

CREATE FUNCTION unitrally_buildings.mutate(q jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $f$
DECLARE p jsonb; c uuid; b uuid; target uuid; actor uuid; k text; op text; permission text;
 tab text; col text; v integer; before_row jsonb; result jsonb; f jsonb; parent_floor uuid; parent_block uuid; locked_id uuid;
BEGIN
 p:=unitrally_security.verified_context(); c:=(q->>'companyId')::uuid; b:=(q->>'propertyId')::uuid; target:=(q->>'id')::uuid;
 k:=q->>'kind'; op:=q->>'operation'; v:=(q->>'expectedVersion')::integer; f:=q->'fields';
 IF k IS NULL OR op IS NULL OR k NOT IN ('building','block','floor','unit') OR op NOT IN ('create','update','archive','restore') OR c IS NULL OR b IS NULL OR target IS NULL OR v IS NULL
 OR (op='create')<>(v=0) OR v<0 OR (k='building' AND b<>target) THEN RAISE EXCEPTION 'Invalid command'; END IF;
 permission:=CASE WHEN k='unit' THEN 'unit.'||op WHEN k<>'building' AND op='create' THEN 'property.update' ELSE 'property.'||op END;
 IF p IS NULL OR p->>4<>c::text OR p->>5<>permission THEN RAISE EXCEPTION 'Workspace unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(c::text,72461));
 p:=unitrally_security.lock_identity();
 IF p IS NULL OR NOT unitrally_buildings.allowed(c,CASE WHEN k='building' AND op='create' THEN NULL ELSE b END,permission)
 THEN RAISE EXCEPTION 'Access revoked or record unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO STRICT actor FROM public.profiles WHERE auth_subject=p->>2 AND auth_issuer='unitrally:better-auth' AND suspended_at IS NULL;
 tab:=CASE k WHEN 'building' THEN 'properties' WHEN 'block' THEN 'blocks' WHEN 'floor' THEN 'floors' ELSE 'units' END;
 col:=CASE k WHEN 'floor' THEN 'label' WHEN 'unit' THEN 'unit_number' ELSE 'name' END;
 -- All interpolated identifiers above come exclusively from this closed mapping.
 IF op<>'create' THEN
  EXECUTE format('SELECT id FROM public.%I WHERE company_id=$1 AND id=$2 FOR UPDATE',tab) INTO locked_id USING c,target;
  IF locked_id IS NULL THEN RAISE EXCEPTION 'Unavailable record' USING ERRCODE='P0002'; END IF;
 END IF;
 SELECT r INTO before_row FROM unitrally_buildings.records(c,k) r WHERE r->>'id'=target::text AND r->>'propertyId'=b::text;
 IF op='create' AND before_row IS NOT NULL THEN RAISE EXCEPTION 'Identifier exists' USING ERRCODE='23505'; END IF;
 IF op<>'create' AND (before_row IS NULL OR (before_row->>'version')::integer<>v) THEN RAISE EXCEPTION 'Stale or unavailable record' USING ERRCODE='P0002'; END IF;
 IF op IN ('update','archive') AND before_row->>'archivedAt' IS NOT NULL THEN RAISE EXCEPTION 'Record archived' USING ERRCODE='P0002'; END IF;
 IF op='restore' AND before_row->>'archivedAt' IS NULL THEN RAISE EXCEPTION 'Record already active' USING ERRCODE='P0002'; END IF;
 IF k<>'building' AND NOT EXISTS(SELECT 1 FROM public.properties WHERE id=b AND company_id=c AND archived_at IS NULL) THEN RAISE EXCEPTION 'Inactive building' USING ERRCODE='42501'; END IF;
 IF op IN ('create','update') THEN
  IF jsonb_typeof(f)<>'object' OR f->>'name' IS NULL OR length(btrim(f->>'name'))=0 OR length(f->>'name')>500 THEN RAISE EXCEPTION 'Name required'; END IF;
  parent_block:=(f->>'blockId')::uuid; parent_floor:=(f->>'floorId')::uuid;
 ELSE
  parent_block:=(before_row->'fields'->>'blockId')::uuid; parent_floor:=(before_row->'fields'->>'floorId')::uuid;
 END IF;
 IF op IN ('create','update','restore') THEN
  IF k='floor' AND parent_block IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.blocks WHERE id=parent_block AND company_id=c AND property_id=b AND archived_at IS NULL) THEN RAISE EXCEPTION 'Inactive or foreign block' USING ERRCODE='42501'; END IF;
  IF k='unit' AND NOT EXISTS(SELECT 1 FROM public.floors fl WHERE fl.id=parent_floor AND fl.company_id=c AND fl.property_id=b AND fl.archived_at IS NULL AND (fl.block_id IS NULL OR EXISTS(SELECT 1 FROM public.blocks bl WHERE bl.id=fl.block_id AND bl.company_id=c AND bl.property_id=b AND bl.archived_at IS NULL))) THEN RAISE EXCEPTION 'Active floor required' USING ERRCODE='42501'; END IF;
  IF k='floor' AND op='update' AND parent_block IS DISTINCT FROM (before_row->'fields'->>'blockId')::uuid AND EXISTS(SELECT 1 FROM public.units WHERE company_id=c AND property_id=b AND floor_id=target) THEN RAISE EXCEPTION 'Populated floor relocation requires separate workflow' USING ERRCODE='P0002'; END IF;
 END IF;
 IF op='archive' THEN
  IF nullif(btrim(q->>'reason'),'') IS NULL OR length(q->>'reason')>2000 THEN RAISE EXCEPTION 'Archive reason required'; END IF;
  IF (k='building' AND (EXISTS(SELECT 1 FROM public.blocks WHERE company_id=c AND property_id=b AND archived_at IS NULL) OR EXISTS(SELECT 1 FROM public.floors WHERE company_id=c AND property_id=b AND archived_at IS NULL) OR EXISTS(SELECT 1 FROM public.units WHERE company_id=c AND property_id=b AND archived_at IS NULL)))
 OR (k='block' AND (EXISTS(SELECT 1 FROM public.floors WHERE company_id=c AND property_id=b AND block_id=target AND archived_at IS NULL) OR EXISTS(SELECT 1 FROM public.units u JOIN public.floors fl ON fl.company_id=u.company_id AND fl.property_id=u.property_id AND fl.id=u.floor_id WHERE u.company_id=c AND u.property_id=b AND fl.block_id=target AND u.archived_at IS NULL)))
  OR (k='floor' AND EXISTS(SELECT 1 FROM public.units WHERE company_id=c AND property_id=b AND floor_id=target AND archived_at IS NULL))
  THEN RAISE EXCEPTION 'Archive active descendants first' USING ERRCODE='P0002'; END IF;
  EXECUTE format('UPDATE public.%I SET archived_at=clock_timestamp(),archived_by=$1,archive_reason=$2,version=version+1,updated_at=clock_timestamp() WHERE company_id=$3 AND id=$4 AND version=$5',tab) USING actor,q->>'reason',c,target,v;
 ELSIF op='restore' THEN
  EXECUTE format('UPDATE public.%I SET archived_at=NULL,archived_by=NULL,archive_reason=NULL,version=version+1,updated_at=clock_timestamp() WHERE company_id=$1 AND id=$2 AND version=$3',tab) USING c,target,v;
 ELSE
  IF op='create' THEN
   IF k='building' THEN INSERT INTO public.properties(id,company_id,name,address) VALUES(target,c,f->>'name',jsonb_build_object('display',coalesce(f->>'location','')));
   ELSIF k='block' THEN INSERT INTO public.blocks(id,company_id,property_id,name) VALUES(target,c,b,f->>'name');
   ELSIF k='floor' THEN INSERT INTO public.floors(id,company_id,property_id,label,block_id,level_number) VALUES(target,c,b,f->>'name',parent_block,(f->>'levelNumber')::integer);
   ELSE INSERT INTO public.units(id,company_id,property_id,unit_number,floor_id,unit_type,area,area_unit) VALUES(target,c,b,f->>'name',parent_floor,f->>'unitType',(f->>'area')::numeric,f->>'areaUnit'); END IF;
  ELSE
   EXECUTE format('UPDATE public.%I SET %I=$1,version=version+1,updated_at=clock_timestamp() WHERE company_id=$2 AND id=$3 AND version=$4',tab,col) USING f->>'name',c,target,v;
   IF k='building' THEN UPDATE public.properties SET address=coalesce(address,'{}'::jsonb)||jsonb_build_object('display',coalesce(f->>'location','')) WHERE company_id=c AND id=target;
   ELSIF k='floor' THEN UPDATE public.floors SET block_id=parent_block,level_number=(f->>'levelNumber')::integer WHERE company_id=c AND id=target;
   ELSIF k='unit' THEN UPDATE public.units SET floor_id=parent_floor,unit_type=f->>'unitType',area=(f->>'area')::numeric,area_unit=f->>'areaUnit' WHERE company_id=c AND id=target; END IF;
  END IF;
 END IF;
 SELECT r INTO STRICT result FROM unitrally_buildings.records(c,k) r WHERE r->>'id'=target::text;
 IF (result->>'version')::integer<>v+1 THEN RAISE EXCEPTION 'Version conflict' USING ERRCODE='P0002'; END IF;
 INSERT INTO public.audit_events(company_id,property_id,actor_type,actor_id,action,entity_type,entity_id,before_ref,after_ref,metadata)
 VALUES(c,b,'profile',actor::text,k||'.'||op,k,target::text,CASE WHEN v>0 THEN target::text||':'||v::text END,target::text||':'||(v+1)::text,
 jsonb_build_object('version',v+1,'reason',CASE WHEN op='archive' THEN q->>'reason' END,
 'before',CASE WHEN before_row IS NOT NULL THEN jsonb_build_object('version',before_row->'version','fields',(before_row->'fields')-'location','archivedAt',before_row->'archivedAt') END,
 'after',jsonb_build_object('version',result->'version','fields',(result->'fields')-'location','archivedAt',result->'archivedAt'),
 'locationChanged',(before_row->'fields'->>'location') IS DISTINCT FROM (result->'fields'->>'location')));
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION unitrally_buildings.mutate(jsonb) FROM PUBLIC;
GRANT USAGE ON SCHEMA unitrally_buildings TO unitrally_runtime;
GRANT EXECUTE ON FUNCTION unitrally_buildings.list(jsonb),unitrally_buildings.mutate(jsonb) TO unitrally_runtime;
SET ROLE neondb_owner;
REVOKE unitrally_policy_owner,unitrally_building_owner FROM neondb_owner;
DO $post$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='unitrally_building_owner' AND NOT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls)
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='unitrally_building_owner'))
 OR pg_has_role('neondb_owner','unitrally_building_owner','SET')
 OR pg_has_role('neondb_owner','unitrally_policy_owner','SET')
 OR has_column_privilege('unitrally_building_owner','unitrally_auth.session','token','SELECT')
 OR has_table_privilege('unitrally_building_owner','unitrally_auth.session','INSERT,UPDATE,DELETE')
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_buildings' AND p.proname IN ('records','allowed') AND has_function_privilege('unitrally_runtime',p.oid,'EXECUTE'))
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_buildings' AND p.proname IN ('list','mutate') AND has_function_privilege('unitrally_runtime',p.oid,'EXECUTE'))<>2
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('properties','blocks','floors','units','audit_events') AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR has_table_privilege('unitrally_runtime',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')))
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_buildings' AND (pg_get_userbyid(p.proowner)<>'unitrally_building_owner' OR NOT p.prosecdef OR NOT coalesce('search_path=pg_catalog, pg_temp'=ANY(p.proconfig),false)))
 THEN RAISE EXCEPTION 'Building helper boundary failed'; END IF;
END $post$;
-- No runtime DML, login, TEMP, provider defaults, extension or business data changes.
COMMIT;
