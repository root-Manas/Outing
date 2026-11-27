CREATE FUNCTION public.search_outings_v1(
  p_query text, p_activity text, p_after timestamptz DEFAULT NULL, p_after_id bigint DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,extensions,public,pg_temp AS $$
DECLARE
  viewer uuid := auth.uid();
  term text := lower(trim(coalesce(p_query,'')));
  origin geography;
  cards jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF (p_after IS NULL) <> (p_after_id IS NULL) OR p_after_id <= 0 OR length(term)>100 THEN
    RAISE EXCEPTION 'Invalid search parameters' USING ERRCODE='22023';
  END IF;
  IF p_activity IS NULL AND length(term)<2 THEN RETURN '[]'::jsonb; END IF;
  SELECT st_setsrid(st_makepoint(round(st_x(p.location::geometry)::numeric,1)::float8,
    round(st_y(p.location::geometry)::numeric,1)::float8),4326)::geography INTO origin
    FROM public.profiles p WHERE p.id=viewer AND p.location IS NOT NULL;
  WITH page AS MATERIALIZED (
    SELECT o.id,o.title,o.activity_id,a.label AS activity_label,o.start_time,o.location_name,
      o.host_id,o.group_id,o.join_mode,o.is_private,o.description,o.max_attendees,o.created_at,
      st_y(o.location::geometry) AS venue_latitude,st_x(o.location::geometry) AS venue_longitude,
      m.status AS viewer_status
    FROM public.outings o LEFT JOIN public.activities a ON a.id=o.activity_id
    LEFT JOIN public.outing_attendees m ON m.outing_id=o.id AND m.user_id=viewer
    WHERE o.status='upcoming' AND o.start_time>=now()
      AND (p_after IS NULL OR (o.start_time,o.id)>(p_after,p_after_id))
      AND (p_activity IS NULL OR o.activity_id=p_activity)
      AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
        IN ((viewer,o.host_id),(o.host_id,viewer)))
      AND (o.host_id=viewer OR m.status IN ('invited','going','attended','missed')
        OR (o.is_private IS FALSE AND (m.status='pending' OR origin IS NULL OR o.location IS NULL OR st_dwithin(o.location,origin,110000))))
      AND (term='' OR NOT EXISTS (
        SELECT FROM regexp_split_to_table(term,'[[:space:]]+') word
        WHERE strpos(lower(concat_ws(' ',o.title,o.location_name,a.label,a.category)),word)=0
      ))
    ORDER BY o.start_time,o.id LIMIT 25
  )
  SELECT coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('host_name',h.name,
    'attendance_count',(SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id=p.id
      AND a.status IN ('going','attended'))) ORDER BY p.start_time,p.id),'[]'::jsonb)
    INTO cards FROM page p LEFT JOIN public.profiles h ON h.id=p.host_id;
  RETURN cards;
END;
$$;
REVOKE ALL ON FUNCTION public.search_outings_v1(text,text,timestamptz,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_outings_v1(text,text,timestamptz,bigint) TO authenticated;
NOTIFY pgrst,'reload schema';
