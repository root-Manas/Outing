-- RLS governs row operations. Maintenance commands and sequence resets have
-- independent privileges. Retain API row access and backend service grants.
DO $$
DECLARE
  item record;
  privileges text := 'TRUNCATE, REFERENCES, TRIGGER';
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    privileges := privileges || ', MAINTAIN';
  END IF;
  FOR item IN
    SELECT c.oid::regclass AS relation, c.relkind
    FROM pg_class c
    WHERE c.relnamespace='public'::regnamespace AND c.relowner='postgres'::regrole
      AND c.relkind IN ('r','p','S') AND NOT EXISTS (
        SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass
          AND d.objid=c.oid AND d.deptype='e'
      )
  LOOP
    IF item.relkind='S' THEN
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon',item.relation);
      EXECUTE format('REVOKE UPDATE ON SEQUENCE %s FROM authenticated',item.relation);
    ELSE
      EXECUTE format('REVOKE %s ON TABLE %s FROM PUBLIC, anon, authenticated',privileges,item.relation);
    END IF;
  END LOOP;
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE %s ON TABLES FROM PUBLIC, anon, authenticated',privileges);
END;
$$;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE UPDATE ON SEQUENCES FROM authenticated;

-- The host may have blocked the viewer, whose own blocks RLS cannot see.
CREATE FUNCTION outing_access_private.outing_host_available(p_host uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT NOT EXISTS (SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN
    (((SELECT auth.uid()),p_host),(p_host,(SELECT auth.uid()))));
$$;
REVOKE ALL ON FUNCTION outing_access_private.outing_host_available(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION outing_access_private.outing_host_available(uuid) TO authenticated;
ALTER POLICY "Users can view public outings or own/joined private outings." ON public.outings TO authenticated
  USING (
    (SELECT auth.uid()) IS NOT NULL AND (
      host_id=(SELECT auth.uid()) OR (
        outing_access_private.outing_host_available(host_id) AND (
          NOT coalesce(is_private,false) OR EXISTS (
            SELECT FROM public.outing_attendees a WHERE a.outing_id=outings.id
              AND a.user_id=(SELECT auth.uid()) AND a.status IN ('invited','going','attended','missed')
          )
        )
      )
    )
  );

CREATE OR REPLACE FUNCTION public.mark_my_conversation_read_v1(
  p_conversation_id BIGINT,
  p_upto_message_id BIGINT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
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
    AND NOT EXISTS (SELECT FROM public.message_read_receipts rr
      WHERE rr.message_id=m.id AND rr.user_id=v_uid AND rr.read_at IS NOT NULL)
  ON CONFLICT (message_id, user_id)
  DO UPDATE SET
    read_at = EXCLUDED.read_at
  WHERE public.message_read_receipts.read_at IS NULL;

  RETURN;
END;
$$;
