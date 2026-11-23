-- Production contract revamp:
-- 1) Public outings visibility (private remains restricted)
-- 2) Shared comments read/write RPCs
-- 3) Backend-driven chat RPCs + stricter chat policies

-- ---------------------------------------------------------------------------
-- OUTINGS VISIBILITY
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view own outings or joined outings." ON public.outings;
CREATE POLICY "Users can view public outings or own/joined private outings." ON public.outings
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND (
      COALESCE(is_private, false) = false
      OR auth.uid() = host_id
      OR EXISTS (
        SELECT 1
        FROM public.outing_attendees oa
        WHERE oa.outing_id = outings.id
          AND oa.user_id = auth.uid()
      )
    )
  );

CREATE OR REPLACE FUNCTION public.sync_outing_privacy_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.is_private := (NEW.join_mode = 'host_review');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS outings_sync_privacy_v1 ON public.outings;
CREATE TRIGGER outings_sync_privacy_v1
BEFORE INSERT OR UPDATE OF join_mode ON public.outings
FOR EACH ROW
EXECUTE FUNCTION public.sync_outing_privacy_v1();

CREATE OR REPLACE FUNCTION public.get_public_outings_v1(
  p_limit INTEGER DEFAULT 200
)
RETURNS TABLE (
  id BIGINT,
  title TEXT,
  activity_id TEXT,
  group_id BIGINT,
  start_time TIMESTAMPTZ,
  max_attendees INTEGER,
  location_name TEXT,
  join_mode TEXT,
  is_private BOOLEAN,
  description TEXT,
  host_id UUID,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    o.id,
    o.title,
    o.activity_id,
    o.group_id,
    o.start_time,
    o.max_attendees,
    o.location_name,
    o.join_mode,
    COALESCE(o.is_private, false) AS is_private,
    o.description,
    o.host_id,
    o.created_at
  FROM public.outings o
  WHERE
    auth.uid() IS NOT NULL
    AND (
      COALESCE(o.is_private, false) = false
      OR o.host_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.outing_attendees oa
        WHERE oa.outing_id = o.id
          AND oa.user_id = auth.uid()
      )
    )
    AND o.status = 'upcoming'
  ORDER BY o.start_time ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 500));
$$;

GRANT EXECUTE ON FUNCTION public.get_public_outings_v1(INTEGER) TO authenticated;

-- ---------------------------------------------------------------------------
-- COMMENTS VISIBILITY + RPCS
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view own comments." ON public.post_comments;
CREATE POLICY "Authenticated users can view comments." ON public.post_comments
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE OR REPLACE FUNCTION public.get_post_comments_v1(
  p_post_id BIGINT,
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id BIGINT,
  post_id BIGINT,
  user_id UUID,
  parent_id BIGINT,
  text TEXT,
  created_at TIMESTAMPTZ,
  author_name TEXT,
  author_username TEXT,
  author_avatar_url TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
  WHERE c.post_id = p_post_id
  ORDER BY c.created_at ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 500))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

