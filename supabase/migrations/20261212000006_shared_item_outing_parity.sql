CREATE OR REPLACE FUNCTION public.get_shared_item_v1(p_kind text, p_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_kind = 'post' THEN
    SELECT jsonb_build_object(
      'id', p.id, 'user_id', p.user_id, 'author_name', pr.name, 'author_avatar_url', pr.avatar_url,
      'activity_id', p.activity_id, 'created_at', p.created_at, 'text', p.text, 'location_name', p.location_name,
      'media_url', p.media_url, 'media_kind', p.media_kind, 'outing_id', p.outing_id, 'outing_phase', p.outing_phase,
      'likes_count', (SELECT count(*) FROM public.post_likes l WHERE l.post_id = p.id),
      'comments_count', (SELECT count(*) FROM public.post_comments c WHERE c.post_id = p.id),
      'liked_by_me', EXISTS(SELECT FROM public.post_likes l WHERE l.post_id = p.id AND l.user_id = auth.uid())
    )
    INTO result FROM public.posts p JOIN public.profiles pr ON pr.id = p.user_id WHERE p.id = p_id
      AND public.profile_visible_to_me_v1(p.user_id)
      AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id));
  ELSIF p_kind = 'outing' THEN
    SELECT jsonb_build_object(
      'id', o.id, 'title', o.title, 'activity_id', o.activity_id, 'cover_url', o.cover_url, 'group_id', o.group_id,
      'host_id', o.host_id, 'start_time', o.start_time, 'end_time', o.end_time, 'join_closes_at', o.join_closes_at,
      'description', o.description, 'max_attendees', o.max_attendees,
      'is_private', o.is_private, 'join_mode', o.join_mode, 'location_name', o.location_name,
      'venue_latitude', st_y(o.location::geometry), 'venue_longitude', st_x(o.location::geometry),
      'group_name', g.name, 'host_name', pr.name,
      'attendance_count', (SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id = o.id AND a.status IN ('going', 'attended'))
    )
    INTO result FROM public.outings o LEFT JOIN public.groups g ON g.id = o.group_id
      LEFT JOIN public.profiles pr ON pr.id = o.host_id WHERE o.id = p_id AND public.can_open_shared_outing_v1(o.id);
  ELSIF p_kind = 'group' THEN
    SELECT jsonb_build_object(
      'id', g.id, 'name', g.name, 'activity_id', g.activity_id, 'description', g.description,
      'host_name', pr.name, 'is_private', g.is_private,
      'members', (SELECT count(*) FROM public.group_members m WHERE m.group_id = g.id)
    )
    INTO result FROM public.groups g LEFT JOIN public.profiles pr ON pr.id = g.host_id WHERE g.id = p_id
      AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE (b.blocker_id, b.blocked_id) IN ((auth.uid(), g.host_id), (g.host_id, auth.uid())))
      AND (g.host_id = auth.uid() OR EXISTS(SELECT FROM public.group_members m WHERE m.group_id = g.id AND m.user_id = auth.uid()));
  END IF;
  RETURN result;
END;
$$;

NOTIFY pgrst, 'reload schema';
