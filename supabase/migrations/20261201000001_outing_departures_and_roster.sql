CREATE TABLE outing_access_private.departures (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  outing_id bigint REFERENCES public.outings(id) ON DELETE CASCADE NOT NULL,
  member_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE outing_access_private.departures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON outing_access_private.departures FROM PUBLIC,anon,authenticated;
REVOKE ALL ON SEQUENCE outing_access_private.departures_id_seq FROM PUBLIC,anon,authenticated;

CREATE POLICY require_departure_rpc_for_joined_delete ON public.outing_attendees
  AS RESTRICTIVE FOR DELETE TO authenticated USING (status NOT IN ('going','attended'));
CREATE POLICY require_departure_rpc_for_joined_update ON public.outing_attendees
  AS RESTRICTIVE FOR UPDATE TO authenticated USING (status NOT IN ('going','attended'));

ALTER FUNCTION public.leave_outing_v1(bigint) SET SCHEMA outing_access_private;
REVOKE ALL ON FUNCTION outing_access_private.leave_outing_v1(bigint) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION outing_access_private.depart(p_outing bigint,p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  member uuid := auth.uid();
  seat public.attendance_status;
  result text;
BEGIN
  IF member IS NULL THEN RETURN 'blocked'; END IF;
  PERFORM FROM public.outings WHERE id=p_outing AND host_id<>member AND status='upcoming' AND start_time>now() FOR UPDATE;
  IF NOT FOUND THEN RETURN 'blocked'; END IF;
  p_reason := regexp_replace(p_reason,'^[[:space:]]+|[[:space:]]+$','','g');
  SELECT status INTO seat FROM public.outing_attendees WHERE outing_id=p_outing AND user_id=member FOR UPDATE;
  IF seat='going' AND (p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 500) THEN
    RAISE EXCEPTION 'Enter a reason to leave (up to 500 characters).' USING ERRCODE='22023';
  END IF;
  result := outing_access_private.leave_outing_v1(p_outing);
  IF result='left' AND seat='going' THEN
    INSERT INTO outing_access_private.departures(outing_id,member_id,reason) VALUES(p_outing,member,btrim(p_reason));
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION outing_access_private.depart(bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION outing_access_private.depart(bigint,text) TO authenticated;

CREATE FUNCTION public.leave_outing_v1(p_outing bigint) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT outing_access_private.depart(p_outing,NULL);
$$;
CREATE FUNCTION public.leave_outing_with_reason_v1(p_outing bigint,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE decision text; seats bigint;
BEGIN
  decision := outing_access_private.depart(p_outing,p_reason);
  IF decision<>'blocked' THEN SELECT attendance_count INTO seats FROM public.get_outing_occupancy_v1(ARRAY[p_outing]); END IF;
  RETURN jsonb_build_object('decision',decision,'seats',seats);
END $$;

CREATE FUNCTION outing_access_private.can_read_roster(p_outing bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT FROM public.outings o WHERE o.id=p_outing AND (
    o.host_id=(SELECT auth.uid()) OR (outing_access_private.outing_host_available(o.host_id) AND EXISTS (
      SELECT FROM public.outing_attendees a WHERE a.outing_id=o.id AND a.user_id=(SELECT auth.uid()) AND a.status IN ('going','attended')))));
$$;
REVOKE ALL ON FUNCTION outing_access_private.can_read_roster(bigint) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION outing_access_private.roster(p_outing bigint,p_after uuid)
RETURNS TABLE(user_id uuid, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT p.id, coalesce(nullif(p.name,''),nullif(p.username,''),'Member'), p.avatar_url
  FROM public.outing_attendees a JOIN public.profiles p ON p.id=a.user_id
  WHERE (SELECT outing_access_private.can_read_roster(p_outing)) AND a.outing_id=p_outing
    AND a.status IN ('going','attended') AND (p_after IS NULL OR p.id>p_after)
    AND NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
      IN ((p.id,(SELECT auth.uid())),((SELECT auth.uid()),p.id)))
  ORDER BY p.id LIMIT 40;
$$;
CREATE FUNCTION public.get_outing_roster_v1(p_outing bigint,p_after uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM outing_access_private.roster(p_outing,p_after) $$;
REVOKE ALL ON FUNCTION outing_access_private.roster(bigint,uuid),public.get_outing_roster_v1(bigint,uuid),
  public.leave_outing_v1(bigint),public.leave_outing_with_reason_v1(bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION outing_access_private.roster(bigint,uuid),public.get_outing_roster_v1(bigint,uuid),
  public.leave_outing_v1(bigint),public.leave_outing_with_reason_v1(bigint,text) TO authenticated;

CREATE FUNCTION outing_access_private.can_read_outing_chat_roster(p_chat bigint,p_member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT NOT EXISTS (SELECT FROM outing_access_private.managed_outing_groups m WHERE m.conversation_id=p_chat
    AND (NOT outing_access_private.can_read_roster(m.outing_id)
      OR EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
        IN ((p_member,(SELECT auth.uid())),((SELECT auth.uid()),p_member)))));
$$;
REVOKE ALL ON FUNCTION outing_access_private.can_read_outing_chat_roster(bigint,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION outing_access_private.can_read_outing_chat_roster(bigint,uuid) TO authenticated;
CREATE POLICY outing_chat_roster_visibility ON public.conversation_participants
  AS RESTRICTIVE FOR SELECT TO authenticated USING (outing_access_private.can_read_outing_chat_roster(conversation_id,user_id));

CREATE OR REPLACE FUNCTION public.get_my_chat_participants_v1(p_conversation_ids bigint[])
RETURNS TABLE(conversation_id bigint,user_id uuid,display_name text,group_name text,group_description text,group_photo_id bigint,group_owner boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT cp.conversation_id,cp.user_id,
    CASE WHEN public.profile_visible_to_me_v1(cp.user_id) THEN
      coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.name,''),p.username) END,
    g.name,g.description,f.photo_id,g.host_id=cp.user_id
  FROM public.conversation_participants own
  JOIN public.conversation_participants cp ON cp.conversation_id=own.conversation_id
  JOIN public.conversations c ON c.id=own.conversation_id
  LEFT JOIN public.groups g ON g.id=c.group_id
  LEFT JOIN outing_chat_private.group_photos f ON f.conversation_id=c.id
  LEFT JOIN public.profiles p ON p.id=cp.user_id
  WHERE own.user_id=(SELECT auth.uid()) AND own.conversation_id=ANY(p_conversation_ids)
    AND outing_access_private.can_read_outing_chat_roster(c.id,cp.user_id);
$$;
