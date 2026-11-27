-- A local calendar day can have 23 or 25 hours. The device sends both midnights
-- as instants so their offsets (and the viewer's current timezone) are preserved.
CREATE FUNCTION public.get_day_outings_v1(
  p_start timestamptz, p_end timestamptz, p_after timestamptz DEFAULT NULL, p_after_id bigint DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,extensions,public,pg_temp AS $$
DECLARE
  viewer uuid := auth.uid();
  origin geography;
  cards jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
     OR p_end <= p_start OR p_end - p_start > interval '26 hours'
     OR (p_after IS NULL) <> (p_after_id IS NULL)
     OR p_after_id <= 0 OR p_after < p_start OR p_after >= p_end THEN
    RAISE EXCEPTION 'Invalid day or cursor' USING ERRCODE='22023';
  END IF;

  SELECT st_setsrid(st_makepoint(round(st_x(p.location::geometry)::numeric,1)::float8,
    round(st_y(p.location::geometry)::numeric,1)::float8),4326)::geography INTO origin
    FROM public.profiles p WHERE p.id=viewer AND p.location IS NOT NULL;

  WITH page AS MATERIALIZED (
    SELECT o.id,o.start_time,o.host_id,o.title,o.group_id,o.activity_id,o.join_mode,
           o.is_private,o.location_name,o.description,o.max_attendees,a.status AS viewer_status
    FROM public.outings o
    LEFT JOIN public.outing_attendees a ON a.outing_id=o.id AND a.user_id=viewer
    WHERE o.status='upcoming' AND o.start_time>=greatest(now(),p_start) AND o.start_time<p_end
      AND (p_after IS NULL OR (o.start_time,o.id)>(p_after,p_after_id))
      AND NOT EXISTS(SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
        IN ((viewer,o.host_id),(o.host_id,viewer)))
      AND (o.host_id=viewer OR a.status IN ('invited','going','attended','missed')
        OR (o.is_private IS FALSE AND (a.status='pending' OR origin IS NULL OR o.location IS NULL
          OR st_dwithin(o.location,origin,110000))))
    ORDER BY o.start_time,o.id LIMIT 25
  )
  SELECT coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('host_name',h.name,
    'attendance_count',(SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id=p.id
      AND a.status IN ('going','attended'))) ORDER BY p.start_time,p.id),'[]'::jsonb)
    INTO cards FROM page p LEFT JOIN public.profiles h ON h.id=p.host_id;
  RETURN cards;
END;
$$;
REVOKE ALL ON FUNCTION public.get_day_outings_v1(timestamptz,timestamptz,timestamptz,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_day_outings_v1(timestamptz,timestamptz,timestamptz,bigint) TO authenticated;
