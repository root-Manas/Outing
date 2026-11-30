
CREATE OR REPLACE FUNCTION public.calculate_content_score(
  p_user_id UUID,
  p_activity_id TEXT,
  p_location GEOGRAPHY(POINT, 4326),
  p_user_lat FLOAT,
  p_user_lng FLOAT,
  p_likes_count INTEGER,
  p_comments_count INTEGER,
  p_created_at TIMESTAMPTZ
)
RETURNS FLOAT AS $$
DECLARE
  score FLOAT := 0;
  interest_match BOOLEAN;
  distance_m FLOAT;
  hours_old FLOAT;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.user_activities 
    WHERE user_id = p_user_id AND activity_id = p_activity_id
  ) INTO interest_match;
  
  IF interest_match THEN
    score := score + 40;
  END IF;

  IF p_user_lat IS NOT NULL AND p_user_lng IS NOT NULL AND p_location IS NOT NULL THEN
    distance_m := ST_Distance(p_location, ST_SetSRID(ST_MakePoint(p_user_lng, p_user_lat), 4326)::geography);
    IF distance_m < 5000 THEN
      score := score + 30;
    ELSIF distance_m < 20000 THEN
      score := score + 15;
    ELSIF distance_m < 50000 THEN
      score := score + 5;
    END IF;
  ELSE
    score := score + 15;
  END IF;

  score := score + LEAST(15, (p_likes_count * 1) + (p_comments_count * 2));

  hours_old := EXTRACT(EPOCH FROM (NOW() - p_created_at)) / 3600;
  IF hours_old < 2 THEN
    score := score + 15;
  ELSIF hours_old < 24 THEN
    score := score + 10;
  ELSIF hours_old < 48 THEN
    score := score + 5;
  END IF;

  RETURN score;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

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
  relevancy_score FLOAT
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
    pr.avatar_url as author_avatar_url,
    public.calculate_content_score(
      p_user_id,
      p.activity_id,
      p.location,
      p_lat,
      p_lng,
      (SELECT COUNT(*)::int FROM public.post_likes WHERE post_id = p.id),
      (SELECT COUNT(*)::int FROM public.post_comments WHERE post_id = p.id),
      p.created_at
    ) as relevancy_score
  FROM public.posts p
  JOIN public.profiles pr ON p.user_id = pr.id
  LEFT JOIN public.follows f ON p.user_id = f.following_id AND f.follower_id = p_user_id
  WHERE 
    (p.user_id = p_user_id OR f.status = 'accepted')
    OR
    (p_lat IS NOT NULL AND p_lng IS NOT NULL AND 
     ST_DWithin(p.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_m))
  ORDER BY relevancy_score DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
