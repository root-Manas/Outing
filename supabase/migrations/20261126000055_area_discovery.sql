-- Cached IDs and counts never leave the database until the caller's visibility checks pass.
CREATE SCHEMA IF NOT EXISTS outing_discovery_private;
REVOKE ALL ON SCHEMA outing_discovery_private FROM PUBLIC, anon, authenticated;
CREATE UNLOGGED TABLE outing_discovery_private.area_pages (
  cell text PRIMARY KEY, expires_at timestamptz NOT NULL, candidates jsonb NOT NULL
);
REVOKE ALL ON outing_discovery_private.area_pages FROM PUBLIC, anon, authenticated;
CREATE INDEX ON outing_discovery_private.area_pages(expires_at);
CREATE INDEX IF NOT EXISTS outings_discovery_schedule_idx ON public.outings(start_time,id)
  WHERE status='upcoming' AND is_private IS FALSE;

-- Count only the scheduled candidates in this page. An unpinned venue remains
-- discoverable when its host supplied a street address or a short Maps URL.
CREATE FUNCTION outing_discovery_private.candidates(p_origin public.geography, p_after timestamptz,
  p_after_id bigint, p_viewer uuid, p_take integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  WITH page AS MATERIALIZED (
    SELECT o.id FROM public.outings o
    WHERE o.status='upcoming' AND o.start_time>=now() AND o.is_private IS FALSE
      AND (p_after IS NULL OR (o.start_time,o.id)>(p_after,p_after_id))
      AND (p_origin IS NULL OR o.location IS NULL OR public.st_dwithin(o.location,p_origin,110000))
      AND (p_viewer IS NULL OR NOT EXISTS (SELECT FROM public.blocks b WHERE
        (b.blocker_id,b.blocked_id) IN ((p_viewer,o.host_id),(o.host_id,p_viewer))))
    ORDER BY o.start_time,o.id LIMIT p_take
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'n',(SELECT count(*) FROM public.outing_attendees a
    WHERE a.outing_id=p.id AND a.status IN ('going','attended')))),'[]'::jsonb) FROM page p;
$$;
REVOKE ALL ON FUNCTION outing_discovery_private.candidates(public.geography,timestamptz,bigint,uuid,integer) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.get_area_outings_v1(p_after timestamptz DEFAULT NULL, p_after_id bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  viewer uuid := auth.uid();
  origin public.geography;
  area text;
  packed jsonb;
  rows_json jsonb;
  from_cache boolean;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF (p_after IS NULL) <> (p_after_id IS NULL) OR p_after_id<=0 THEN
    RAISE EXCEPTION 'Invalid discovery cursor' USING ERRCODE='22023';
  END IF;
  -- Round the signed-in profile's saved point to a tenth of a degree. The
  -- extra 10 km around the 100 km area covers users near a cell edge.
  SELECT public.st_setsrid(public.st_makepoint(
      round(public.st_x(p.location::public.geometry)::numeric,1)::float8,
      round(public.st_y(p.location::public.geometry)::numeric,1)::float8),4326)::public.geography
    INTO origin FROM public.profiles p WHERE p.id=viewer AND p.location IS NOT NULL;
  area := coalesce(public.st_astext(origin::public.geometry),'global');
  from_cache := p_after IS NULL;
  IF from_cache THEN
    SELECT candidates INTO packed FROM outing_discovery_private.area_pages WHERE cell=area AND expires_at>clock_timestamp();
    IF packed IS NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended(area,20947));
      SELECT candidates INTO packed FROM outing_discovery_private.area_pages WHERE cell=area AND expires_at>clock_timestamp();
      IF packed IS NULL THEN
        packed := outing_discovery_private.candidates(origin,NULL,NULL,NULL,65);
        DELETE FROM outing_discovery_private.area_pages WHERE expires_at < now()-interval '5 minutes';
        INSERT INTO outing_discovery_private.area_pages VALUES(area,clock_timestamp()+interval '60 seconds',packed)
          ON CONFLICT(cell) DO UPDATE SET expires_at=excluded.expires_at,candidates=excluded.candidates;
      END IF;
    END IF;
  END IF;
  LOOP
    IF NOT from_cache THEN packed := outing_discovery_private.candidates(origin,p_after,p_after_id,viewer,25); END IF;
    -- Titles, venues and permissions always come from current rows, including
    -- after an edit to private, a cancellation, or a block in either direction.
    SELECT coalesce(jsonb_agg(to_jsonb(card) ORDER BY card.start_time,card.id),'[]'::jsonb) INTO rows_json
      FROM (SELECT o.id,o.title,o.activity_id,o.group_id,o.start_time,o.max_attendees,o.location_name,
          o.join_mode,o.is_private,o.description,o.host_id,o.created_at,p.n AS attendance_count,
          public.st_y(o.location::public.geometry) AS venue_latitude,public.st_x(o.location::public.geometry) AS venue_longitude
        FROM jsonb_to_recordset(packed) AS p(id bigint,n bigint) JOIN public.outings o ON o.id=p.id
        WHERE o.status='upcoming' AND o.is_private IS FALSE AND o.start_time>=now()
          AND (origin IS NULL OR o.location IS NULL OR public.st_dwithin(o.location,origin,110000))
          AND NOT EXISTS (SELECT FROM public.blocks b WHERE
            (b.blocker_id,b.blocked_id) IN ((viewer,o.host_id),(o.host_id,viewer)))
        ORDER BY o.start_time,o.id LIMIT 25) card;
    EXIT WHEN NOT from_cache OR jsonb_array_length(packed)<65 OR jsonb_array_length(rows_json)=25;
    -- A viewer who blocked many hosts must still reach later eligible rows.
    from_cache := false;
  END LOOP;
  RETURN rows_json;
