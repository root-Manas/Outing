-- Message edits, deletions and reactions all use checked RPCs. There is no app
-- table-update caller; direct mutation could change a message's conversation.
REVOKE UPDATE ON TABLE public.messages FROM PUBLIC, anon, authenticated;

-- Legacy clients observe the same participant checks as current ones.
CREATE OR REPLACE FUNCTION public.set_my_chat_reaction_v1(p_message_id bigint,p_emoji text,p_active boolean)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT public.set_my_chat_reaction_v3(p_message_id,p_emoji,p_active);
$$;
CREATE OR REPLACE FUNCTION public.delete_my_chat_message_v1(p_message_id bigint)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT public.delete_my_chat_message_v3(p_message_id);
$$;
-- Each operation addresses only the caller's rows. Existing table policies
-- already grant the operations needed by these app and compatibility RPCs.
ALTER FUNCTION public.get_my_private_profile_v1() SECURITY INVOKER;
ALTER FUNCTION public.set_my_location(float8,float8,text) SECURITY INVOKER;
ALTER FUNCTION public.touch_my_last_seen_v1() SECURITY INVOKER;
ALTER FUNCTION public.upsert_my_device_v1(text,text,text,text) SECURITY INVOKER;

-- Hosted group creation and approved invitations use their authorized RPCs.
-- Direct membership inserts support public self-joining and host registration.
CREATE FUNCTION outing_access_private.can_join_group(p_group bigint,p_role public.group_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT FROM public.groups g WHERE g.id=p_group AND (
    g.host_id=(SELECT auth.uid()) OR (g.is_private IS FALSE AND p_role='member' AND NOT EXISTS (
      SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN
        (((SELECT auth.uid()),g.host_id),(g.host_id,(SELECT auth.uid())))))
  ));
$$;
REVOKE ALL ON FUNCTION outing_access_private.can_join_group(bigint,public.group_role) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION outing_access_private.can_join_group(bigint,public.group_role) TO authenticated;
ALTER POLICY "Users can add own group membership." ON public.group_members TO authenticated
  WITH CHECK (user_id=(SELECT auth.uid()) AND outing_access_private.can_join_group(group_id,role));

CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation_v2(p_target_user_id uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_conversation_id BIGINT;
  v_lock_a INTEGER;
  v_lock_b INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'target_required';
  END IF;
  IF p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'target_cannot_be_self';
  END IF;

  IF EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN
    ((v_uid,p_target_user_id),(p_target_user_id,v_uid))) THEN
    RAISE EXCEPTION 'Direct messages unavailable' USING ERRCODE='42501';
  END IF;

  -- lock pair deterministically to avoid duplicate direct conversations
  v_lock_a := LEAST(hashtext(v_uid::text), hashtext(p_target_user_id::text));
  v_lock_b := GREATEST(hashtext(v_uid::text), hashtext(p_target_user_id::text));
  PERFORM pg_advisory_xact_lock(v_lock_a, v_lock_b);

  SELECT c.id
  INTO v_conversation_id
  FROM public.conversations c
  JOIN public.conversation_participants cp_me
    ON cp_me.conversation_id = c.id
   AND cp_me.user_id = v_uid
  JOIN public.conversation_participants cp_target
    ON cp_target.conversation_id = c.id
   AND cp_target.user_id = p_target_user_id
  WHERE c.type = 'direct'
  ORDER BY c.id
  LIMIT 1;

  IF v_conversation_id IS NULL THEN
    INSERT INTO public.conversations(type)
    VALUES ('direct')
    RETURNING id INTO v_conversation_id;

    INSERT INTO public.conversation_participants(conversation_id, user_id)
    VALUES
      (v_conversation_id, v_uid),
      (v_conversation_id, p_target_user_id)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
  END IF;

  RETURN v_conversation_id;
END;
$function$;

CREATE OR REPLACE FUNCTION outing_chat_private.edit_my_chat_message_v1(p_message_id bigint, p_text text)
 RETURNS TABLE(id bigint, conversation_id bigint, sender_id uuid, text text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF COALESCE(length(trim(p_text)), 0) = 0 THEN
    RAISE EXCEPTION 'message_text_required';
  END IF;

  RETURN QUERY
  UPDATE public.messages m
  SET
    text = trim(p_text),
    is_edited = true
  WHERE
    m.id = p_message_id
    AND m.sender_id = v_uid
    AND EXISTS (SELECT FROM public.conversation_participants cp WHERE cp.conversation_id=m.conversation_id AND cp.user_id=v_uid)
    AND COALESCE(m.is_deleted, false) = false
  RETURNING m.id, m.conversation_id, m.sender_id, m.text, m.created_at;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_group_conversation_v1(p_name text, p_member_user_ids uuid[])
 RETURNS TABLE(group_id bigint, conversation_id bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_group_id BIGINT;
  v_conversation_id BIGINT;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  v_name := NULLIF(trim(COALESCE(p_name, '')), '');
  IF v_name IS NULL THEN
    v_name := 'New Group Chat';
  END IF;

  IF char_length(v_name) > 60 THEN
    RAISE EXCEPTION 'Invalid group name' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM unnest(p_member_user_ids) AS m(id) WHERE m.id <> v_uid) THEN
    RAISE EXCEPTION 'Select at least one member' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_member_user_ids) AS m(id)
    LEFT JOIN public.profiles p ON p.id=m.id
    WHERE m.id IS NOT NULL AND m.id<>v_uid AND (p.id IS NULL OR NOT public.profile_visible_to_me_v1(m.id))) THEN
    RAISE EXCEPTION 'A selected member is unavailable' USING ERRCODE='42501';
  END IF;

  INSERT INTO public.groups(name, host_id, is_private)
  VALUES (v_name, v_uid, true)
  RETURNING id INTO v_group_id;

  INSERT INTO public.group_members(group_id, user_id, role)
  VALUES (v_group_id, v_uid, 'admin')
  ON CONFLICT ON CONSTRAINT group_members_pkey DO NOTHING;

  INSERT INTO public.group_members(group_id,user_id,role)
    SELECT v_group_id,m.id,'member' FROM unnest(p_member_user_ids) AS m(id)
    WHERE m.id IS NOT NULL AND m.id <> v_uid
    ON CONFLICT ON CONSTRAINT group_members_pkey DO NOTHING;

  SELECT c.id
  INTO v_conversation_id
  FROM public.conversations c
  WHERE c.type = 'group'
    AND c.group_id = v_group_id
  LIMIT 1;

  IF v_conversation_id IS NULL THEN
    INSERT INTO public.conversations(type, group_id)
    VALUES ('group', v_group_id)
    RETURNING id INTO v_conversation_id;
  END IF;

  INSERT INTO public.conversation_participants(conversation_id, user_id)
  SELECT v_conversation_id, gm.user_id
  FROM public.group_members gm
  WHERE gm.group_id = v_group_id
  ON CONFLICT ON CONSTRAINT conversation_participants_pkey DO NOTHING;

  RETURN QUERY SELECT v_group_id, v_conversation_id;
END;
$function$;
NOTIFY pgrst,'reload schema';
