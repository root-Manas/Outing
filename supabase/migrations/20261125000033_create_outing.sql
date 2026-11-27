-- Join approval and discoverability are separate choices in the outing editor.
DROP TRIGGER IF EXISTS outings_sync_privacy_v1 ON public.outings;

ALTER TYPE public.attendance_status ADD VALUE IF NOT EXISTS 'invited';

ALTER TABLE public.outings ADD COLUMN IF NOT EXISTS create_request_id text;
CREATE UNIQUE INDEX IF NOT EXISTS outings_host_request_idx ON public.outings(host_id,create_request_id)
  WHERE create_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_outing_v1(
  p_title text, p_activity text, p_group_name text, p_location text, p_details text,
  p_start_time timestamptz, p_capacity integer, p_private boolean, p_join_mode text,
  p_people uuid[], p_groups bigint[], p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  created_group bigint;
  created_conversation bigint;
  created_outing bigint;
  invitees uuid[];
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF length(coalesce(p_request_id,'')) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid request ID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(caller::text || ':' || p_request_id,0));
  SELECT id,group_id INTO created_outing,created_group FROM public.outings
    WHERE host_id=caller AND create_request_id=p_request_id;
  IF FOUND THEN RETURN jsonb_build_object('outing_id',created_outing,'group_id',created_group,'invited_count',
    (SELECT count(*) FROM public.user_notifications n WHERE n.outing_id=created_outing AND n.type='system' AND n.actor_user_id=caller));
  END IF;
  IF p_start_time IS NULL OR p_start_time <= now()
    OR p_capacity IS NULL OR p_capacity NOT BETWEEN 2 AND 1000
    OR length(trim(coalesce(p_title, ''))) NOT BETWEEN 5 AND 100
    OR trim(coalesce(p_location, '')) = '' OR trim(coalesce(p_group_name, '')) = ''
    OR p_private IS NULL OR p_join_mode IS NULL OR p_join_mode NOT IN ('instant', 'host_review')
  THEN RAISE EXCEPTION 'Invalid outing details'; END IF;

  -- Expand only groups the caller belongs to and omit the host from invitations.
  SELECT ARRAY(
    SELECT uid FROM (
      SELECT unnest(p_people) AS uid
      UNION
      SELECT member.user_id FROM public.group_members member
      JOIN public.group_members own ON own.group_id = member.group_id AND own.user_id = caller
      WHERE member.group_id = ANY(p_groups)
    ) candidates WHERE uid IS NOT NULL AND uid <> caller
  ) INTO invitees;
  IF p_private AND cardinality(invitees) = 0 THEN
    RAISE EXCEPTION 'Private outings need at least one invitee';
  END IF;
  INSERT INTO public.groups(name, activity_id, description, host_id, is_private)
    VALUES (trim(p_group_name), p_activity, p_details, caller, p_private) RETURNING id INTO created_group;
  INSERT INTO public.group_members(group_id, user_id, role) VALUES (created_group, caller, 'admin');
  INSERT INTO public.conversations(type,group_id) VALUES ('group',created_group) RETURNING id INTO created_conversation;
  INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES (created_conversation,caller);
  INSERT INTO public.outings(title, description, activity_id, group_id, host_id, start_time,
    max_attendees, join_mode, is_private, location_name, status, create_request_id)
    VALUES (trim(p_title), p_details, p_activity, created_group, caller, p_start_time,
      p_capacity, p_join_mode, p_private, trim(p_location), 'upcoming', p_request_id) RETURNING id INTO created_outing;
  INSERT INTO public.outing_attendees(outing_id, user_id, status) VALUES (created_outing, caller, 'going');
  INSERT INTO public.outing_attendees(outing_id, user_id, status)
    SELECT created_outing, uid, 'invited' FROM unnest(invitees) AS uid;
  INSERT INTO public.user_notifications(recipient_user_id, actor_user_id, type, outing_id, message)
    SELECT uid, caller, 'system', created_outing, 'You are invited to ' || p_title FROM unnest(invitees) AS uid;
  RETURN jsonb_build_object('outing_id', created_outing, 'group_id', created_group, 'invited_count', cardinality(invitees));
