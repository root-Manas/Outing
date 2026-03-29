-- Encrypt chat messages at rest in public.messages.text.
-- App reads decrypted content via RPC (get_messages_for_conversations_v1).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.chat_encrypt_text_v1(p_plaintext TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- NOTE: rotate in a follow-up migration if needed.
  v_key CONSTANT TEXT := 'outing-chat-v1-2026-03-29-rotate-me';
BEGIN
  IF p_plaintext IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN 'enc:v1:' || encode(
    pgp_sym_encrypt(
      p_plaintext,
      v_key,
      'cipher-algo=aes256, compress-algo=1'
    ),
    'base64'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.chat_encrypt_text_v1(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.chat_decrypt_text_v1(p_ciphertext TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key CONSTANT TEXT := 'outing-chat-v1-2026-03-29-rotate-me';
BEGIN
  IF p_ciphertext IS NULL THEN
    RETURN NULL;
  END IF;

  IF left(p_ciphertext, 7) <> 'enc:v1:' THEN
    RETURN p_ciphertext;
  END IF;

  RETURN pgp_sym_decrypt(
    decode(substring(p_ciphertext FROM 8), 'base64'),
    v_key
  )::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.chat_decrypt_text_v1(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.encrypt_message_text_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.text IS NULL THEN
    RETURN NEW;
  END IF;

  IF left(NEW.text, 7) <> 'enc:v1:' THEN
    NEW.text := public.chat_encrypt_text_v1(NEW.text);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.encrypt_message_text_v1() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS messages_encrypt_text_v1 ON public.messages;

CREATE TRIGGER messages_encrypt_text_v1
BEFORE INSERT OR UPDATE OF text ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.encrypt_message_text_v1();

-- Backfill legacy plaintext rows.
UPDATE public.messages
SET text = public.chat_encrypt_text_v1(text)
WHERE text IS NOT NULL
  AND left(text, 7) <> 'enc:v1:';

CREATE OR REPLACE FUNCTION public.get_messages_for_conversations_v1(p_conversation_ids BIGINT[])
RETURNS TABLE (
  id BIGINT,
  conversation_id BIGINT,
  sender_id UUID,
  text TEXT,
  created_at TIMESTAMPTZ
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
    m.created_at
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

GRANT EXECUTE ON FUNCTION public.get_messages_for_conversations_v1(BIGINT[]) TO authenticated;
