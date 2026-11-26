DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='messages') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END;
$$;

-- Postgres Changes publishes the encrypted row. Decrypt only the requested
-- messages, after verifying current membership under the caller's JWT.
CREATE FUNCTION public.read_live_chat_messages_v1(p_message_ids bigint[])
RETURNS TABLE(id bigint,conversation_id bigint,sender_id uuid,text text,created_at timestamptz,
  updated_at timestamptz,parent_id bigint,attachments jsonb,reactions jsonb,is_edited boolean,
  is_deleted boolean,client_request_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT m.id,m.conversation_id,m.sender_id,public.chat_decrypt_text_v1(m.text),m.created_at,
    m.updated_at,m.parent_id,m.attachments,m.reactions,m.is_edited,m.is_deleted,m.client_request_id
  FROM public.messages m
  WHERE m.id = ANY (p_message_ids[1:64])
    AND EXISTS (SELECT FROM public.conversation_participants cp WHERE cp.conversation_id=m.conversation_id AND cp.user_id=(SELECT auth.uid()))
  ORDER BY m.id;
$$;
REVOKE ALL ON FUNCTION public.read_live_chat_messages_v1(bigint[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_live_chat_messages_v1(bigint[]) TO authenticated;
NOTIFY pgrst,'reload schema';
