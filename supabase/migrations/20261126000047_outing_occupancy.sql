-- Counts include the host and confirmed attendees. Personal status remains scoped to the viewer.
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
      o.join_mode,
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

CREATE OR REPLACE FUNCTION public.get_public_outings_v2(
  p_limit INTEGER DEFAULT 200
)
RETURNS TABLE (
  id BIGINT,
  title TEXT,
  activity_id TEXT,
  group_id BIGINT,
  start_time TIMESTAMPTZ,
  max_attendees INTEGER,
  location_name TEXT,
  join_mode TEXT,
  is_private BOOLEAN,
  description TEXT,
  host_id UUID,
  created_at TIMESTAMPTZ,
  attendance_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.id,
    o.title,
    o.activity_id,
    o.group_id,
    o.start_time,
    o.max_attendees,
    o.location_name,
    o.join_mode,
    COALESCE(o.is_private, false) AS is_private,
    o.description,
    o.host_id,
    o.created_at,
    (SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id=o.id
       AND a.status IN ('going','attended'))
  FROM public.outings o
  WHERE
    auth.uid() IS NOT NULL
    AND (
      COALESCE(o.is_private, false) = false
      OR o.host_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.outing_attendees oa
        WHERE oa.outing_id = o.id
          AND oa.user_id = auth.uid() AND oa.status IN ('going','attended','invited')
      )
    )
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
      IN ((auth.uid(),o.host_id),(o.host_id,auth.uid())))
    AND o.status = 'upcoming' AND o.start_time >= now()
  ORDER BY o.start_time ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 500));
$$;

-- Periodic refresh on active outing screens exposes counts only for visible cards.
CREATE FUNCTION public.get_outing_occupancy_v1(p_ids bigint[])
RETURNS TABLE(id bigint, attendance_count bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT o.id, (SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id=o.id AND a.status IN ('going','attended'))
  FROM public.outings o
  WHERE auth.uid() IS NOT NULL AND o.id = ANY(p_ids[1:200])
    AND (NOT coalesce(o.is_private,false) OR o.host_id=auth.uid() OR EXISTS (
      SELECT FROM public.outing_attendees a WHERE a.outing_id=o.id AND a.user_id=auth.uid()
        AND a.status IN ('invited','going','attended')
    ))
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
      IN ((auth.uid(),o.host_id),(o.host_id,auth.uid())));
$$;
REVOKE ALL ON FUNCTION public.get_public_outings_v2(integer),public.get_outing_occupancy_v1(bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_public_outings_v2(integer),public.get_outing_occupancy_v1(bigint[]) TO authenticated;
