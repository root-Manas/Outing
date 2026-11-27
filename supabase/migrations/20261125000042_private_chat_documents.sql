INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('chat-documents', 'chat-documents', false, 8388608, ARRAY['application/octet-stream']);

CREATE POLICY "Upload documents in my conversations" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'chat-documents' AND owner_id = (SELECT auth.uid())::text
    AND public.is_my_chat_conversation(CASE WHEN name ~ '^[1-9][0-9]{0,15}/[1-9][0-9]{0,15}$'
      THEN split_part(name, '/', 1)::bigint END)
  );

CREATE POLICY "Read shared conversation documents" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'chat-documents'
    AND public.is_my_chat_conversation(CASE WHEN name ~ '^[1-9][0-9]{0,15}/[1-9][0-9]{0,15}$'
      THEN split_part(name, '/', 1)::bigint END)
    AND (owner_id = (SELECT auth.uid())::text OR EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.conversation_id::text = split_part(objects.name, '/', 1)
        AND m.sender_id::text = objects.owner_id AND NOT COALESCE(m.is_deleted, false)
        AND m.attachments @> jsonb_build_array(jsonb_build_object('type', 'file', 'id',
          CASE WHEN split_part(objects.name, '/', 2) ~ '^[1-9][0-9]{0,15}$' THEN split_part(objects.name, '/', 2)::bigint END))
    ))
  );

CREATE POLICY "Discard own chat document" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'chat-documents' AND owner_id = (SELECT auth.uid())::text);
