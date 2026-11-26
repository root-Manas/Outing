-- Keep policy-only helpers outside the Data API. Policies track the function OID.
CREATE SCHEMA outing_access_private;
REVOKE ALL ON SCHEMA outing_access_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA outing_access_private TO authenticated;
ALTER FUNCTION public.can_upload_story_v1(text) SET SCHEMA outing_access_private;
ALTER FUNCTION public.can_read_group_photo_v1(text) SET SCHEMA outing_access_private;
ALTER FUNCTION public.can_write_own_attendance_v1(bigint,uuid,public.attendance_status) SET SCHEMA outing_access_private;

-- Author and outing access match the checks used to open a shared post.
CREATE FUNCTION outing_access_private.can_open_post(p_post bigint, p_parent bigint DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT FROM public.posts p WHERE p.id=p_post AND public.profile_visible_to_me_v1(p.user_id)
      AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id))
      AND (p_parent IS NULL OR EXISTS (SELECT FROM public.post_comments c WHERE c.id=p_parent AND c.post_id=p.id))
  );
$$;
REVOKE ALL ON FUNCTION outing_access_private.can_open_post(bigint,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION outing_access_private.can_open_post(bigint,bigint) TO authenticated;

ALTER POLICY "Authenticated users can view comments." ON public.post_comments TO authenticated
  USING (outing_access_private.can_open_post(post_id));
ALTER POLICY "Users can comment as self." ON public.post_comments TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND outing_access_private.can_open_post(post_id,parent_id));
ALTER POLICY "Users can like posts as self." ON public.post_likes TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND outing_access_private.can_open_post(post_id));

CREATE OR REPLACE FUNCTION public.get_post_comments_v1(p_post_id bigint, p_limit integer DEFAULT 200, p_offset integer DEFAULT 0)
 RETURNS TABLE(id bigint, post_id bigint, user_id uuid, parent_id bigint, text text, created_at timestamp with time zone, author_name text, author_username text, author_avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    c.id,
    c.post_id,
    c.user_id,
    c.parent_id,
    c.text,
    c.created_at,
    COALESCE(
      NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
      p.name,
      p.username,
      'Member'
    ) AS author_name,
    p.username AS author_username,
    p.avatar_url AS author_avatar_url
  FROM public.post_comments c
  LEFT JOIN public.profiles p
    ON p.id = c.user_id
  WHERE c.post_id = p_post_id AND (SELECT outing_access_private.can_open_post(p_post_id))
  ORDER BY c.created_at ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 500))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$function$;

CREATE OR REPLACE FUNCTION public.create_post_comment_v1(p_post_id bigint, p_text text, p_parent_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(id bigint, post_id bigint, user_id uuid, parent_id bigint, text text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_post_id IS NULL THEN
    RAISE EXCEPTION 'post_id_required';
  END IF;

  IF COALESCE(length(trim(p_text)), 0) = 0 THEN
    RAISE EXCEPTION 'comment_text_required';
  END IF;

  IF p_parent_id IS NOT NULL AND NOT EXISTS (
    SELECT FROM public.post_comments c WHERE c.id = p_parent_id AND c.post_id = p_post_id
  ) THEN RAISE EXCEPTION 'invalid_comment_parent'; END IF;

  RETURN QUERY
  INSERT INTO public.post_comments (post_id, user_id, parent_id, text)
  VALUES (p_post_id, v_uid, p_parent_id, trim(p_text))
  RETURNING
    post_comments.id,
    post_comments.post_id,
    post_comments.user_id,
    post_comments.parent_id,
    post_comments.text,
    post_comments.created_at;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_outings_v1(p_limit integer DEFAULT 200)
 RETURNS TABLE(id bigint, title text, activity_id text, group_id bigint, start_time timestamp with time zone, max_attendees integer, location_name text, join_mode text, is_private boolean, description text, host_id uuid, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
  SELECT o.id, o.title, o.activity_id, o.group_id, o.start_time, o.max_attendees,
    o.location_name, o.join_mode, o.is_private, o.description, o.host_id, o.created_at
  FROM public.get_public_outings_v2(p_limit) o;
$function$;

CREATE OR REPLACE FUNCTION public.get_feed(p_user_id uuid, p_lat double precision, p_lng double precision, p_radius_m double precision DEFAULT 50000, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id bigint, user_id uuid, text text, activity_id text, outing_id bigint, media_url text, media_kind media_kind, location_name text, location geography, created_at timestamp with time zone, author_name text, author_avatar_url text, relevancy_score double precision, likes_count integer, comments_count integer, liked_by_me boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    ) + CASE WHEN p.location IS NULL AND NULLIF(trim(p.location_name),'') IS NOT NULL
      AND lower(trim(p.location_name)) = lower(trim(viewer.city)) THEN 10 ELSE 0 END AS relevancy_score,
    COALESCE(lk.likes_count, 0) AS likes_count,
    COALESCE(cm.comments_count, 0) AS comments_count,
    COALESCE(lk.liked_by_me, false) AS liked_by_me
  FROM public.posts p
  JOIN public.profiles pr ON pr.id = p.user_id
  JOIN public.profiles viewer ON viewer.id = p_user_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS likes_count, bool_or(pl.user_id = p_user_id) AS liked_by_me
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) lk ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INTEGER AS comments_count
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) cm ON TRUE
  WHERE public.profile_visible_to_me_v1(p.user_id)
    AND (p.outing_id IS NULL OR EXISTS (
      SELECT FROM public.outings o WHERE o.id = p.outing_id AND (
        NOT coalesce(o.is_private,false) OR o.host_id = p_user_id OR EXISTS (
          SELECT FROM public.outing_attendees a WHERE a.outing_id = o.id AND a.user_id = p_user_id
            AND a.status::text IN ('invited','going','attended')
        )
      )
    ))
  ORDER BY relevancy_score DESC, p.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 100))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
END;
$function$;
NOTIFY pgrst,'reload schema';
