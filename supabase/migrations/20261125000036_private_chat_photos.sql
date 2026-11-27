-- Membership is managed by the direct/group/outing RPCs.
DROP POLICY IF EXISTS "Users can add themselves to conversations." ON public.conversation_participants;
REVOKE INSERT, UPDATE ON public.conversation_participants FROM anon, authenticated;

CREATE FUNCTION public.is_my_chat_conversation(p_conversation bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_participants
    WHERE conversation_id = p_conversation AND user_id = (SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.is_my_chat_conversation(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_my_chat_conversation(bigint) TO authenticated;

DROP POLICY IF EXISTS "Participants can view conversation participants." ON public.conversation_participants;
CREATE POLICY "Read participants in my conversations" ON public.conversation_participants
  FOR SELECT TO authenticated USING (public.is_my_chat_conversation(conversation_id));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('chat-photos', 'chat-photos', false, 8388608, ARRAY['image/jpeg','image/png']);

CREATE POLICY "Upload photos in my conversations" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'chat-photos' AND owner_id = (SELECT auth.uid())::text
    AND public.is_my_chat_conversation(CASE WHEN name ~ '^[1-9][0-9]{0,15}/[1-9][0-9]{0,15}$'
      THEN split_part(name, '/', 1)::bigint END)
  );

CREATE POLICY "Read shared conversation photos" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'chat-photos'
    AND public.is_my_chat_conversation(CASE WHEN name ~ '^[1-9][0-9]{0,15}/[1-9][0-9]{0,15}$'
      THEN split_part(name, '/', 1)::bigint END)
    AND (owner_id = (SELECT auth.uid())::text OR EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.conversation_id::text = split_part(objects.name, '/', 1)
        AND m.sender_id::text = objects.owner_id AND NOT COALESCE(m.is_deleted, false)
        AND m.attachments @> jsonb_build_array(jsonb_build_object('type', 'image', 'id',
          CASE WHEN split_part(objects.name, '/', 2) ~ '^[1-9][0-9]{0,15}$' THEN split_part(objects.name, '/', 2)::bigint END))
    ))
  );

CREATE POLICY "Discard own chat photo" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'chat-photos' AND owner_id = (SELECT auth.uid())::text);
