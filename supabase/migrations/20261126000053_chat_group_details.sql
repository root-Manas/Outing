-- Qualify conflict targets because the RPC also has group_id/conversation_id output variables.
CREATE OR REPLACE FUNCTION public.create_group_conversation_v1(
  p_name TEXT,
  p_member_user_ids UUID[]
)
RETURNS TABLE (
  group_id BIGINT,
  conversation_id BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_group_id BIGINT;
  v_conversation_id BIGINT;
  v_name TEXT;
  v_member UUID;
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

  IF p_member_user_ids IS NOT NULL THEN
    FOREACH v_member IN ARRAY p_member_user_ids LOOP
      IF v_member IS NULL OR v_member = v_uid THEN
        CONTINUE;
      END IF;
      INSERT INTO public.group_members(group_id, user_id, role)
      VALUES (v_group_id, v_member, 'member')
      ON CONFLICT ON CONSTRAINT group_members_pkey DO NOTHING;
    END LOOP;
  END IF;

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
$$;

REVOKE ALL ON FUNCTION public.create_group_conversation_v1(text,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_group_conversation_v1(text,uuid[]) TO authenticated;

CREATE TABLE outing_chat_private.group_photos (
  conversation_id bigint PRIMARY KEY REFERENCES public.conversations(id) ON DELETE CASCADE,
  photo_id bigint NOT NULL CHECK (photo_id BETWEEN 1 AND 9007199254740991)
);
REVOKE ALL ON outing_chat_private.group_photos FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.can_read_group_photo_v1(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM outing_chat_private.group_photos f
    JOIN public.conversation_participants cp USING (conversation_id)
    WHERE cp.user_id = (SELECT auth.uid())
      AND cp.conversation_id = CASE WHEN p_name ~ '^[1-9][0-9]{0,15}/[1-9][0-9]{0,15}$' THEN split_part(p_name,'/',1)::bigint END
      AND f.photo_id::text = split_part(p_name,'/',2));
$$;
REVOKE ALL ON FUNCTION public.can_read_group_photo_v1(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_read_group_photo_v1(text) TO authenticated;
CREATE POLICY "Members can read their current group photo" ON storage.objects
FOR SELECT TO authenticated USING (bucket_id='chat-photos' AND public.can_read_group_photo_v1(name));

CREATE FUNCTION public.edit_my_chat_group_v1(p_conversation_id bigint,p_name text,p_description text,p_photo_id bigint DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_group bigint;
BEGIN
  SELECT g.id INTO v_group FROM public.groups g
    JOIN public.conversations c ON c.group_id=g.id AND c.type='group'
    JOIN public.conversation_participants cp ON cp.conversation_id=c.id AND cp.user_id=(SELECT auth.uid())
    WHERE c.id=p_conversation_id AND g.host_id=cp.user_id FOR UPDATE OF g;
  IF v_group IS NULL THEN RAISE EXCEPTION 'Only the group owner can edit this group' USING ERRCODE='42501'; END IF;
  IF p_name IS NULL OR char_length(trim(p_name)) NOT BETWEEN 1 AND 60 OR char_length(coalesce(p_description,'')) > 500 THEN
    RAISE EXCEPTION 'Invalid group name or description' USING ERRCODE='22023';
  END IF;
  IF p_photo_id IS NOT NULL THEN
    IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='chat-photos'
      AND name=p_conversation_id::text || '/' || p_photo_id::text AND nullif(owner_id,'') IS NULL
      AND user_metadata->>'outing_format'='jpeg-v1' AND user_metadata->>'outing_sender'=(SELECT auth.uid())::text) THEN
      RAISE EXCEPTION 'Group photo unavailable' USING ERRCODE='22023';
    END IF;
    INSERT INTO outing_chat_private.group_photos(conversation_id,photo_id) VALUES(p_conversation_id,p_photo_id)
    ON CONFLICT(conversation_id) DO UPDATE SET photo_id=EXCLUDED.photo_id;
  END IF;
  UPDATE public.groups SET name=trim(p_name), description=nullif(trim(p_description),'') WHERE id=v_group;
END;
$$;
REVOKE ALL ON FUNCTION public.edit_my_chat_group_v1(bigint,text,text,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edit_my_chat_group_v1(bigint,text,text,bigint) TO authenticated;

DROP FUNCTION public.get_my_chat_participants_v1(bigint[]);
CREATE FUNCTION public.get_my_chat_participants_v1(p_conversation_ids bigint[])
RETURNS TABLE(conversation_id bigint,user_id uuid,display_name text,group_name text,group_description text,group_photo_id bigint,group_owner boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT cp.conversation_id,cp.user_id,
    CASE WHEN public.profile_visible_to_me_v1(cp.user_id) THEN
      COALESCE(NULLIF(trim(concat_ws(' ',p.first_name,p.last_name)),''),NULLIF(p.name,''),p.username) END,
    g.name,g.description,f.photo_id,g.host_id=cp.user_id
  FROM public.conversation_participants own
  JOIN public.conversation_participants cp ON cp.conversation_id=own.conversation_id
  JOIN public.conversations c ON c.id=own.conversation_id
  LEFT JOIN public.groups g ON g.id=c.group_id
  LEFT JOIN outing_chat_private.group_photos f ON f.conversation_id=c.id
  LEFT JOIN public.profiles p ON p.id=cp.user_id
  WHERE own.user_id=(SELECT auth.uid()) AND own.conversation_id=ANY(p_conversation_ids);
$$;
REVOKE ALL ON FUNCTION public.get_my_chat_participants_v1(bigint[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_chat_participants_v1(bigint[]) TO authenticated;
NOTIFY pgrst,'reload schema';
