-- Bind PostGIS calls through the two supported extension locations. Routine and
-- column types already reference Postgres OIDs, which survive an in-place move.
-- Only known application bodies are rewritten; ownership, grants and OIDs stay intact.
DO $$
DECLARE
  routine regprocedure;
  source_body text;
  updated_body text;
  routine_definition text;
BEGIN
  IF EXISTS (SELECT FROM (VALUES ('anon'),('authenticated'),('service_role')) AS r(name)
    CROSS JOIN (VALUES ('public'),('extensions')) AS n(name)
    WHERE has_schema_privilege(r.name,n.name,'CREATE')) THEN
    RAISE EXCEPTION 'Data API roles must not create objects in the spatial lookup schemas';
  END IF;
  PERFORM set_config('search_path','pg_catalog, extensions, public, pg_temp',true);
  FOREACH routine IN ARRAY ARRAY[
    'outing_discovery_private.candidates(geography,timestamptz,bigint,uuid,integer)'::regprocedure,
    'public.calculate_content_score(uuid,text,geography,float8,float8,integer,integer,timestamptz)'::regprocedure,
    'public.get_area_outings_v1(timestamptz,bigint)'::regprocedure,
    'public.get_my_onboarding_state_v1()'::regprocedure,
    'public.get_bootstrap_state_v1()'::regprocedure,
    'public.get_feed(uuid,float8,float8,float8,integer,integer)'::regprocedure,
    'public.get_my_outing_distances_v1(bigint[])'::regprocedure,
    'public.pin_outing_venue_v1()'::regprocedure,
    'public.set_my_location(float8,float8,text)'::regprocedure,
    'public.get_nearby_outings(float8,float8,float8)'::regprocedure
  ] LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path=pg_catalog,extensions,public,pg_temp',routine);
    SELECT p.prosrc,pg_get_functiondef(p.oid) INTO STRICT source_body,routine_definition
      FROM pg_proc p WHERE p.oid=routine AND p.proowner='postgres'::regrole;
    updated_body := regexp_replace(source_body,'\mpublic\.(st_[[:alnum:]_]+|geometry|geography)\M','\1','gi');
    IF updated_body<>source_body THEN
      EXECUTE replace(routine_definition,source_body,updated_body);
    END IF;

  END LOOP;
END;
$$;

-- The same caller's RLS governs which outing and membership rows are visible.
-- Its existing explicit status and radius checks narrow the result further.
ALTER FUNCTION public.get_nearby_outings(float8,float8,float8) SECURITY INVOKER;

-- Use the existing permission-checked aggregate for all participants' counts.
CREATE OR REPLACE FUNCTION public.get_nearby_outings_v1(
  lat float8, lng float8, radius_m float8 DEFAULT 10000
) RETURNS TABLE(id bigint,title text,description text,activity_id text,group_id bigint,
  host_id uuid,start_time timestamptz,max_attendees int,location geography,status public.outing_status,
  created_at timestamptz,join_mode text,location_name text,attendance_count int)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,extensions,public,pg_temp AS $$
  WITH nearby AS MATERIALIZED (
    SELECT o.* FROM public.get_nearby_outings(lat,lng,radius_m) WITH ORDINALITY o
  )
  SELECT o.id,o.title,o.description,o.activity_id,o.group_id,o.host_id,o.start_time,
    o.max_attendees,o.location,o.status,o.created_at,o.join_mode,o.location_name,
    coalesce(a.attendance_count,0)::int
  FROM nearby o LEFT JOIN public.get_outing_occupancy_v1(ARRAY(SELECT n.id FROM nearby n)) a ON a.id=o.id
  ORDER BY o.ordinality;
$$;
NOTIFY pgrst,'reload schema';
