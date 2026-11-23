-- Chat scale foundations:
-- - add messages.updated_at and update trigger
-- - add message read receipts table with RLS
-- - add read-marking RPC and v3 message fetch RPC
-- - keep prior chat RPCs intact

-- ---------------------------------------------------------------------------
-- MESSAGES UPDATED_AT + INDEX
-- ---------------------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

UPDATE public.messages
SET updated_at = COALESCE(updated_at, created_at, NOW())
WHERE updated_at IS NULL;

ALTER TABLE public.messages
  ALTER COLUMN updated_at SET DEFAULT NOW();

ALTER TABLE public.messages
  ALTER COLUMN updated_at SET NOT NULL;

DROP TRIGGER IF EXISTS messages_set_updated_at_v1 ON public.messages;
CREATE TRIGGER messages_set_updated_at_v1
BEFORE UPDATE ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at_v1();

CREATE INDEX IF NOT EXISTS messages_conversation_updated_at_idx
  ON public.messages (conversation_id, updated_at DESC);

-- ---------------------------------------------------------------------------
-- MESSAGE READ RECEIPTS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_read_receipts (
  message_id BIGINT NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS message_read_receipts_user_id_message_id_idx
  ON public.message_read_receipts (user_id, message_id);

ALTER TABLE public.message_read_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view message read receipts." ON public.message_read_receipts;
CREATE POLICY "Participants can view message read receipts." ON public.message_read_receipts
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.messages m
      JOIN public.conversation_participants cp
        ON cp.conversation_id = m.conversation_id
      WHERE m.id = message_read_receipts.message_id
        AND cp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert own message read receipts." ON public.message_read_receipts;
CREATE POLICY "Users can insert own message read receipts." ON public.message_read_receipts
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.messages m
      JOIN public.conversation_participants cp
        ON cp.conversation_id = m.conversation_id
      WHERE m.id = message_read_receipts.message_id
        AND cp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own message read receipts." ON public.message_read_receipts;
CREATE POLICY "Users can update own message read receipts." ON public.message_read_receipts
  FOR UPDATE
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.messages m
      JOIN public.conversation_participants cp
        ON cp.conversation_id = m.conversation_id
      WHERE m.id = message_read_receipts.message_id
        AND cp.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.messages m
      JOIN public.conversation_participants cp
        ON cp.conversation_id = m.conversation_id
      WHERE m.id = message_read_receipts.message_id
        AND cp.user_id = auth.uid()
    )
  );

DROP TRIGGER IF EXISTS message_read_receipts_set_updated_at_v1 ON public.message_read_receipts;
CREATE TRIGGER message_read_receipts_set_updated_at_v1
BEFORE UPDATE ON public.message_read_receipts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at_v1();

GRANT SELECT, INSERT, UPDATE ON public.message_read_receipts TO authenticated;

-- ---------------------------------------------------------------------------
-- CHAT READ RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_my_conversation_read_v1(
  p_conversation_id BIGINT,
  p_upto_message_id BIGINT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  IF p_conversation_id IS NULL THEN
    RAISE EXCEPTION 'conversation_required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'not_participant';
  END IF;

  IF p_upto_message_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.messages m
    WHERE m.id = p_upto_message_id
      AND m.conversation_id = p_conversation_id
  ) THEN
    RAISE EXCEPTION 'message_not_in_conversation';
  END IF;

  INSERT INTO public.message_read_receipts (
    message_id,
    user_id,
    delivered_at,
    read_at
  )
  SELECT
    m.id,
    v_uid,
    v_now,
    v_now
  FROM public.messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id IS DISTINCT FROM v_uid
    AND (p_upto_message_id IS NULL OR m.id <= p_upto_message_id)
  ON CONFLICT (message_id, user_id)
  DO UPDATE SET
    delivered_at = EXCLUDED.delivered_at,
    read_at = EXCLUDED.read_at;

  RETURN;
END;
$$;

-- ---------------------------------------------------------------------------
-- CHAT FETCH RPC V3
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_messages_for_conversations_v3(
  p_conversation_ids BIGINT[],
  p_updated_after TIMESTAMPTZ DEFAULT NULL,
  p_limit INTEGER DEFAULT 2000
)
RETURNS TABLE (
  id BIGINT,
  conversation_id BIGINT,
  sender_id UUID,
  text TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  parent_id BIGINT,
  attachments JSONB,
  reactions JSONB,
  is_edited BOOLEAN,
  is_deleted BOOLEAN,
  client_request_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.id,
    m.conversation_id,
    m.sender_id,
    public.chat_decrypt_text_v1(m.text) AS text,
    m.created_at,
    m.updated_at,
    m.parent_id,
    m.attachments,
    m.reactions,
    m.is_edited,
    m.is_deleted,
    m.client_request_id
  FROM public.messages m
  WHERE m.conversation_id = ANY (p_conversation_ids)
    AND (
      p_updated_after IS NULL
      OR m.updated_at > p_updated_after
    )
    AND EXISTS (
      SELECT 1
      FROM public.conversation_participants cp
      WHERE cp.conversation_id = m.conversation_id
        AND cp.user_id = auth.uid()
    )
  ORDER BY m.updated_at ASC, m.id ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 2000), 5000));
$$;

GRANT EXECUTE ON FUNCTION public.mark_my_conversation_read_v1(BIGINT, BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_messages_for_conversations_v3(BIGINT[], TIMESTAMPTZ, INTEGER) TO authenticated;

NOTIFY pgrst, 'reload schema';