CREATE OR REPLACE FUNCTION public.create_post_comment_v1(
  p_post_id BIGINT,
  p_text TEXT,
  p_parent_id BIGINT DEFAULT NULL
)
RETURNS TABLE (
  id BIGINT,
  post_id BIGINT,
  user_id UUID,
  parent_id BIGINT,
  text TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

GRANT EXECUTE ON FUNCTION public.get_post_comments_v1(BIGINT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_post_comment_v1(BIGINT, TEXT, BIGINT) TO authenticated;

-- ---------------------------------------------------------------------------
-- CHAT HARDENING + BACKEND-DRIVEN RPCS
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can send messages to conversations they are in." ON public.messages;
CREATE POLICY "Users can send own messages to joined conversations." ON public.messages
  FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = messages.conversation_id
        AND cp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can edit own messages in joined conversations." ON public.messages;
CREATE POLICY "Users can edit own messages in joined conversations." ON public.messages
  FOR UPDATE
  USING (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = messages.conversation_id
        AND cp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = sender_id
  );

DROP POLICY IF EXISTS "Users can view own conversation participation." ON public.conversation_participants;
CREATE POLICY "Participants can view conversation participants." ON public.conversation_participants
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = conversation_participants.conversation_id
        AND cp.user_id = auth.uid()
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS conversations_group_unique_idx
  ON public.conversations (group_id)
  WHERE type = 'group' AND group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation_v2(
  p_target_user_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_conversation_id BIGINT;
  v_lock_a BIGINT;
  v_lock_b BIGINT;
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
$$;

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
SET search_path = public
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

  INSERT INTO public.groups(name, host_id, is_private)
  VALUES (v_name, v_uid, true)
  RETURNING id INTO v_group_id;

  INSERT INTO public.group_members(group_id, user_id, role)
  VALUES (v_group_id, v_uid, 'admin')
  ON CONFLICT (group_id, user_id) DO NOTHING;

  IF p_member_user_ids IS NOT NULL THEN
    FOREACH v_member IN ARRAY p_member_user_ids LOOP
      IF v_member IS NULL OR v_member = v_uid THEN
        CONTINUE;
      END IF;
      INSERT INTO public.group_members(group_id, user_id, role)
      VALUES (v_group_id, v_member, 'member')
      ON CONFLICT (group_id, user_id) DO NOTHING;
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
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN QUERY SELECT v_group_id, v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_chat_message_v1(
  p_conversation_id BIGINT,
  p_text TEXT,
  p_parent_id BIGINT DEFAULT NULL,
  p_attachments JSONB DEFAULT '[]'::jsonb
)
RETURNS TABLE (
  id BIGINT,
  conversation_id BIGINT,
  sender_id UUID,
  text TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF p_conversation_id IS NULL THEN
    RAISE EXCEPTION 'conversation_required';
  END IF;
  IF COALESCE(length(trim(p_text)), 0) = 0 THEN
    RAISE EXCEPTION 'message_text_required';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'not_participant';
  END IF;

  RETURN QUERY
  INSERT INTO public.messages(conversation_id, sender_id, text, parent_id, attachments)
  VALUES (p_conversation_id, v_uid, trim(p_text), p_parent_id, COALESCE(p_attachments, '[]'::jsonb))
  RETURNING messages.id, messages.conversation_id, messages.sender_id, messages.text, messages.created_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_my_chat_message_v1(
  p_message_id BIGINT,
  p_text TEXT
)
RETURNS TABLE (
  id BIGINT,
  conversation_id BIGINT,
  sender_id UUID,
  text TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    AND COALESCE(m.is_deleted, false) = false
  RETURNING m.id, m.conversation_id, m.sender_id, m.text, m.created_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_chat_message_v1(
  p_message_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  UPDATE public.messages
  SET
    is_deleted = true,
    text = 'Message deleted',
    attachments = '[]'::jsonb,
    reactions = '{}'::jsonb,
    parent_id = NULL
  WHERE id = p_message_id
    AND sender_id = v_uid;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_my_chat_reaction_v1(
  p_message_id BIGINT,
  p_emoji TEXT,
  p_active BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_reactions JSONB;
  v_current JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF COALESCE(length(trim(p_emoji)), 0) = 0 THEN
    RAISE EXCEPTION 'emoji_required';
  END IF;

  SELECT COALESCE(reactions, '{}'::jsonb)
  INTO v_reactions
  FROM public.messages
  WHERE id = p_message_id
  FOR UPDATE;

  IF v_reactions IS NULL THEN
    RAISE EXCEPTION 'message_not_found';
  END IF;

  v_current := COALESCE(v_reactions -> p_emoji, '[]'::jsonb);

  IF p_active THEN
    IF NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(v_current) elem
      WHERE elem = v_uid::text
    ) THEN
      v_current := v_current || to_jsonb(v_uid::text);
    END IF;
  ELSE
    v_current := (
      SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
      FROM jsonb_array_elements_text(v_current) elem
      WHERE elem <> v_uid::text
    );
  END IF;

  v_reactions := jsonb_set(v_reactions, ARRAY[p_emoji], v_current, true);

  UPDATE public.messages
  SET reactions = v_reactions
  WHERE id = p_message_id;

  RETURN v_reactions;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation_v2(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_group_conversation_v1(TEXT, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_chat_message_v1(BIGINT, TEXT, BIGINT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_my_chat_message_v1(BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_chat_message_v1(BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_chat_reaction_v1(BIGINT, TEXT, BOOLEAN) TO authenticated;

-- keep old direct conversation RPC for backward compatibility, now delegated to v2
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation_v1(
  p_target_user_id UUID
)
RETURNS BIGINT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_or_create_direct_conversation_v2(p_target_user_id);
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation_v1(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
