CREATE FUNCTION outing_access_private.get_user_profile_stats(p_user_id uuid)
RETURNS TABLE(
  points integer,
  skill_level text,
  sessions integer,
  streak integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH target AS (
    SELECT p.id, coalesce(p.points, 0) AS stored_points
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND (SELECT auth.uid()) IS NOT NULL
      AND (SELECT public.profile_visible_to_me_v1(p_user_id))
  ),
  hosted AS (
    SELECT o.id, o.start_time AS occurred_at
    FROM public.outings o, target t
    WHERE o.host_id = t.id
      AND o.status <> 'cancelled'
      AND (t.id = (SELECT auth.uid()) OR o.is_private IS FALSE)
  ),
  attended AS (
    SELECT o.id, coalesce(o.start_time, o.created_at) AS occurred_at
    FROM public.outing_attendees a
    JOIN public.outings o ON o.id = a.outing_id
    CROSS JOIN target t
    WHERE a.user_id = t.id
      AND a.status IN ('going', 'attended')
      AND o.host_id <> t.id
      AND o.status <> 'cancelled'
      AND (t.id = (SELECT auth.uid()) OR o.is_private IS FALSE)
  ),
  posts AS (
    SELECT p.id, p.created_at AS occurred_at
    FROM public.posts p, target t
    WHERE p.user_id = t.id
      AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id))
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM hosted) AS hosted_cnt,
      (SELECT count(*) FROM attended) AS attended_cnt,
      (SELECT count(*) FROM posts) AS posts_cnt
  ),
  xp AS (
    SELECT
      greatest(
        coalesce((SELECT stored_points FROM target), 0),
        ((c.hosted_cnt * 50) + (c.attended_cnt * 30) + (c.posts_cnt * 15))::integer
      ) AS total_points,
      (c.hosted_cnt + c.attended_cnt)::integer AS total_sessions
    FROM counts c
  ),
  active_days AS (
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM hosted
    UNION
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM attended
    UNION
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM posts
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
    WHERE gap = rn
      OR (NOT EXISTS (SELECT 1 FROM numbered_days WHERE gap = 0) AND gap = rn + 1)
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
    coalesce((SELECT days FROM streak_calc), 0)
  FROM xp x
  WHERE EXISTS (SELECT 1 FROM target);
$$;

CREATE FUNCTION public.get_user_profile_stats_v1(p_user_id uuid)
RETURNS TABLE(
  points integer,
  skill_level text,
  sessions integer,
  streak integer
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_user_profile_stats(p_user_id);
$$;

CREATE FUNCTION outing_access_private.get_member_connections(
  p_user_id uuid,
  p_kind text,
  p_query text DEFAULT NULL,
  p_after uuid DEFAULT NULL
)
RETURNS TABLE(id uuid, name text, username text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH edges AS (
    SELECT f.follower_id AS peer FROM public.follows f
    WHERE p_kind = 'followers' AND f.following_id = p_user_id AND f.status = 'accepted'
    UNION ALL
    SELECT f.following_id FROM public.follows f
    WHERE p_kind = 'following' AND f.follower_id = p_user_id AND f.status = 'accepted'
  ),
  q AS (
    SELECT nullif(btrim(p_query), '') AS term
  )
  SELECT
    p.id,
    coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), nullif(p.name, ''), nullif(p.username, ''), 'Member'),
    p.username,
    p.avatar_url
  FROM edges e
  JOIN public.profiles p ON p.id = e.peer
  CROSS JOIN q
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND (SELECT public.profile_visible_to_me_v1(p_user_id))
    AND public.profile_visible_to_me_v1(p.id)
    AND (
      q.term IS NULL
      OR p.name ILIKE '%' || q.term || '%'
      OR p.username ILIKE '%' || q.term || '%'
      OR concat_ws(' ', p.first_name, p.last_name) ILIKE '%' || q.term || '%'
    )
    AND (p_after IS NULL OR p.id > p_after)
  ORDER BY p.id
  LIMIT 20;
$$;

CREATE FUNCTION public.get_member_connections_v1(
  p_user_id uuid,
  p_kind text,
  p_query text DEFAULT NULL,
  p_after uuid DEFAULT NULL
)
RETURNS TABLE(id uuid, name text, username text, avatar_url text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM outing_access_private.get_member_connections(p_user_id, p_kind, p_query, p_after);
$$;

REVOKE ALL ON FUNCTION public.get_user_profile_stats_v1(uuid),
  public.get_member_connections_v1(uuid, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_profile_stats_v1(uuid),
  public.get_member_connections_v1(uuid, text, text, uuid) TO authenticated;