END;
$$;
REVOKE ALL ON FUNCTION public.get_area_outings_v1(timestamptz,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_area_outings_v1(timestamptz,bigint) TO authenticated;
-- Keep personal outings separate and supply the viewer's own saved point on new devices.
CREATE OR REPLACE FUNCTION public.get_bootstrap_state_v1()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  profile_cte AS (
    SELECT
      p.id,
      p.name,
      p.first_name,
      p.last_name,
      p.username,
      p.city,
      p.bio,
      p.phone,
      p.avatar_url,
      p.age,
      p.gender,
      public.st_y(p.location::public.geometry) AS latitude,
      public.st_x(p.location::public.geometry) AS longitude
    FROM public.profiles p
    WHERE p.id = v_uid
  ),
  activities_cte AS (
    SELECT ua.activity_id
    FROM public.user_activities ua
    WHERE ua.user_id = v_uid
    ORDER BY ua.activity_id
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
    WHERE g.host_id = v_uid
       OR EXISTS (
         SELECT 1
         FROM public.group_members gm
         WHERE gm.group_id = g.id
           AND gm.user_id = v_uid
       )
    ORDER BY g.created_at DESC
  ),
  memberships_cte AS (
    SELECT gm.group_id, gm.user_id
    FROM public.group_members gm
    WHERE gm.user_id = v_uid
  ),
  outings_cte AS (
    SELECT
      o.id,
      o.title,
      o.activity_id,
      o.group_id,
      o.start_time,
      o.max_attendees,
      o.is_private,
      (SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id=o.id
         AND a.status IN ('going','attended')) AS attendance_count,
      o.location_name,
      public.st_y(o.location::public.geometry) AS venue_latitude,
      public.st_x(o.location::public.geometry) AS venue_longitude,
      o.join_mode,
      o.description,
      o.host_id,
      o.created_at
    FROM public.outings o
    WHERE (o.host_id = v_uid OR EXISTS (
      SELECT FROM public.outing_attendees oa WHERE oa.outing_id=o.id AND oa.user_id=v_uid
        AND (o.is_private IS FALSE OR oa.status IN ('going','attended','invited','pending'))
    ))
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE
      (b.blocker_id,b.blocked_id) IN ((v_uid,o.host_id),(o.host_id,v_uid)))
    ORDER BY o.created_at DESC
  ),
  attendance_cte AS (
    SELECT oa.outing_id, oa.status, oa.user_id
    FROM public.outing_attendees oa
    WHERE oa.user_id = v_uid
  )
  SELECT jsonb_build_object(
    'profile', COALESCE((SELECT to_jsonb(profile_cte) FROM profile_cte), '{}'::jsonb),
    'activities', COALESCE((SELECT jsonb_agg(to_jsonb(activities_cte)) FROM activities_cte), '[]'::jsonb),
    'groups', COALESCE((SELECT jsonb_agg(to_jsonb(groups_cte)) FROM groups_cte), '[]'::jsonb),
    'memberships', COALESCE((SELECT jsonb_agg(to_jsonb(memberships_cte)) FROM memberships_cte), '[]'::jsonb),
    'outings', COALESCE((SELECT jsonb_agg(to_jsonb(outings_cte)) FROM outings_cte), '[]'::jsonb),
    'attendance', COALESCE((SELECT jsonb_agg(to_jsonb(attendance_cte)) FROM attendance_cte), '[]'::jsonb)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;
NOTIFY pgrst,'reload schema';
