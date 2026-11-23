-- Chat contract v3:
-- - add idempotent send RPC keyed by client_request_id
-- - keep existing v1/v2 RPCs intact
-- - harden edit/delete/reaction RPCs with participant checks
-- - reload PostgREST schema cache at the end

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS client_request_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS messages_conversation_sender_client_request_uidx
  ON public.messages (conversation_id, sender_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation_v3(
  p_target_user_id UUID
)
RETURNS BIGINT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_or_create_direct_conversation_v2(p_target_user_id);
$$;

CREATE OR REPLACE FUNCTION public.send_chat_message_v3(
  p_conversation_id BIGINT,
  p_text TEXT,
  p_client_request_id UUID,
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

  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'client_request_id_required';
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
  INSERT INTO public.messages (
    conversation_id,
    sender_id,
    text,
    parent_id,
    attachments,
    client_request_id
  )
  VALUES (
    p_conversation_id,
    v_uid,
    trim(p_text),
    p_parent_id,
    COALESCE(p_attachments, '[]'::jsonb),
    p_client_request_id
  )
  ON CONFLICT (conversation_id, sender_id, client_request_id)
    WHERE client_request_id IS NOT NULL
    DO NOTHING
  RETURNING
    messages.id,
    messages.conversation_id,
    messages.sender_id,
    messages.text,
    messages.created_at;

  IF NOT FOUND THEN
    RETURN QUERY
    SELECT
      m.id,
      m.conversation_id,
      m.sender_id,
      m.text,
      m.created_at
    FROM public.messages m
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id = v_uid
      AND m.client_request_id = p_client_request_id
    ORDER BY m.id ASC
    LIMIT 1;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.edit_my_chat_message_v3(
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

  IF p_message_id IS NULL THEN
    RAISE EXCEPTION 'message_id_required';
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
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = m.conversation_id
        AND cp.user_id = v_uid
    )
  RETURNING
    m.id,
    m.conversation_id,
    m.sender_id,
    m.text,
    m.created_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_chat_message_v3(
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

  IF p_message_id IS NULL THEN
    RAISE EXCEPTION 'message_id_required';
  END IF;

  UPDATE public.messages m
  SET
    is_deleted = true,
    text = 'Message deleted',
    attachments = '[]'::jsonb,
    reactions = '{}'::jsonb,
    parent_id = NULL
  WHERE m.id = p_message_id
    AND m.sender_id = v_uid
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = m.conversation_id
        AND cp.user_id = v_uid
    );

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_my_chat_reaction_v3(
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

  IF p_message_id IS NULL THEN
    RAISE EXCEPTION 'message_id_required';
  END IF;

  IF COALESCE(length(trim(p_emoji)), 0) = 0 THEN
    RAISE EXCEPTION 'emoji_required';
  END IF;

  SELECT COALESCE(m.reactions, '{}'::jsonb)
  INTO v_reactions
  FROM public.messages m
  JOIN public.conversation_participants cp
    ON cp.conversation_id = m.conversation_id
   AND cp.user_id = v_uid
  WHERE m.id = p_message_id
    AND COALESCE(m.is_deleted, false) = false
  FOR UPDATE;

  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1
      FROM public.messages m
      WHERE m.id = p_message_id
        AND COALESCE(m.is_deleted, false) = false
    ) THEN
      RAISE EXCEPTION 'not_participant';
    END IF;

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

CREATE OR REPLACE FUNCTION public.get_messages_for_conversations_v2(
  p_conversation_ids BIGINT[]
)
RETURNS TABLE (
  id BIGINT,
  conversation_id BIGINT,
  sender_id UUID,
  text TEXT,
  created_at TIMESTAMPTZ,
  client_request_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.id,
    m.conversation_id,
    m.sender_id,
    public.chat_decrypt_text_v1(m.text) AS text,
    m.created_at,
    m.client_request_id
  FROM public.messages m
  WHERE m.conversation_id = ANY (p_conversation_ids)
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = m.conversation_id
        AND cp.user_id = auth.uid()
    )
  ORDER BY m.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation_v3(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_chat_message_v3(BIGINT, TEXT, UUID, BIGINT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.edit_my_chat_message_v3(BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_chat_message_v3(BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_chat_reaction_v3(BIGINT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_messages_for_conversations_v2(BIGINT[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
