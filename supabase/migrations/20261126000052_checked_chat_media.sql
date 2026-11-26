-- Only the authenticated chat-media gateway can create chat photo objects.
DROP POLICY "Upload photos in my conversations" ON storage.objects;
DROP POLICY "Upload documents in my conversations" ON storage.objects;
DROP POLICY "Read shared conversation documents" ON storage.objects;
CREATE POLICY "Protect chat object creation" ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id NOT IN ('chat-photos','chat-documents'));
CREATE POLICY "Keep chat objects immutable" ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id NOT IN ('chat-photos','chat-documents')) WITH CHECK (bucket_id NOT IN ('chat-photos','chat-documents'));

-- Legacy photos may only be retrieved through the gateway, where they are decoded
-- and rebuilt before the recipient gets any bytes. Old document messages stay in history.
CREATE POLICY "Only read processed chat media" ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (bucket_id NOT IN ('chat-photos','chat-documents') OR
    (bucket_id='chat-photos' AND NULLIF(owner_id,'') IS NULL AND user_metadata->>'outing_format'='jpeg-v1'));

DROP POLICY "Read shared conversation photos" ON storage.objects;
CREATE POLICY "Read shared conversation photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='chat-photos'
    AND public.is_my_chat_conversation(CASE WHEN name ~ '^[1-9][0-9]{0,15}/[1-9][0-9]{0,15}$'
      THEN split_part(name,'/',1)::bigint END)
    AND (user_metadata->>'outing_sender'=(SELECT auth.uid())::text OR EXISTS (
      SELECT 1 FROM public.messages m WHERE m.conversation_id::text=split_part(objects.name,'/',1)
        AND m.sender_id::text=(objects.user_metadata->>'outing_sender') AND NOT COALESCE(m.is_deleted,false)
        AND m.attachments @> jsonb_build_array(jsonb_build_object('type','image','id',
          CASE WHEN split_part(objects.name,'/',2) ~ '^[1-9][0-9]{0,15}$' THEN split_part(objects.name,'/',2)::bigint END))
    )));
DROP POLICY "Discard own chat photo" ON storage.objects;
CREATE POLICY "Discard own chat photo" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='chat-photos' AND COALESCE(NULLIF(owner_id,''),user_metadata->>'outing_sender')=(SELECT auth.uid())::text);

CREATE FUNCTION public.can_rebuild_legacy_chat_photo_v1(p_conversation bigint,p_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.is_my_chat_conversation(p_conversation) AND EXISTS (
    SELECT 1 FROM storage.objects o WHERE o.bucket_id='chat-photos'
      AND o.name=p_conversation::text || '/' || p_id::text AND NULLIF(o.owner_id,'') IS NOT NULL
      AND (o.owner_id=(SELECT auth.uid())::text OR EXISTS (
        SELECT 1 FROM public.messages m WHERE m.conversation_id=p_conversation AND m.sender_id::text=o.owner_id
          AND NOT COALESCE(m.is_deleted,false) AND m.attachments @> jsonb_build_array(jsonb_build_object('type','image','id',p_id))
      ))
  );
$$;
REVOKE ALL ON FUNCTION public.can_rebuild_legacy_chat_photo_v1(bigint,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_rebuild_legacy_chat_photo_v1(bigint,bigint) TO authenticated;

CREATE FUNCTION public.reject_chat_document_attachment() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.attachments @> '[{"type":"file"}]'::jsonb THEN
    IF TG_OP='INSERT' OR NEW.attachments IS DISTINCT FROM OLD.attachments THEN
      RAISE EXCEPTION 'Document attachments are disabled' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_chat_document_attachment() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reject_chat_document_attachment BEFORE INSERT OR UPDATE OF attachments ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.reject_chat_document_attachment();
