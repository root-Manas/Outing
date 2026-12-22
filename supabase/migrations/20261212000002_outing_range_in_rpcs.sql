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
      o.end_time,
      o.join_closes_at,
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

CREATE OR REPLACE FUNCTION public.get_area_outings_v1(p_after timestamptz DEFAULT NULL, p_after_id bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  viewer uuid := auth.uid();
  origin geography;
  area text;
  packed jsonb;
  from_cache boolean := false;
  rows_json jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT st_setsrid(st_makepoint(round(st_x(p.location::geometry)::numeric,1)::float8,
    round(st_y(p.location::geometry)::numeric,1)::float8),4326)::geography INTO origin
    FROM public.profiles p WHERE p.id = viewer AND p.location IS NOT NULL;
  IF p_after IS NULL AND p_after_id IS NULL THEN
    area := coalesce(st_geohash(origin::geometry, 4), 'none');
    SELECT candidates INTO packed FROM outing_discovery_private.area_pages
      WHERE cell = area AND expires_at > clock_timestamp();
    from_cache := packed IS NOT NULL;
    IF NOT from_cache AND pg_try_advisory_xact_lock(hashtext('area_outings:' || area)) THEN
      SELECT candidates INTO packed FROM outing_discovery_private.area_pages
        WHERE cell = area AND expires_at > clock_timestamp();
      from_cache := packed IS NOT NULL;
      IF NOT from_cache THEN
        packed := outing_discovery_private.candidates(origin, NULL, NULL, viewer, 65);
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
      FROM (SELECT o.id, o.title, o.activity_id, o.cover_url, o.group_id, o.start_time, o.end_time, o.join_closes_at, o.max_attendees, o.location_name,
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

CREATE OR REPLACE FUNCTION public.search_outings_v1(
  p_query text DEFAULT NULL,
  p_activity text DEFAULT NULL,
  p_after timestamptz DEFAULT NULL,
  p_after_id bigint DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  viewer uuid := auth.uid();
  origin geography;
  v_words text[];
  cards jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NULLIF(trim(p_query), '') IS NOT NULL THEN
    v_words := regexp_split_to_array(lower(trim(p_query)), '\s+');
  END IF;

  SELECT st_setsrid(st_makepoint(round(st_x(p.location::geometry)::numeric, 1)::float8,
    round(st_y(p.location::geometry)::numeric, 1)::float8), 4326)::geography INTO origin
    FROM public.profiles p WHERE p.id = viewer AND p.location IS NOT NULL;

  WITH page AS MATERIALIZED (
    SELECT
      o.id, o.title, o.activity_id, o.cover_url, a.label AS activity_label, o.start_time, o.end_time, o.join_closes_at, o.location_name,
      o.host_id, o.group_id, o.join_mode, o.is_private, o.description, o.max_attendees, o.created_at,
      st_y(o.location::geometry) AS venue_latitude, st_x(o.location::geometry) AS venue_longitude,
      m.status AS viewer_status
    FROM public.outings o
    LEFT JOIN public.activities a ON a.id = o.activity_id
    LEFT JOIN public.outing_attendees m ON m.outing_id = o.id AND m.user_id = viewer
    WHERE o.status = 'upcoming' AND o.start_time >= now()
      AND (p_after IS NULL OR (o.start_time, o.id) > (p_after, p_after_id))
      AND (p_activity IS NULL OR o.activity_id = p_activity)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((viewer, o.host_id), (o.host_id, viewer))
      )
      AND (
        o.host_id = viewer
        OR m.status IN ('invited', 'going', 'attended', 'missed')
        OR (
          o.is_private IS FALSE
          AND (m.status = 'pending' OR origin IS NULL OR o.location IS NULL OR st_dwithin(o.location, origin, 110000))
        )
      )
      AND (
        v_words IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM unnest(v_words) AS w(word)
          WHERE strpos(lower(concat_ws(' ', o.title, o.location_name, a.label, a.category)), w.word) = 0
        )
      )
    ORDER BY o.start_time, o.id
    LIMIT 25
  ),
  counts AS (
    SELECT oa.outing_id, count(*)::bigint AS attendance_count
    FROM public.outing_attendees oa
    WHERE oa.outing_id IN (SELECT p.id FROM page p)
      AND oa.status IN ('going', 'attended')
    GROUP BY oa.outing_id
  )
  SELECT coalesce(
    jsonb_agg(
      to_jsonb(p) || jsonb_build_object(
        'host_name', h.name,
        'attendance_count', coalesce(c.attendance_count, 0)
      )
      ORDER BY p.start_time, p.id
    ),
    '[]'::jsonb
  )
  INTO cards
  FROM page p
  LEFT JOIN public.profiles h ON h.id = p.host_id
  LEFT JOIN counts c ON c.outing_id = p.id;

  RETURN cards;
END;
$$;

NOTIFY pgrst, 'reload schema';
