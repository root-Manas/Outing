-- Keep the managed coordinate system catalog behind the Data API boundary until
-- Supabase relocates PostGIS. postgres cannot change its supabase_admin grants.
CREATE SCHEMA outing_api_guard;
REVOKE ALL ON SCHEMA outing_api_guard FROM PUBLIC;
GRANT USAGE ON SCHEMA outing_api_guard TO anon, authenticated, service_role;

CREATE FUNCTION outing_api_guard.check_request() RETURNS void
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  path text;
BEGIN
  IF current_user IN ('anon','authenticated') THEN
    path := lower(btrim(current_setting('request.path', true), '/'));
    -- Outing uses plain ASCII identifiers for its tables and RPCs. Only the
    -- resource path is checked. Query parameters and request bodies are untouched.
    IF path LIKE '%\%%' ESCAPE '\' OR
       path IN ('spatial_ref_sys','geography_columns','geometry_columns','rpc/st_estimatedextent') THEN
      RAISE SQLSTATE '42501' USING MESSAGE = 'Resource is unavailable through the application API';
    END IF;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION outing_api_guard.check_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION outing_api_guard.check_request() TO anon, authenticated, service_role;

-- Never overwrite another pre-request hook, including a database-scoped one.
DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_db_role_setting s, unnest(s.setconfig) opt
    WHERE s.setrole IN (0,'authenticator'::regrole) AND s.setdatabase IN (0,(SELECT oid FROM pg_database WHERE datname=current_database()))
      AND opt LIKE 'pgrst.db_pre_request=%' AND opt <> 'pgrst.db_pre_request='
  ) THEN
    RAISE EXCEPTION 'Existing Data API pre-request hook must be preserved';
  END IF;
END;
$$;
ALTER ROLE authenticator SET pgrst.db_pre_request = 'outing_api_guard.check_request';
NOTIFY pgrst, 'reload config';
