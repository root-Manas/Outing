-- These are application routines. PostGIS and Supabase-managed routines keep their own grants.
DO $migration$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature, p.proname AS name, p.prorettype = 'trigger'::regtype AS trigger_only,
      has_function_privilege('authenticated',p.oid,'EXECUTE') AS app_access,
      has_function_privilege('service_role',p.oid,'EXECUTE') AS server_access
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
      AND p.proname <> 'rls_auto_enable'
      AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
      AND has_function_privilege('anon',p.oid,'EXECUTE')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',fn.signature);
    IF fn.app_access AND NOT fn.trigger_only AND fn.name NOT IN ('increment_user_points','calculate_content_score') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',fn.signature);
    ELSE
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated',fn.signature);
    END IF;
    IF fn.server_access THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',fn.signature); END IF;
  END LOOP;
END;
$migration$;

ALTER FUNCTION public.increment_user_points(uuid,integer) SET search_path = pg_catalog, public;
ALTER FUNCTION public.try_parse_jsonb(text) SET search_path = pg_catalog;
ALTER FUNCTION public.calculate_content_score(uuid,text,geography,float,float,integer,integer,timestamptz)
  SET search_path = pg_catalog, public, extensions;

-- Both nearby RPC versions read through this function, including the attendance-count wrapper.
CREATE OR REPLACE FUNCTION public.get_nearby_outings(lat float,lng float,radius_m float DEFAULT 10000)
RETURNS SETOF public.outings LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, public, extensions
AS $$
  SELECT o.* FROM public.outings o
  WHERE (SELECT auth.uid()) IS NOT NULL AND o.status='upcoming' AND o.start_time >= now()
    AND (NOT coalesce(o.is_private,false) OR o.host_id=(SELECT auth.uid()) OR EXISTS (
      SELECT FROM public.outing_attendees a WHERE a.outing_id=o.id AND a.user_id=(SELECT auth.uid())
        AND a.status::text IN ('going','attended','invited')
    ))
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
       IN (((SELECT auth.uid()),o.host_id),(o.host_id,(SELECT auth.uid()))))
    AND ST_DWithin(o.location,ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography,least(greatest(radius_m,0),100000))
  ORDER BY o.location <-> ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography, o.id
  LIMIT 200;
$$;

CREATE INDEX IF NOT EXISTS blocks_by_target ON public.blocks(blocked_id,blocker_id);
CREATE INDEX IF NOT EXISTS follows_by_target ON public.follows(following_id,follower_id);
CREATE INDEX IF NOT EXISTS posts_by_outing ON public.posts(outing_id) WHERE outing_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS comments_by_parent ON public.post_comments(parent_id) WHERE parent_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_feed(
  p_user_id UUID,
  p_lat FLOAT,
  p_lng FLOAT,
  p_radius_m FLOAT DEFAULT 50000,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id BIGINT,
  user_id UUID,
  text TEXT,
  activity_id TEXT,
  outing_id BIGINT,
  media_url TEXT,
  media_kind public.media_kind,
  location_name TEXT,
  location GEOGRAPHY(POINT, 4326),
  created_at TIMESTAMPTZ,
  author_name TEXT,
  author_avatar_url TEXT,
  relevancy_score FLOAT,
  likes_count INTEGER,
  comments_count INTEGER,
  liked_by_me BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'user_mismatch';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.user_id,
    p.text,
    p.activity_id,
    p.outing_id,
    p.media_url,
    p.media_kind,
    p.location_name,
    p.location,
    p.created_at,
    pr.name AS author_name,
    pr.avatar_url AS author_avatar_url,
    public.calculate_content_score(
      p_user_id,
      p.activity_id,
      p.location,
      p_lat,
      p_lng,
      COALESCE(lk.likes_count, 0),
      COALESCE(cm.comments_count, 0),
      p.created_at
    ) + CASE WHEN p.location IS NULL AND NULLIF(trim(p.location_name),'') IS NOT NULL
      AND lower(trim(p.location_name)) = lower(trim(viewer.city)) THEN 10 ELSE 0 END AS relevancy_score,
    COALESCE(lk.likes_count, 0) AS likes_count,
    COALESCE(cm.comments_count, 0) AS comments_count,
    COALESCE(me.liked_by_me, false) AS liked_by_me
  FROM public.posts p
  JOIN public.profiles pr ON pr.id = p.user_id
  JOIN public.profiles viewer ON viewer.id = p_user_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS likes_count
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) lk ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS comments_count
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) cm ON TRUE
  LEFT JOIN LATERAL (
    SELECT TRUE AS liked_by_me
    FROM public.post_likes pl_me
    WHERE pl_me.post_id = p.id
      AND pl_me.user_id = auth.uid()
    LIMIT 1
  ) me ON TRUE
  WHERE public.profile_visible_to_me_v1(p.user_id)
    AND (p.outing_id IS NULL OR EXISTS (
      SELECT FROM public.outings o WHERE o.id = p.outing_id AND (
        NOT coalesce(o.is_private,false) OR o.host_id = p_user_id OR EXISTS (
          SELECT FROM public.outing_attendees a WHERE a.outing_id = o.id AND a.user_id = p_user_id
            AND a.status::text IN ('invited','going','attended')
        )
      )
    ))
  ORDER BY relevancy_score DESC, p.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 100))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
END;
$$;

-- Named venues remain useful without a pin. Hosts can optionally enter
-- "Venue @ latitude, longitude" or just a coordinate pair.
CREATE FUNCTION public.pin_outing_venue_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  coords text[];
  lat float8;
  lng float8;
BEGIN
  coords := regexp_match(btrim(NEW.location_name),
    '(?:^|[[:space:]]+@[[:space:]]*)([+-]?[0-9]{1,3}(?:[.][0-9]+)?)[[:space:]]*,[[:space:]]*([+-]?[0-9]{1,3}(?:[.][0-9]+)?)[[:space:]]*$');
  IF coords IS NOT NULL THEN
    lat := coords[1]::float8;
    lng := coords[2]::float8;
    IF abs(lat) > 90 OR abs(lng) > 180 THEN
      RAISE EXCEPTION 'Venue coordinates are outside the valid range' USING ERRCODE = '22023';
    END IF;
    NEW.location := public.st_setsrid(public.st_makepoint(lng,lat),4326)::public.geography;
  ELSIF TG_OP='UPDATE' AND NEW.location_name IS DISTINCT FROM OLD.location_name
    AND NEW.location IS NOT DISTINCT FROM OLD.location THEN
    NEW.location := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.pin_outing_venue_v1() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER pin_outing_venue_v1 BEFORE INSERT OR UPDATE OF location_name ON public.outings
  FOR EACH ROW EXECUTE FUNCTION public.pin_outing_venue_v1();

-- Use the signed-in viewer's saved point and each outing's actual venue.
-- RLS on both tables applies. Return distances only for the supplied cards.
CREATE FUNCTION public.get_my_outing_distances_v1(p_ids bigint[])
RETURNS TABLE(outing_id bigint, distance_m integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT o.id, round(public.st_distance(o.location, viewer.location))::integer
  FROM public.profiles viewer
  JOIN public.outings o ON o.id = ANY(p_ids[1:200])
  WHERE viewer.id = (SELECT auth.uid()) AND viewer.location IS NOT NULL
    AND o.location IS NOT NULL AND o.status = 'upcoming' AND o.start_time >= now();
$$;
REVOKE ALL ON FUNCTION public.get_my_outing_distances_v1(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_outing_distances_v1(bigint[]) TO authenticated;