END;
$$;
REVOKE ALL ON FUNCTION public.create_outing_v1(text,text,text,text,text,timestamptz,integer,boolean,text,uuid[],bigint[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_outing_v1(text,text,text,text,text,timestamptz,integer,boolean,text,uuid[],bigint[],text) TO authenticated;
-- Older clients use direct self-RSVP writes. Apply the same capacity lock and
-- admission rules there. Only the host RPC can grant or approve an invitation.
CREATE OR REPLACE FUNCTION public.can_write_own_attendance_v1(p_outing bigint, p_member uuid, p_status public.attendance_status)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  event public.outings%ROWTYPE;
  previous public.attendance_status;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_member THEN RETURN false; END IF;
  SELECT * INTO event FROM public.outings WHERE id = p_outing FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT status INTO previous FROM public.outing_attendees WHERE outing_id = p_outing AND user_id = p_member;
  IF p_status = previous THEN RETURN true; END IF;
  IF p_status = 'cancelled' THEN RETURN previous IS NOT NULL; END IF;
  IF p_status IN ('attended','missed') THEN RETURN previous = 'going' AND event.start_time <= now(); END IF;
  IF event.status <> 'upcoming' OR event.start_time <= now() THEN RETURN false; END IF;
  IF p_status = 'pending' THEN RETURN NOT event.is_private AND event.join_mode = 'host_review'; END IF;
  IF p_status <> 'going' OR (event.host_id IS DISTINCT FROM p_member AND previous IS DISTINCT FROM 'invited'
      AND (event.is_private OR event.join_mode <> 'instant')) THEN RETURN false; END IF;
  RETURN event.max_attendees IS NULL OR event.max_attendees > (
    SELECT count(*) FROM public.outing_attendees WHERE outing_id = p_outing AND status IN ('going','attended')
  );
END;
$$;
REVOKE ALL ON FUNCTION public.can_write_own_attendance_v1(bigint,uuid,public.attendance_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_write_own_attendance_v1(bigint,uuid,public.attendance_status) TO authenticated;
DROP POLICY IF EXISTS "Users can RSVP for themselves." ON public.outing_attendees;
CREATE POLICY "Users can RSVP for themselves." ON public.outing_attendees FOR INSERT TO authenticated
  WITH CHECK (public.can_write_own_attendance_v1(outing_id,user_id,status));
DROP POLICY IF EXISTS "Users can update own attendance." ON public.outing_attendees;
CREATE POLICY "Users can update own attendance." ON public.outing_attendees FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (public.can_write_own_attendance_v1(outing_id,user_id,status));

CREATE OR REPLACE FUNCTION public.change_outing_attendance_v1(
  p_outing bigint, p_member uuid DEFAULT NULL, p_approve boolean DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  member_uid uuid := coalesce(p_member, caller);
  event public.outings%ROWTYPE;
  previous public.attendance_status;
  next_status public.attendance_status;
BEGIN
  IF caller IS NULL THEN RETURN 'blocked'; END IF;
  SELECT * INTO event FROM public.outings WHERE id = p_outing FOR UPDATE;
  IF NOT FOUND OR event.status <> 'upcoming' OR event.start_time <= now() THEN RETURN 'blocked'; END IF;
  SELECT status INTO previous FROM public.outing_attendees WHERE outing_id = p_outing AND user_id = member_uid;
  IF p_member IS NOT NULL THEN
    IF caller IS DISTINCT FROM event.host_id OR p_approve IS NULL THEN RETURN 'blocked'; END IF;
    IF previous IS DISTINCT FROM 'pending' THEN RETURN 'not_pending'; END IF;
    IF NOT p_approve THEN
      DELETE FROM public.outing_attendees WHERE outing_id = p_outing AND user_id = member_uid;
      INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,outing_id,message)
        VALUES (member_uid,caller,'outing_declined',p_outing,'Your request to join ' || event.title || ' was declined.');
      RETURN 'declined';
    END IF;
  ELSE
    IF previous = 'going' THEN RETURN 'already'; END IF;
    IF previous = 'pending' THEN RETURN 'pending'; END IF;
    IF event.is_private AND previous IS DISTINCT FROM 'invited' AND caller IS DISTINCT FROM event.host_id THEN RETURN 'blocked'; END IF;
  END IF;
  IF (SELECT count(*) FROM public.outing_attendees WHERE outing_id = p_outing AND status IN ('going','attended')) >= event.max_attendees THEN
    RETURN 'full';
  END IF;
  next_status := CASE WHEN p_member IS NULL AND event.join_mode = 'host_review'
    AND previous IS DISTINCT FROM 'invited' AND caller IS DISTINCT FROM event.host_id
    THEN 'pending'::public.attendance_status ELSE 'going'::public.attendance_status END;
  INSERT INTO public.outing_attendees(outing_id,user_id,status) VALUES (p_outing,member_uid,next_status)
    ON CONFLICT (outing_id,user_id) DO UPDATE SET status = EXCLUDED.status;
  IF next_status = 'going' AND event.group_id IS NOT NULL THEN
    INSERT INTO public.group_members(group_id,user_id,role) VALUES (event.group_id,member_uid,'member')
      ON CONFLICT (group_id,user_id) DO NOTHING;
    INSERT INTO public.conversation_participants(conversation_id,user_id)
      SELECT id,member_uid FROM public.conversations WHERE group_id = event.group_id AND type = 'group'
      ON CONFLICT (conversation_id,user_id) DO NOTHING;
  END IF;
  IF p_member IS NOT NULL THEN
    INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,outing_id,message)
      VALUES (member_uid,caller,'outing_approved',p_outing,'Your request to join ' || event.title || ' was approved.');
  END IF;
  RETURN CASE WHEN next_status = 'going' THEN 'confirmed' ELSE 'pending' END;
END;
$$;
REVOKE ALL ON FUNCTION public.change_outing_attendance_v1(bigint,uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_outing_attendance_v1(bigint,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_outing_requests_v1(p_outing bigint)
RETURNS TABLE (user_id uuid, display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT a.user_id, coalesce(nullif(p.name,''),nullif(p.username,''),'Member') FROM public.outing_attendees a
 JOIN public.outings o ON o.id = a.outing_id AND o.host_id = auth.uid()
 JOIN public.profiles p ON p.id = a.user_id
 WHERE a.outing_id = p_outing AND a.status = 'pending' ORDER BY p.name, a.user_id;
$$;
REVOKE ALL ON FUNCTION public.get_outing_requests_v1(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_outing_requests_v1(bigint) TO authenticated;

DROP TRIGGER IF EXISTS outing_attendees_notify_v1 ON public.outing_attendees;
CREATE TRIGGER outing_attendees_notify_v1 AFTER INSERT OR UPDATE OF status ON public.outing_attendees
FOR EACH ROW WHEN (NEW.status::text <> 'invited') EXECUTE FUNCTION public.notify_outing_attendance_v1();
CREATE OR REPLACE FUNCTION public.edit_outing_v1(p_outing bigint, p_title text, p_start_time timestamptz,
 p_location text, p_details text, p_capacity integer, p_private boolean, p_join_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  event public.outings%ROWTYPE;
BEGIN
  SELECT * INTO event FROM public.outings WHERE id = p_outing AND host_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the host can edit this outing'; END IF;
  IF p_capacity IS NULL OR p_capacity NOT BETWEEN 2 AND 1000 OR p_start_time IS NULL OR p_start_time <= now()
     OR length(trim(coalesce(p_title,''))) NOT BETWEEN 5 AND 100 OR trim(coalesce(p_location,'')) = ''
     OR p_join_mode IS NULL OR p_join_mode NOT IN ('instant','host_review') OR p_private IS NULL
  THEN RAISE EXCEPTION 'Invalid outing details'; END IF;
  IF p_capacity < (SELECT count(*) FROM public.outing_attendees WHERE outing_id = p_outing AND status IN ('going','attended'))
  THEN RAISE EXCEPTION 'Capacity must cover all attendees'; END IF;
  UPDATE public.outings SET title=trim(p_title), start_time=p_start_time, location_name=trim(p_location),
    description=trim(p_details), max_attendees=p_capacity, is_private=p_private, join_mode=p_join_mode
    WHERE id=p_outing;
  UPDATE public.groups SET is_private=p_private, description=trim(p_details)
    WHERE id=event.group_id AND host_id=auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.edit_outing_v1(bigint,text,timestamptz,text,text,integer,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_outing_v1(bigint,text,timestamptz,text,text,integer,boolean,text) TO authenticated;
