-- Standardize RPC naming with versioned aliases and minimize bootstrap PII.
-- Keep backward compatibility by retaining legacy function names.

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
      p.avatar_url,
      p.age,
      p.gender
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
      g.is_private,
      g.description,
      g.created_at
    FROM public.groups g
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
      o.description,
      o.host_id,
      o.created_at
    FROM public.outings o
    WHERE o.host_id = v_uid
       OR EXISTS (
         SELECT 1
         FROM public.outing_attendees oa
         WHERE oa.outing_id = o.id
           AND oa.user_id = v_uid
       )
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

GRANT EXECUTE ON FUNCTION public.get_bootstrap_state_v1() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_feed_v1(
  p_user_id UUID,
  p_lat FLOAT DEFAULT NULL,
  p_lng FLOAT DEFAULT NULL,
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
  relevancy_score FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT *
  FROM public.get_feed(
    p_user_id,
    p_lat,
    p_lng,
    p_radius_m,
    p_limit,
    p_offset
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_feed_v1(UUID, FLOAT, FLOAT, FLOAT, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_nearby_outings_v1(
  lat FLOAT,
  lng FLOAT,
  radius_m FLOAT DEFAULT 10000
)
RETURNS SETOF public.outings
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT *
  FROM public.get_nearby_outings(lat, lng, radius_m);
$$;

GRANT EXECUTE ON FUNCTION public.get_nearby_outings_v1(FLOAT, FLOAT, FLOAT) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_location_v1(
  p_lat FLOAT,
  p_lng FLOAT,
  p_city TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.set_my_location(p_lat, p_lng, p_city);
$$;

GRANT EXECUTE ON FUNCTION public.set_my_location_v1(FLOAT, FLOAT, TEXT) TO authenticated;

-- Ensure PostgREST sees the updated function set immediately.
NOTIFY pgrst, 'reload schema';
