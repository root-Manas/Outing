-- Normalize outing contract fields for durable backend parity.
-- One group per outing is assumed by product design.

ALTER TABLE public.outings
  ADD COLUMN IF NOT EXISTS join_mode TEXT NOT NULL DEFAULT 'instant',
  ADD COLUMN IF NOT EXISTS location_name TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'outings_join_mode_check'
      AND conrelid = 'public.outings'::regclass
  ) THEN
    ALTER TABLE public.outings
      ADD CONSTRAINT outings_join_mode_check
      CHECK (join_mode IN ('instant', 'host_review'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.try_parse_jsonb(p_text TEXT)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN p_text::jsonb;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- Backfill join mode from the group's privacy model.
UPDATE public.outings o
SET join_mode = CASE WHEN COALESCE(g.is_private, FALSE) THEN 'host_review' ELSE 'instant' END
FROM public.groups g
WHERE g.id = o.group_id;

-- Backfill structured location from legacy description payloads.
UPDATE public.outings
SET location_name = COALESCE(
  location_name,
  NULLIF(public.try_parse_jsonb(description)->>'location', ''),
  NULLIF(description, '')
);

-- Normalize description when it still contains serialized JSON.
UPDATE public.outings
SET description = COALESCE(
  NULLIF(public.try_parse_jsonb(description)->>'details', ''),
  description
)
WHERE public.try_parse_jsonb(description) IS NOT NULL;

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

GRANT EXECUTE ON FUNCTION public.get_bootstrap_state_v1() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_app_snapshot()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_bootstrap_state_v1();
$$;

GRANT EXECUTE ON FUNCTION public.get_my_app_snapshot() TO authenticated;

NOTIFY pgrst, 'reload schema';
