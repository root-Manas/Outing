DO $prepare$
DECLARE
  routine regprocedure;
  body text;
  definition text;
  portable_body text;
BEGIN
  IF EXISTS (
    SELECT FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(name)
    CROSS JOIN (VALUES ('public'), ('extensions')) AS s(name)
    WHERE has_schema_privilege(r.name, s.name, 'CREATE')
  ) THEN
    RAISE EXCEPTION 'Data API roles must not create objects in the spatial lookup schemas';
  END IF;

  PERFORM set_config('search_path', 'pg_catalog, extensions, public, pg_temp', true);
  FOREACH routine IN ARRAY ARRAY[
    'public.get_feed(uuid,float8,float8,float8,integer,integer)'::regprocedure,
    'public.get_nearby_outings(float8,float8,float8)'::regprocedure,
    'outing_places_private.resolve_pin(text,geography)'::regprocedure
  ] LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog, extensions, public, pg_temp', routine);
    SELECT p.prosrc, pg_get_functiondef(p.oid) INTO STRICT body, definition
    FROM pg_proc p WHERE p.oid = routine AND p.proowner = 'postgres'::regrole;
    portable_body := regexp_replace(body, '\mpublic\.(geography|geometry|st_y|st_x|st_setsrid|st_makepoint)\M', '\1', 'gi');
    IF portable_body <> body THEN
      EXECUTE replace(definition, body, portable_body);
    END IF;
  END LOOP;
END;
$prepare$;
