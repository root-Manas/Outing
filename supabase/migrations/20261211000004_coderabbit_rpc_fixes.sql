CREATE OR REPLACE FUNCTION outing_access_private.get_my_profile_stats()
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
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((me.id, o.host_id), (o.host_id, me.id))
      )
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
  city_peer_scores AS (
    SELECT
      p.id,
      p.created_at,
      greatest(
        coalesce(p.points, 0),
        (
          (SELECT count(*) FROM public.outings o WHERE o.host_id = p.id AND o.status <> 'cancelled') * 50
          + (SELECT count(*) FROM public.outing_attendees a JOIN public.outings o ON o.id = a.outing_id
             WHERE a.user_id = p.id AND a.status IN ('going', 'attended') AND o.host_id <> p.id AND o.status <> 'cancelled') * 30
          + (SELECT count(*) FROM public.posts po WHERE po.user_id = p.id) * 15
        )::integer
      ) AS effective_points
    FROM public.profiles p, me
    WHERE me.city IS NOT NULL AND lower(btrim(p.city)) = lower(me.city)
  ),
  city_peers AS (
    SELECT id,
      dense_rank() OVER (ORDER BY effective_points DESC, created_at ASC, id ASC)::integer AS rnk
    FROM city_peer_scores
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

CREATE OR REPLACE FUNCTION outing_access_private.get_profile_attended_outings(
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
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN (((SELECT auth.uid()), o.host_id), (o.host_id, (SELECT auth.uid())))
      )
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

CREATE OR REPLACE FUNCTION public.get_bootstrap_state_v1()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_result JSONB;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH
  memberships_cte AS MATERIALIZED (
    SELECT gm.group_id, gm.user_id FROM public.group_members gm WHERE gm.user_id = v_uid
  ),
  attendance_cte AS MATERIALIZED (
    SELECT oa.outing_id, oa.status, oa.user_id FROM public.outing_attendees oa WHERE oa.user_id = v_uid
  ),
  group_ids AS (
    SELECT id FROM public.groups WHERE host_id = v_uid UNION SELECT group_id FROM memberships_cte
  ),
  outing_ids AS (
    SELECT id FROM public.outings WHERE host_id = v_uid
    UNION
    SELECT a.outing_id FROM attendance_cte a JOIN public.outings o ON o.id = a.outing_id
    WHERE o.is_private IS FALSE OR a.status IN ('going', 'attended', 'invited', 'pending')
  ),
  groups_cte AS (
    SELECT
      g.id,
      g.name,
      g.activity_id,
      g.host_id,
      hp.name AS host_name,
      g.is_private,
      g.description,
      g.created_at
    FROM public.groups g
    LEFT JOIN public.profiles hp ON hp.id = g.host_id
    JOIN group_ids ids ON ids.id = g.id
    ORDER BY g.created_at DESC
  ),
  outings_cte AS (
    SELECT
      o.id,
      o.title,
      o.activity_id,
      o.cover_url,
      o.group_id,
      o.start_time,
      o.max_attendees,
      o.is_private,
      (SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id = o.id
         AND a.status IN ('going', 'attended')) AS attendance_count,
      o.location_name,
      st_y(o.location::geometry) AS venue_latitude,
      st_x(o.location::geometry) AS venue_longitude,
      o.join_mode,
      o.description,
      o.host_id,
      o.created_at
    FROM public.outings o
    JOIN outing_ids ids ON ids.id = o.id
    WHERE NOT EXISTS (SELECT FROM public.blocks b WHERE
      (b.blocker_id, b.blocked_id) IN ((v_uid, o.host_id), (o.host_id, v_uid)))
    ORDER BY o.created_at DESC
  )
  SELECT public.get_my_onboarding_state_v1() || jsonb_build_object(
    'groups', COALESCE((SELECT jsonb_agg(to_jsonb(groups_cte)) FROM groups_cte), '[]'::jsonb),
    'memberships', COALESCE((SELECT jsonb_agg(to_jsonb(memberships_cte)) FROM memberships_cte), '[]'::jsonb),
    'outings', COALESCE((SELECT jsonb_agg(to_jsonb(outings_cte)) FROM outings_cte), '[]'::jsonb),
    'attendance', COALESCE((SELECT jsonb_agg(to_jsonb(attendance_cte)) FROM attendance_cte), '[]'::jsonb)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_area_outings_v1(p_after timestamptz DEFAULT NULL, p_after_id bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, extensions, public, pg_temp AS $$
DECLARE
  viewer uuid := auth.uid();
  origin geography;
  area text;
  packed jsonb;
  rows_json jsonb;
  from_cache boolean;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF (p_after IS NULL) <> (p_after_id IS NULL) OR p_after_id <= 0 THEN
    RAISE EXCEPTION 'Invalid discovery cursor' USING ERRCODE = '22023';
  END IF;
  SELECT st_setsrid(st_makepoint(
      round(st_x(p.location::geometry)::numeric, 1)::float8,
      round(st_y(p.location::geometry)::numeric, 1)::float8), 4326)::geography
    INTO origin FROM public.profiles p WHERE p.id = viewer AND p.location IS NOT NULL;
  area := coalesce(st_astext(origin::geometry), 'global');
  from_cache := p_after IS NULL;
  IF from_cache THEN
    SELECT candidates INTO packed FROM outing_discovery_private.area_pages WHERE cell = area AND expires_at > clock_timestamp();
    IF packed IS NULL AND pg_try_advisory_xact_lock(hashtextextended(area, 20947)) THEN
      SELECT candidates INTO packed FROM outing_discovery_private.area_pages WHERE cell = area AND expires_at > clock_timestamp();
      IF packed IS NULL THEN
        packed := outing_discovery_private.candidates(origin, NULL, NULL, NULL, 65);
        INSERT INTO outing_discovery_private.area_pages VALUES(area, clock_timestamp() + interval '60 seconds', packed)
          ON CONFLICT(cell) DO UPDATE SET expires_at = excluded.expires_at, candidates = excluded.candidates;
      END IF;
    ELSIF packed IS NULL THEN
      from_cache := false;
    END IF;
  END IF;
  LOOP
    IF NOT from_cache THEN packed := outing_discovery_private.candidates(origin, p_after, p_after_id, viewer, 25); END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(card) ORDER BY card.start_time, card.id), '[]'::jsonb) INTO rows_json
      FROM (SELECT o.id, o.title, o.activity_id, o.cover_url, o.group_id, o.start_time, o.max_attendees, o.location_name,
          o.join_mode, o.is_private, o.description, o.host_id, o.created_at, p.n AS attendance_count,
          st_y(o.location::geometry) AS venue_latitude, st_x(o.location::geometry) AS venue_longitude
        FROM jsonb_to_recordset(packed) AS p(id bigint, n bigint) JOIN public.outings o ON o.id = p.id
        WHERE o.status = 'upcoming' AND o.is_private IS FALSE AND o.start_time >= now()
          AND (origin IS NULL OR o.location IS NULL OR st_dwithin(o.location, origin, 110000))
          AND NOT EXISTS (SELECT FROM public.blocks b WHERE
            (b.blocker_id, b.blocked_id) IN ((viewer, o.host_id), (o.host_id, viewer)))
        ORDER BY o.start_time, o.id LIMIT 25) card;
    EXIT WHEN NOT from_cache OR jsonb_array_length(packed) < 65 OR jsonb_array_length(rows_json) = 25;
    from_cache := false;
  END LOOP;
  RETURN rows_json;
END;
$$;

NOTIFY pgrst, 'reload schema';
