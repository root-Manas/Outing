-- Contract integrity fixes discovered during app-flow review.
-- Keep the feed identity tied to the authenticated user and prevent cross-thread
-- references in comments and chat replies.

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
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'user_mismatch';
  END IF;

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
  JOIN public.profiles pr ON pr.id = p.user_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS likes_count
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) lk ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS comments_count
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) cm ON TRUE
  LEFT JOIN LATERAL (
    SELECT TRUE AS liked_by_me
    FROM public.post_likes pl_me
    WHERE pl_me.post_id = p.id
      AND pl_me.user_id = auth.uid()
    LIMIT 1
  ) me ON TRUE
  ORDER BY relevancy_score DESC, p.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 100))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_post_comment_parent_v1()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.post_comments parent
    WHERE parent.id = NEW.parent_id
      AND parent.post_id = NEW.post_id
  ) THEN
    RAISE EXCEPTION 'comment_parent_not_in_post';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_post_comment_parent_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS post_comments_validate_parent_v1 ON public.post_comments;
CREATE TRIGGER post_comments_validate_parent_v1
BEFORE INSERT OR UPDATE OF post_id, parent_id ON public.post_comments
FOR EACH ROW
EXECUTE FUNCTION public.validate_post_comment_parent_v1();

CREATE OR REPLACE FUNCTION public.validate_message_parent_conversation_v1()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.messages parent
    WHERE parent.id = NEW.parent_id
      AND parent.conversation_id = NEW.conversation_id
  ) THEN
    RAISE EXCEPTION 'message_parent_not_in_conversation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_message_parent_conversation_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS messages_validate_parent_conversation_v1 ON public.messages;
CREATE TRIGGER messages_validate_parent_conversation_v1
BEFORE INSERT OR UPDATE OF conversation_id, parent_id ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.validate_message_parent_conversation_v1();

NOTIFY pgrst, 'reload schema';
