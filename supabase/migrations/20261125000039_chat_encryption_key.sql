-- Preserve the enc:v1: envelope prefix used by released clients to detect
-- encrypted Realtime rows. The k2 tag selects this installation's key.
CREATE SCHEMA outing_chat_private;
REVOKE ALL ON SCHEMA outing_chat_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE outing_chat_private.message_key (
  singleton boolean PRIMARY KEY CHECK (singleton),
  secret text NOT NULL
);
REVOKE ALL ON outing_chat_private.message_key FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO outing_chat_private.message_key VALUES (true, encode(extensions.gen_random_bytes(32), 'hex'));

-- Keep the original decryptor only for pre-migration data. No messages are rewritten.
ALTER FUNCTION public.chat_decrypt_text_v1(text) SET SCHEMA outing_chat_private;
ALTER FUNCTION outing_chat_private.chat_decrypt_text_v1(text) SET search_path = '';

CREATE OR REPLACE FUNCTION public.chat_encrypt_text_v1(p_plaintext text)
RETURNS text LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_key text;
BEGIN
  SELECT secret INTO STRICT v_key FROM outing_chat_private.message_key WHERE singleton;
  RETURN 'enc:v1:k2:' || encode(extensions.pgp_sym_encrypt(p_plaintext, v_key, 'cipher-algo=aes256'), 'base64');
END;
$$;
REVOKE ALL ON FUNCTION public.chat_encrypt_text_v1(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.chat_decrypt_text_v1(p_ciphertext text)
RETURNS text LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_key text;
BEGIN
  IF starts_with(p_ciphertext, 'enc:v1:k2:') THEN
    SELECT secret INTO STRICT v_key FROM outing_chat_private.message_key WHERE singleton;
    BEGIN
      RETURN extensions.pgp_sym_decrypt(decode(substr(p_ciphertext, 11), 'base64'), v_key);
    EXCEPTION WHEN data_exception OR external_routine_invocation_exception THEN
      -- Before this migration any literal enc:v1: input could bypass encryption.
      RETURN p_ciphertext;
    END;
  END IF;
  BEGIN
    RETURN outing_chat_private.chat_decrypt_text_v1(p_ciphertext);
  EXCEPTION WHEN data_exception OR external_routine_invocation_exception THEN
    RETURN p_ciphertext;
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.chat_decrypt_text_v1(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.encrypt_message_text_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  NEW.text := public.chat_encrypt_text_v1(NEW.text);
  RETURN NEW;
END;
$$;

-- Send and edit RPCs return their authorized plaintext result. Realtime and
-- direct table reads retain ciphertext. Keep each RPC's existing authorization,
-- mutation and idempotency behavior in its original implementation.

ALTER FUNCTION public.send_chat_message_v1(bigint, text, bigint, jsonb) SET SCHEMA outing_chat_private;
REVOKE ALL ON FUNCTION outing_chat_private.send_chat_message_v1(bigint, text, bigint, jsonb) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.send_chat_message_v1(p_conversation_id bigint, p_text text, p_parent_id bigint DEFAULT NULL, p_attachments jsonb DEFAULT '[]'::jsonb)
RETURNS TABLE(id bigint, conversation_id bigint, sender_id uuid, text text, created_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.conversation_id, m.sender_id, public.chat_decrypt_text_v1(m.text), m.created_at
  FROM outing_chat_private.send_chat_message_v1(p_conversation_id, p_text, p_parent_id, p_attachments) m;
$$;
REVOKE ALL ON FUNCTION public.send_chat_message_v1(bigint, text, bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_chat_message_v1(bigint, text, bigint, jsonb) TO authenticated;

ALTER FUNCTION public.send_chat_message_v3(bigint, text, uuid, bigint, jsonb) SET SCHEMA outing_chat_private;
-- Its ON CONFLICT index columns share names with RETURNS TABLE variables.
CREATE OR REPLACE FUNCTION outing_chat_private.send_chat_message_v3(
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
#variable_conflict use_column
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
REVOKE ALL ON FUNCTION outing_chat_private.send_chat_message_v3(bigint, text, uuid, bigint, jsonb) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.send_chat_message_v3(p_conversation_id bigint, p_text text, p_client_request_id uuid, p_parent_id bigint DEFAULT NULL, p_attachments jsonb DEFAULT '[]'::jsonb)
RETURNS TABLE(id bigint, conversation_id bigint, sender_id uuid, text text, created_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.conversation_id, m.sender_id, public.chat_decrypt_text_v1(m.text), m.created_at
  FROM outing_chat_private.send_chat_message_v3(p_conversation_id, p_text, p_client_request_id, p_parent_id, p_attachments) m;
$$;
REVOKE ALL ON FUNCTION public.send_chat_message_v3(bigint, text, uuid, bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_chat_message_v3(bigint, text, uuid, bigint, jsonb) TO authenticated;

ALTER FUNCTION public.edit_my_chat_message_v1(bigint, text) SET SCHEMA outing_chat_private;
REVOKE ALL ON FUNCTION outing_chat_private.edit_my_chat_message_v1(bigint, text) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.edit_my_chat_message_v1(p_message_id bigint, p_text text)
RETURNS TABLE(id bigint, conversation_id bigint, sender_id uuid, text text, created_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.conversation_id, m.sender_id, public.chat_decrypt_text_v1(m.text), m.created_at
  FROM outing_chat_private.edit_my_chat_message_v1(p_message_id, p_text) m;
$$;
REVOKE ALL ON FUNCTION public.edit_my_chat_message_v1(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_my_chat_message_v1(bigint, text) TO authenticated;

ALTER FUNCTION public.edit_my_chat_message_v3(bigint, text) SET SCHEMA outing_chat_private;
REVOKE ALL ON FUNCTION outing_chat_private.edit_my_chat_message_v3(bigint, text) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.edit_my_chat_message_v3(p_message_id bigint, p_text text)
RETURNS TABLE(id bigint, conversation_id bigint, sender_id uuid, text text, created_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.conversation_id, m.sender_id, public.chat_decrypt_text_v1(m.text), m.created_at
  FROM outing_chat_private.edit_my_chat_message_v3(p_message_id, p_text) m;
$$;
REVOKE ALL ON FUNCTION public.edit_my_chat_message_v3(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_my_chat_message_v3(bigint, text) TO authenticated;
