ALTER TABLE public.outings
  ADD COLUMN IF NOT EXISTS end_time timestamptz,
  ADD COLUMN IF NOT EXISTS join_closes_at timestamptz;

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
  IF p_member IS NULL AND event.join_closes_at IS NOT NULL AND event.join_closes_at <= now() THEN
    RETURN 'blocked';
  END IF;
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

CREATE OR REPLACE FUNCTION public.set_outing_schedule_options_v1(
  p_outing bigint,
  p_end_time timestamptz DEFAULT NULL,
  p_join_closes_at timestamptz DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  event_start timestamptz;
  event_host uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT host_id, start_time INTO event_host, event_start FROM public.outings WHERE id = p_outing;
  IF NOT FOUND THEN RAISE EXCEPTION 'Outing not found'; END IF;
  IF event_host IS DISTINCT FROM caller THEN RAISE EXCEPTION 'Only the host can update schedule options'; END IF;
  IF p_end_time IS NOT NULL AND p_end_time < event_start THEN
    RAISE EXCEPTION 'End time must be on or after start time' USING ERRCODE = '22023';
  END IF;
  IF p_join_closes_at IS NOT NULL AND p_join_closes_at > event_start THEN
    RAISE EXCEPTION 'Join cutoff must be on or before start time' USING ERRCODE = '22023';
  END IF;
  UPDATE public.outings
    SET end_time = p_end_time,
        join_closes_at = p_join_closes_at
  WHERE id = p_outing;
END;
$$;

REVOKE ALL ON FUNCTION public.set_outing_schedule_options_v1(bigint, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_outing_schedule_options_v1(bigint, timestamptz, timestamptz) TO authenticated;
