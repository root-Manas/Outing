-- Make feed globally visible to authenticated users.
-- This removes dependence on follows/location for baseline post visibility.

DROP FUNCTION IF EXISTS public.get_feed_v1(UUID, FLOAT, FLOAT, FLOAT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.get_feed(UUID, FLOAT, FLOAT, FLOAT, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.get_feed(
  p_user_id UUID,
  p_lat FLOAT,
  p_lng FLOAT,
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
  relevancy_score FLOAT,
  likes_count INTEGER,
  comments_count INTEGER,
  liked_by_me BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.user_id,
    p.text,
    p.activity_id,
    p.outing_id,
    p.media_url,
    p.media_kind,
    p.location_name,
    p.location,
    p.created_at,
    pr.name AS author_name,
    pr.avatar_url AS author_avatar_url,
    public.calculate_content_score(
      p_user_id,
      p.activity_id,
      p.location,
      p_lat,
      p_lng,
      COALESCE(lk.likes_count, 0),
      COALESCE(cm.comments_count, 0),
      p.created_at
    ) AS relevancy_score,
    COALESCE(lk.likes_count, 0) AS likes_count,
    COALESCE(cm.comments_count, 0) AS comments_count,
    COALESCE(me.liked_by_me, false) AS liked_by_me
  FROM public.posts p
  JOIN public.profiles pr
    ON p.user_id = pr.id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INT AS likes_count
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) lk ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INT AS comments_count
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) cm ON TRUE
  LEFT JOIN LATERAL (
    SELECT TRUE AS liked_by_me
    FROM public.post_likes pl_me
    WHERE pl_me.post_id = p.id
      AND pl_me.user_id = p_user_id
    LIMIT 1
  ) me ON TRUE
  ORDER BY relevancy_score DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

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
  relevancy_score FLOAT,
  likes_count INTEGER,
  comments_count INTEGER,
  liked_by_me BOOLEAN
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

GRANT EXECUTE ON FUNCTION public.get_feed(UUID, FLOAT, FLOAT, FLOAT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_feed_v1(UUID, FLOAT, FLOAT, FLOAT, INTEGER, INTEGER) TO authenticated;

NOTIFY pgrst, 'reload schema';
