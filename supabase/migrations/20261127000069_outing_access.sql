-- A row trigger covers both create RPC versions, direct writes and the edit RPC.
-- Previously created private outings retain their existing visibility and invitations.
CREATE FUNCTION outing_access_private.guard_private_outing() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.create_request_id IS NOT NULL AND current_user IN ('authenticated','anon') THEN
    RAISE EXCEPTION 'Create outings with the outing editor.' USING ERRCODE='42501';
  END IF;
  IF TG_OP='UPDATE' AND (NEW.create_request_id IS DISTINCT FROM OLD.create_request_id OR
      (OLD.create_request_id IS NOT NULL AND (NEW.group_id,NEW.host_id) IS DISTINCT FROM (OLD.group_id,OLD.host_id)
       AND NEW.group_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'The outing group and host are fixed.' USING ERRCODE='22023';
  END IF;
  IF NEW.group_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.group_id IS DISTINCT FROM OLD.group_id)
    AND NOT EXISTS (SELECT FROM public.groups g WHERE g.id=NEW.group_id AND g.host_id=NEW.host_id) THEN
    RAISE EXCEPTION 'The host must own the outing group.' USING ERRCODE='42501';
  END IF;
  IF NEW.is_private AND (TG_OP = 'INSERT' OR OLD.is_private IS NOT TRUE) THEN
    RAISE EXCEPTION 'Private outings are coming soon.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION outing_access_private.guard_private_outing() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_private_outing BEFORE INSERT OR UPDATE OF is_private,create_request_id,host_id,group_id ON public.outings
  FOR EACH ROW EXECUTE FUNCTION outing_access_private.guard_private_outing();

CREATE OR REPLACE FUNCTION outing_access_private.can_write_own_attendance_v1(p_outing bigint, p_member uuid, p_status public.attendance_status)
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
  IF event.host_id=p_member AND p_status NOT IN ('going','attended','missed') THEN RETURN false; END IF;
  IF p_status = 'cancelled' THEN RETURN previous IS NOT NULL AND event.status='upcoming' AND event.start_time > now(); END IF;
  IF NOT outing_access_private.outing_host_available(event.host_id) THEN RETURN false; END IF;
  IF p_status = previous THEN RETURN true; END IF;
  IF p_status IN ('attended','missed') THEN RETURN previous = 'going' AND event.start_time <= now(); END IF;
  IF event.status <> 'upcoming' OR event.start_time <= now() THEN RETURN false; END IF;
  IF p_status = 'pending' THEN RETURN NOT event.is_private AND event.join_mode = 'host_review'
    AND previous IS DISTINCT FROM 'going' AND (event.max_attendees IS NULL OR event.max_attendees >
      (SELECT count(*) FROM public.outing_attendees WHERE outing_id=p_outing AND status IN ('going','attended'))); END IF;
  IF p_status <> 'going' OR (event.host_id IS DISTINCT FROM p_member AND previous IS DISTINCT FROM 'invited'
      AND (event.is_private OR event.join_mode <> 'instant')) THEN RETURN false; END IF;
  RETURN event.max_attendees IS NULL OR event.max_attendees > (
    SELECT count(*) FROM public.outing_attendees WHERE outing_id = p_outing AND status IN ('going','attended')
  );
END;
$$;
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
  IF EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
    IN ((member_uid,event.host_id),(event.host_id,member_uid))) THEN RETURN 'blocked'; END IF;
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
    IF previous = 'pending' AND event.join_mode='host_review' THEN RETURN 'pending'; END IF;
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
  IF next_status = 'going' AND event.create_request_id IS NULL AND EXISTS (
    SELECT FROM public.groups WHERE id=event.group_id AND host_id=event.host_id
  ) THEN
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

-- The create RPC inserts an outing, its own group and its original group
-- conversation in one transaction. Match all three before changing membership.
CREATE VIEW outing_access_private.managed_outing_groups AS
SELECT o.id outing_id,o.group_id,o.host_id,c.id conversation_id
FROM public.outings o
JOIN public.groups g ON g.id=o.group_id AND g.host_id=o.host_id AND g.created_at=o.created_at
JOIN public.conversations c ON c.group_id=g.id AND c.type='group' AND c.created_at=g.created_at
WHERE o.create_request_id IS NOT NULL
  AND NOT EXISTS (SELECT FROM public.outings other WHERE other.group_id=g.id AND other.id<>o.id)
  AND NOT EXISTS (SELECT FROM public.conversations other WHERE other.group_id=g.id AND other.type='group' AND other.id<>c.id);
REVOKE ALL ON outing_access_private.managed_outing_groups FROM PUBLIC,anon,authenticated;

-- create_outing creates a group exclusively for this event. Derive its guest
-- list from confirmed seats, including older clients that write attendance directly.
CREATE FUNCTION outing_access_private.sync_outing_group_seat() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  event outing_access_private.managed_outing_groups%ROWTYPE;
  guest uuid;
  was_member boolean := false;
  is_member boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN was_member := OLD.status IN ('going','attended','missed'); END IF;
  IF TG_OP <> 'DELETE' THEN is_member := NEW.status IN ('going','attended','missed'); END IF;
  IF was_member = is_member THEN RETURN NULL; END IF;
  guest := coalesce(NEW.user_id,OLD.user_id);
  SELECT * INTO event FROM outing_access_private.managed_outing_groups WHERE outing_id=coalesce(NEW.outing_id,OLD.outing_id);
  IF NOT FOUND OR guest=event.host_id THEN RETURN NULL; END IF;
  IF is_member THEN
    INSERT INTO public.group_members(group_id,user_id,role) VALUES(event.group_id,guest,'member')
      ON CONFLICT(group_id,user_id) DO NOTHING;
    INSERT INTO public.conversation_participants(conversation_id,user_id) VALUES(event.conversation_id,guest)
      ON CONFLICT(conversation_id,user_id) DO NOTHING;
  ELSIF NOT EXISTS (SELECT FROM public.group_members WHERE group_id=event.group_id AND user_id=guest AND role='admin') THEN
    DELETE FROM public.conversation_participants WHERE conversation_id=event.conversation_id AND user_id=guest;
    DELETE FROM public.group_members WHERE group_id=event.group_id AND user_id=guest;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION outing_access_private.sync_outing_group_seat() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sync_outing_group_seat AFTER INSERT OR UPDATE OF status OR DELETE ON public.outing_attendees
  FOR EACH ROW EXECUTE FUNCTION outing_access_private.sync_outing_group_seat();

