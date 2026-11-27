-- Keep the ranking formula shared by the feed and the older server-side scoring API.
-- The feed provides prejoined interests and a distance to the viewer's single point.
CREATE FUNCTION outing_access_private.feed_score(
  interest_match boolean, distance_m double precision, likes_count integer,
  comments_count integer, created_at timestamptz
) RETURNS double precision LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = pg_catalog AS $$
  SELECT (
    CASE WHEN interest_match THEN 40 ELSE 0 END
    + CASE WHEN distance_m IS NULL THEN 15 WHEN distance_m < 5000 THEN 30
           WHEN distance_m < 20000 THEN 15 WHEN distance_m < 50000 THEN 5 ELSE 0 END
    + least(15, likes_count + comments_count * 2)
    + CASE WHEN created_at > now() - interval '2 hours' THEN 15
           WHEN created_at > now() - interval '24 hours' THEN 10
           WHEN created_at > now() - interval '48 hours' THEN 5 ELSE 0 END
  )::double precision;
$$;
REVOKE ALL ON FUNCTION outing_access_private.feed_score(boolean,float8,int,int,timestamptz)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.calculate_content_score(
  p_user_id uuid, p_activity_id text, p_location public.geography,
  p_user_lat float8, p_user_lng float8, p_likes_count integer, p_comments_count integer,
  p_created_at timestamptz
) RETURNS double precision LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT outing_access_private.feed_score(
    EXISTS (SELECT FROM public.user_activities a WHERE a.user_id = p_user_id AND a.activity_id = p_activity_id),
    public.st_distance(p_location, public.st_setsrid(public.st_makepoint(p_user_lng,p_user_lat),4326)::public.geography),
    p_likes_count, p_comments_count, p_created_at);
$$;

CREATE OR REPLACE FUNCTION public.get_feed(p_user_id uuid, p_lat double precision, p_lng double precision, p_radius_m double precision DEFAULT 50000, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id bigint, user_id uuid, text text, activity_id text, outing_id bigint, media_url text, media_kind media_kind, location_name text, location geography, created_at timestamp with time zone, author_name text, author_avatar_url text, relevancy_score double precision, likes_count integer, comments_count integer, liked_by_me boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  viewer_id uuid := auth.uid();
  viewer_point public.geography;
BEGIN
  IF viewer_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  IF p_user_id IS DISTINCT FROM viewer_id THEN
    RAISE EXCEPTION 'user_mismatch';
  END IF;

  viewer_point := public.st_setsrid(public.st_makepoint(p_lng,p_lat),4326)::public.geography;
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
    outing_access_private.feed_score(
      interest.activity_id IS NOT NULL, public.st_distance(p.location, viewer_point),
      lk.likes_count, cm.comments_count, p.created_at
    ) + CASE WHEN p.location IS NULL AND NULLIF(trim(p.location_name),'') IS NOT NULL
      AND lower(trim(p.location_name)) = lower(trim(viewer.city)) THEN 10 ELSE 0 END AS relevancy_score,
    COALESCE(lk.likes_count, 0) AS likes_count,
    COALESCE(cm.comments_count, 0) AS comments_count,
    COALESCE(lk.liked_by_me, false) AS liked_by_me
  FROM public.posts p
  JOIN public.profiles pr ON pr.id = p.user_id
  JOIN public.profiles viewer ON viewer.id = p_user_id
  LEFT JOIN public.user_activities interest ON interest.user_id = p_user_id AND interest.activity_id = p.activity_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS likes_count, bool_or(pl.user_id = p_user_id) AS liked_by_me
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) lk ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS comments_count
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) cm ON TRUE
  WHERE (
    p.user_id = p_user_id OR (
      NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id = p.user_id AND s.profile_private)
      AND NOT EXISTS (SELECT FROM public.blocks b WHERE b.blocker_id = p_user_id AND b.blocked_id = p.user_id)
      AND NOT EXISTS (SELECT FROM public.blocks b WHERE b.blocked_id = p_user_id AND b.blocker_id = p.user_id)
    )
  )
    AND (p.outing_id IS NULL OR EXISTS (
      SELECT FROM public.outings o WHERE o.id = p.outing_id AND (
        NOT coalesce(o.is_private,false) OR o.host_id = p_user_id OR EXISTS (
          SELECT FROM public.outing_attendees a WHERE a.outing_id = o.id AND a.user_id = p_user_id
            AND a.status::text IN ('invited','going','attended')
        )
      )
    ))
  ORDER BY relevancy_score DESC, p.created_at DESC, p.id DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 100))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
END;
$function$;
NOTIFY pgrst,'reload schema';
