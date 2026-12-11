CREATE FUNCTION outing_access_private.get_my_profile_stats()
RETURNS TABLE(
  points integer,
  skill_level text,
  sessions integer,
  streak integer,
  city_rank integer,
  attended_count bigint,
  recent jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH me AS (
    SELECT p.id, coalesce(p.points, 0) AS stored_points, nullif(btrim(p.city), '') AS city
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
  ),
  hosted AS (
    SELECT o.id, o.title, o.start_time AS occurred_at
    FROM public.outings o, me
    WHERE o.host_id = me.id AND o.status <> 'cancelled'
  ),
  attended AS (
    SELECT o.id, o.title, coalesce(o.start_time, o.created_at) AS occurred_at
    FROM public.outing_attendees a
    JOIN public.outings o ON o.id = a.outing_id
    CROSS JOIN me
    WHERE a.user_id = me.id
      AND a.status IN ('going', 'attended')
      AND o.host_id <> me.id
      AND o.status <> 'cancelled'
  ),
  my_posts AS (
    SELECT p.id, p.created_at AS occurred_at
    FROM public.posts p, me
    WHERE p.user_id = me.id
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM hosted) AS hosted_cnt,
      (SELECT count(*) FROM attended) AS attended_cnt,
      (SELECT count(*) FROM my_posts) AS posts_cnt
  ),
  xp AS (
    SELECT
      greatest(
        coalesce((SELECT stored_points FROM me), 0),
        ((c.hosted_cnt * 50) + (c.attended_cnt * 30) + (c.posts_cnt * 15))::integer
      ) AS total_points,
      (c.hosted_cnt + c.attended_cnt)::integer AS total_sessions,
      c.attended_cnt
    FROM counts c
  ),
  active_days AS (
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM hosted
    UNION
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM attended
    UNION
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM my_posts
  ),
  numbered_days AS (
    SELECT d, (CURRENT_DATE - d) AS gap,
      row_number() OVER (ORDER BY d DESC) - 1 AS rn
    FROM active_days
    WHERE d <= CURRENT_DATE
  ),
  streak_calc AS (
    SELECT count(*)::integer AS days
    FROM numbered_days
    WHERE gap = rn OR (EXISTS (SELECT 1 FROM numbered_days WHERE gap = 0) AND gap = rn)
      OR (NOT EXISTS (SELECT 1 FROM numbered_days WHERE gap = 0) AND gap = rn + 1)
  ),
  city_peers AS (
    SELECT p.id,
      dense_rank() OVER (ORDER BY coalesce(p.points, 0) DESC, p.created_at ASC, p.id ASC)::integer AS rnk
    FROM public.profiles p, me
    WHERE me.city IS NOT NULL AND lower(btrim(p.city)) = lower(me.city)
  ),
  events AS (
    SELECT 'Hosted ' || title AS event, 50 AS pts, occurred_at FROM hosted
    UNION ALL
    SELECT 'Joined ' || title AS event, 30 AS pts, occurred_at FROM attended
    UNION ALL
    SELECT 'Published a post' AS event, 15 AS pts, occurred_at FROM my_posts
  ),
  recent_events AS (
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'event', e.event,
          'pts', e.pts,
          'date', to_char(e.occurred_at AT TIME ZONE 'UTC', 'Mon DD, YYYY')
        )
        ORDER BY e.occurred_at DESC
      ),
      '[]'::jsonb
    ) AS items
    FROM (SELECT event, pts, occurred_at FROM events ORDER BY occurred_at DESC LIMIT 10) e
  )
  SELECT
    x.total_points,
    CASE
      WHEN x.total_points >= 1200 THEN 'legend'
      WHEN x.total_points >= 700 THEN 'elite'
      WHEN x.total_points >= 350 THEN 'advanced'
      WHEN x.total_points >= 150 THEN 'intermediate'
      WHEN x.total_points >= 50 THEN 'explorer'
      ELSE 'newcomer'
    END,
    x.total_sessions,
    coalesce((SELECT days FROM streak_calc), 0),
    coalesce((SELECT rnk FROM city_peers, me WHERE city_peers.id = me.id), 0),
    x.attended_cnt,
    (SELECT items FROM recent_events)
  FROM xp x
  WHERE EXISTS (SELECT 1 FROM me);
$$;

CREATE FUNCTION public.get_my_profile_stats_v1()
RETURNS TABLE(
  points integer,
  skill_level text,
  sessions integer,
  streak integer,
  city_rank integer,
  attended_count bigint,
  recent jsonb
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_my_profile_stats();
$$;

CREATE FUNCTION outing_access_private.get_profile_attended_outings(
  p_before timestamptz DEFAULT NULL,
  p_before_id bigint DEFAULT NULL
)
RETURNS TABLE(
  id bigint,
  title text,
  start_time timestamptz,
  location_name text,
  activity_id text,
  max_attendees integer,
  attendance_count integer,
  status public.outing_status,
  join_mode text,
  is_private boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH page AS MATERIALIZED (
    SELECT o.id, o.title, o.start_time, o.location_name, o.activity_id, o.max_attendees, o.status, o.join_mode, o.is_private
    FROM public.outing_attendees a
    JOIN public.outings o ON o.id = a.outing_id
    WHERE (SELECT auth.uid()) IS NOT NULL
      AND a.user_id = (SELECT auth.uid())
      AND a.status IN ('going', 'attended')
      AND o.host_id <> (SELECT auth.uid())
      AND o.status <> 'cancelled'
      AND ((p_before IS NULL AND p_before_id IS NULL) OR (o.start_time, o.id) < (p_before, p_before_id) AND p_before_id IS NOT NULL)
    ORDER BY o.start_time DESC, o.id DESC
    LIMIT 20
  )
  SELECT
    o.id,
    o.title,
    o.start_time,
    o.location_name,
    o.activity_id,
    o.max_attendees,
    (SELECT count(*)::integer FROM public.outing_attendees a WHERE a.outing_id = o.id AND a.status IN ('going', 'attended')),
    o.status,
    o.join_mode,
    o.is_private
  FROM page o
  ORDER BY o.start_time DESC, o.id DESC;
$$;

CREATE FUNCTION public.get_profile_attended_outings_v1(
  p_before timestamptz DEFAULT NULL,
  p_before_id bigint DEFAULT NULL
)
RETURNS TABLE(
  id bigint,
  title text,
  start_time timestamptz,
  location_name text,
  activity_id text,
  max_attendees integer,
  attendance_count integer,
  status public.outing_status,
  join_mode text,
  is_private boolean
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_profile_attended_outings(p_before, p_before_id);
$$;

REVOKE ALL ON FUNCTION public.get_my_profile_stats_v1(),
  public.get_profile_attended_outings_v1(timestamptz, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile_stats_v1(),
  public.get_profile_attended_outings_v1(timestamptz, bigint) TO authenticated;
