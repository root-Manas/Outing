-- Limit people search and profile lookups to the visibility chosen by the member.
CREATE FUNCTION public.profile_visible_to_me_v1(target uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT auth.uid() = target OR (
    NOT EXISTS (SELECT FROM public.user_settings s WHERE s.user_id = target AND s.profile_private)
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
      IN ((auth.uid(),target),(target,auth.uid())))
  );
$$;
REVOKE ALL ON FUNCTION public.profile_visible_to_me_v1(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.search_users_v1(
  p_query TEXT,
  p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  username TEXT,
  city TEXT,
  bio TEXT,
  avatar_url TEXT,
  activities TEXT[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_q TEXT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_q := trim(COALESCE(p_query, ''));
  IF v_q = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(
      NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
      p.name,
      p.username,
      'Member'
    ) AS name,
    p.username,
    p.city,
    p.bio,
    p.avatar_url,
    COALESCE(array_agg(DISTINCT ua.activity_id) FILTER (WHERE ua.activity_id IS NOT NULL), ARRAY[]::TEXT[]) AS activities
  FROM public.profiles p
  LEFT JOIN public.user_activities ua ON ua.user_id = p.id
  WHERE public.profile_visible_to_me_v1(p.id) AND (
    COALESCE(p.name, '') ILIKE ('%' || v_q || '%')
    OR COALESCE(p.username, '') ILIKE ('%' || v_q || '%')
    OR COALESCE(p.city, '') ILIKE ('%' || v_q || '%')
    OR COALESCE(p.first_name, '') ILIKE ('%' || v_q || '%')
    OR COALESCE(p.last_name, '') ILIKE ('%' || v_q || '%')
    OR concat_ws(' ', COALESCE(p.first_name, ''), COALESCE(p.last_name, '')) ILIKE ('%' || v_q || '%')
  )
  GROUP BY p.id, p.name, p.first_name, p.last_name, p.username, p.city, p.bio, p.avatar_url
  ORDER BY
    CASE WHEN p.id = v_uid THEN 0 ELSE 1 END,
    CASE
      WHEN COALESCE(p.username, '') ILIKE (v_q || '%') THEN 0
      WHEN COALESCE(p.name, '') ILIKE (v_q || '%') THEN 1
      ELSE 2
    END,
    p.updated_at DESC NULLS LAST
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 50));
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_users_v1(TEXT, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_user_profile_public_v1(
  p_user_id UUID
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  username TEXT,
  city TEXT,
  bio TEXT,
  avatar_url TEXT,
  activities TEXT[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(
      NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
      p.name,
      p.username,
      'Member'
    ) AS name,
    p.username,
    p.city,
    p.bio,
    p.avatar_url,
    COALESCE(array_agg(DISTINCT ua.activity_id) FILTER (WHERE ua.activity_id IS NOT NULL), ARRAY[]::TEXT[]) AS activities
  FROM public.profiles p
  LEFT JOIN public.user_activities ua ON ua.user_id = p.id
  WHERE p.id = p_user_id AND public.profile_visible_to_me_v1(p.id)
  GROUP BY p.id, p.name, p.first_name, p.last_name, p.username, p.city, p.bio, p.avatar_url
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_profile_public_v1(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
