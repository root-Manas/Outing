-- Calendar boundaries use the host's local day. Legacy clients use the
-- connection time zone (UTC on Supabase).
CREATE FUNCTION public.enforce_new_outing_date_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.start_time IS NULL OR NEW.start_time::date <= current_date
     OR NEW.start_time::date > (current_date + interval '6 months')::date THEN
    RAISE EXCEPTION 'Choose a date from tomorrow through six months ahead.' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_new_outing_date_v1() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER outings_creation_window BEFORE INSERT ON public.outings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_new_outing_date_v1();

CREATE FUNCTION public.create_outing_v2(
  p_title text, p_activity text, p_group_name text, p_location text, p_details text,
  p_start_time timestamptz, p_capacity integer, p_private boolean, p_join_mode text,
  p_people uuid[], p_groups bigint[], p_request_id text, p_time_zone text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' SET timezone = 'UTC' AS $$
BEGIN
  IF NULLIF(trim(p_time_zone),'') IS NULL THEN
    RAISE EXCEPTION 'Invalid device time zone' USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('TimeZone', p_time_zone, true);
  RETURN public.create_outing_v1(p_title,p_activity,p_group_name,p_location,p_details,
    p_start_time,p_capacity,p_private,p_join_mode,p_people,p_groups,p_request_id);
END;
$$;
REVOKE ALL ON FUNCTION public.create_outing_v2(text,text,text,text,text,timestamptz,integer,boolean,text,uuid[],bigint[],text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_outing_v2(text,text,text,text,text,timestamptz,integer,boolean,text,uuid[],bigint[],text,text) TO authenticated;

-- Anonymous previews never use this RPC. Resolve a single item for an authenticated
-- viewer, including items outside the current discovery page.
CREATE FUNCTION public.can_open_shared_outing_v1(event_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.outings o WHERE o.id = event_id
      AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
        IN ((auth.uid(),o.host_id),(o.host_id,auth.uid())))
      AND (NOT coalesce(o.is_private,false) OR o.host_id = auth.uid() OR EXISTS (
        SELECT FROM public.outing_attendees a WHERE a.outing_id=o.id AND a.user_id=auth.uid()
          AND a.status IN ('invited','going','attended','missed'))));
$$;
REVOKE ALL ON FUNCTION public.can_open_shared_outing_v1(bigint) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_shared_item_v1(p_kind text, p_id bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_kind = 'post' THEN
    SELECT jsonb_build_object('id',p.id,'user_id',p.user_id,'author_name',pr.name,'author_avatar_url',pr.avatar_url,
      'activity_id',p.activity_id,'created_at',p.created_at,'text',p.text,'location_name',p.location_name,
      'media_url',p.media_url,'media_kind',p.media_kind,'outing_id',p.outing_id,
      'likes_count',(SELECT count(*) FROM public.post_likes l WHERE l.post_id=p.id),
      'comments_count',(SELECT count(*) FROM public.post_comments c WHERE c.post_id=p.id),
      'liked_by_me',EXISTS(SELECT FROM public.post_likes l WHERE l.post_id=p.id AND l.user_id=auth.uid()))
    INTO result FROM public.posts p JOIN public.profiles pr ON pr.id=p.user_id WHERE p.id=p_id
      AND public.profile_visible_to_me_v1(p.user_id)
      AND (p.outing_id IS NULL OR public.can_open_shared_outing_v1(p.outing_id));
  ELSIF p_kind = 'outing' THEN
    SELECT jsonb_build_object('id',o.id,'title',o.title,'activity_id',o.activity_id,'group_id',o.group_id,
      'host_id',o.host_id,'start_time',o.start_time,'description',o.description,'max_attendees',o.max_attendees,
      'is_private',o.is_private,'join_mode',o.join_mode,'location_name',o.location_name,
      'group_name',g.name,'host_name',pr.name,'attendance_count',(SELECT count(*) FROM public.outing_attendees a
      WHERE a.outing_id=o.id AND a.status IN ('going','attended')))
    INTO result FROM public.outings o LEFT JOIN public.groups g ON g.id=o.group_id
      LEFT JOIN public.profiles pr ON pr.id=o.host_id WHERE o.id=p_id AND public.can_open_shared_outing_v1(o.id);
  ELSIF p_kind = 'group' THEN
    SELECT jsonb_build_object('id',g.id,'name',g.name,'activity_id',g.activity_id,'description',g.description,
      'host_name',pr.name,'is_private',g.is_private,'members',(SELECT count(*) FROM public.group_members m WHERE m.group_id=g.id))
    INTO result FROM public.groups g LEFT JOIN public.profiles pr ON pr.id=g.host_id WHERE g.id=p_id
      AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
        IN ((auth.uid(),g.host_id),(g.host_id,auth.uid())))
      AND (g.host_id=auth.uid() OR EXISTS(SELECT FROM public.group_members m WHERE m.group_id=g.id AND m.user_id=auth.uid()));
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_shared_item_v1(text,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shared_item_v1(text,bigint) TO authenticated;
