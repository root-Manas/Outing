-- Discovery Functions for PostGIS-powered Feed

-- get_feed returns a mixed list of posts:
-- 1. Posts from users the current user follows.
-- 2. Public posts within a certain radius of the user's location.

CREATE OR REPLACE FUNCTION public.get_feed(
  p_user_id UUID,
  p_lat FLOAT,
  p_lng FLOAT,
  p_radius_m FLOAT DEFAULT 20000,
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
  author_avatar_url TEXT
) AS $$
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
    pr.name as author_name,
    pr.avatar_url as author_avatar_url
  FROM public.posts p
  JOIN public.profiles pr ON p.user_id = pr.id
  LEFT JOIN public.follows f ON p.user_id = f.following_id AND f.follower_id = p_user_id
  WHERE 
    -- 1. Followed users OR current user's own posts
    (p.user_id = p_user_id OR f.status = 'accepted')
    OR
    -- 2. Nearby discovery (only if lat/lng are provided)
    (p_lat IS NOT NULL AND p_lng IS NOT NULL AND 
     ST_DWithin(p.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_m))
  ORDER BY p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
