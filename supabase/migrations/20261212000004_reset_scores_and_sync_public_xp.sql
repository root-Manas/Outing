UPDATE public.profiles SET points = 0;

CREATE OR REPLACE FUNCTION outing_access_private.get_user_profile_stats(p_user_id uuid)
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
    SELECT o.id, coalesce(o.end_time, o.start_time) AS occurred_at
    FROM public.outings o, target t
    WHERE o.host_id = t.id
      AND o.status <> 'cancelled'
      AND coalesce(o.end_time, o.start_time) <= now()
      AND EXISTS (
        SELECT 1 FROM public.outing_attendees a
        WHERE a.outing_id = o.id AND a.status = 'attended' AND a.user_id <> t.id
      )
      AND (t.id = (SELECT auth.uid()) OR o.is_private IS FALSE)
  ),
  attended AS (
    SELECT o.id, coalesce(a.checked_in_at, o.end_time, o.start_time, o.created_at) AS occurred_at
    FROM public.outing_attendees a
    JOIN public.outings o ON o.id = a.outing_id
    CROSS JOIN target t
    WHERE a.user_id = t.id
      AND a.status = 'attended'
      AND o.host_id <> t.id
      AND o.status <> 'cancelled'
      AND (t.id = (SELECT auth.uid()) OR o.is_private IS FALSE)
  ),
  my_posts AS (
    SELECT p.id, p.created_at AS occurred_at, (p.outing_phase = 'post') AS is_recap
    FROM public.posts p, target t
    WHERE p.user_id = t.id
      AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id))
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM hosted) AS hosted_cnt,
      (SELECT count(*) FROM attended) AS attended_cnt,
      (SELECT count(*) FROM my_posts WHERE is_recap) AS recap_cnt,
      (SELECT count(*) FROM my_posts WHERE NOT is_recap) AS regular_post_cnt
  ),
  xp AS (
    SELECT
      greatest(
        coalesce((SELECT stored_points FROM target), 0),
        ((c.hosted_cnt * 60) + (c.attended_cnt * 35) + (c.recap_cnt * 20) + (c.regular_post_cnt * 5))::integer
      ) AS total_points,
      (c.hosted_cnt + c.attended_cnt)::integer AS total_sessions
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
    WHERE gap = rn
      OR (NOT EXISTS (SELECT 1 FROM numbered_days WHERE gap = 0) AND gap = rn + 1)
  )
  SELECT
    x.total_points,
    CASE
      WHEN x.total_points >= 1500 THEN 'Legend'
      WHEN x.total_points >= 700 THEN 'Captain'
      WHEN x.total_points >= 300 THEN 'Connector'
      WHEN x.total_points >= 100 THEN 'Regular'
      ELSE 'Explorer'
    END,
    x.total_sessions,
    coalesce((SELECT days FROM streak_calc), 0)
  FROM xp x
  WHERE EXISTS (SELECT 1 FROM target);
$$;

NOTIFY pgrst, 'reload schema';
