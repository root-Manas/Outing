-- User discovery APIs (safe public profile fields only).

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
    p.name,
    p.username,
    p.city,
    p.bio,
    p.avatar_url,
    COALESCE(array_agg(DISTINCT ua.activity_id) FILTER (WHERE ua.activity_id IS NOT NULL), ARRAY[]::TEXT[]) AS activities
  FROM public.profiles p
  LEFT JOIN public.user_activities ua ON ua.user_id = p.id
  WHERE p.id <> v_uid
    AND (
      p.name ILIKE ('%' || v_q || '%')
      OR p.username ILIKE ('%' || v_q || '%')
      OR p.city ILIKE ('%' || v_q || '%')
    )
  GROUP BY p.id, p.name, p.username, p.city, p.bio, p.avatar_url
  ORDER BY
    CASE
      WHEN p.username ILIKE (v_q || '%') THEN 0
      WHEN p.name ILIKE (v_q || '%') THEN 1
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
    p.name,
    p.username,
    p.city,
    p.bio,
    p.avatar_url,
    COALESCE(array_agg(DISTINCT ua.activity_id) FILTER (WHERE ua.activity_id IS NOT NULL), ARRAY[]::TEXT[]) AS activities
  FROM public.profiles p
  LEFT JOIN public.user_activities ua ON ua.user_id = p.id
  WHERE p.id = p_user_id
  GROUP BY p.id, p.name, p.username, p.city, p.bio, p.avatar_url
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_profile_public_v1(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