CREATE OR REPLACE FUNCTION outing_access_private.can_join_group(p_group bigint,p_role public.group_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT FROM public.groups g WHERE g.id=p_group AND (
    g.host_id=(SELECT auth.uid()) OR (g.is_private IS FALSE AND p_role='member'
      AND outing_access_private.outing_host_available(g.host_id)
      AND NOT EXISTS (SELECT FROM outing_access_private.managed_outing_groups o WHERE o.group_id=g.id))
  ));
$$;

-- Outing SELECT policies already read attendance. Keep this ownership lookup
-- outside those policies to avoid a recursive attendance -> outing -> attendance scan.
CREATE FUNCTION outing_access_private.can_leave_outing(p_outing bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT FROM public.outings WHERE id=p_outing AND host_id<>(SELECT auth.uid())
    AND status='upcoming' AND start_time>now());
$$;
REVOKE ALL ON FUNCTION outing_access_private.can_leave_outing(bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION outing_access_private.can_leave_outing(bigint) TO authenticated;
ALTER POLICY "Users can leave own attendance." ON public.outing_attendees TO authenticated
  USING (user_id=(SELECT auth.uid()) AND outing_access_private.can_leave_outing(outing_id));
-- Legacy upserts include both key columns even on a conflict. Permit those
-- assignments while preventing an attendance row moving between people or events.
CREATE FUNCTION outing_access_private.keep_attendance_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF (NEW.outing_id,NEW.user_id) IS DISTINCT FROM (OLD.outing_id,OLD.user_id) THEN
    RAISE EXCEPTION 'An attendance record cannot be moved.' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION outing_access_private.keep_attendance_identity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER keep_attendance_identity BEFORE UPDATE OF outing_id,user_id ON public.outing_attendees
  FOR EACH ROW EXECUTE FUNCTION outing_access_private.keep_attendance_identity();

CREATE FUNCTION public.leave_outing_v1(p_outing bigint) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  caller uuid := auth.uid();
  event public.outings%ROWTYPE;
BEGIN
  SELECT * INTO event FROM public.outings WHERE id=p_outing FOR UPDATE;
  IF caller IS NULL OR NOT FOUND OR caller=event.host_id OR event.status<>'upcoming' OR event.start_time<=now()
    THEN RETURN 'blocked'; END IF;
  DELETE FROM public.outing_attendees WHERE outing_id=p_outing AND user_id=caller AND status IN ('going','pending','invited');
  IF NOT FOUND THEN
    IF event.is_private OR NOT outing_access_private.outing_host_available(event.host_id) THEN RETURN 'blocked'; END IF;
    RETURN 'not_joined';
  END IF;
  RETURN 'left';
END;
$$;
REVOKE ALL ON FUNCTION public.leave_outing_v1(bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.leave_outing_v1(bigint) TO authenticated;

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
    ) candidates JOIN public.profiles profile ON profile.id=candidates.uid
    WHERE uid <> caller AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
      IN ((caller,uid),(uid,caller)))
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

CREATE OR REPLACE FUNCTION public.get_outing_requests_v1(p_outing bigint)
RETURNS TABLE (user_id uuid, display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT a.user_id, coalesce(nullif(p.name,''),nullif(p.username,''),'Member') FROM public.outing_attendees a
 JOIN public.outings o ON o.id = a.outing_id AND o.host_id = auth.uid()
 JOIN public.profiles p ON p.id = a.user_id
 WHERE a.outing_id = p_outing AND a.status = 'pending' AND NOT EXISTS (
   SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN ((a.user_id,o.host_id),(o.host_id,a.user_id)))
 ORDER BY p.name, a.user_id;
$$;
CREATE FUNCTION public.get_group_outing_v1(p_group bigint) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT outing_id FROM outing_access_private.managed_outing_groups
    WHERE group_id=p_group AND public.can_open_shared_outing_v1(outing_id);
$$;
REVOKE ALL ON FUNCTION public.get_group_outing_v1(bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_group_outing_v1(bigint) TO authenticated;

-- A single transaction returns the committed seat decision and count; retries
-- never require the device to infer a count by adding or subtracting a seat.
CREATE FUNCTION public.set_my_outing_attendance_v2(p_outing bigint,p_leave boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  decision text;
  seats bigint;
BEGIN
  IF p_leave THEN decision := public.leave_outing_v1(p_outing);
  ELSE decision := public.change_outing_attendance_v1(p_outing); END IF;
  IF decision <> 'blocked' THEN
    SELECT attendance_count INTO seats FROM public.get_outing_occupancy_v1(ARRAY[p_outing]);
  END IF;
  RETURN jsonb_build_object('decision',decision,'seats',seats);
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_outing_attendance_v2(bigint,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_my_outing_attendance_v2(bigint,boolean) TO authenticated;

