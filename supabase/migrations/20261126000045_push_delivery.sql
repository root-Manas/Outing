-- Deliver each event only to installations enrolled at the time it was created.
CREATE TABLE outing_chat_private.push_deliveries (
  notification_id bigint NOT NULL REFERENCES public.user_notifications(id) ON DELETE CASCADE,
  device_id bigint NOT NULL REFERENCES public.user_devices(id) ON DELETE CASCADE,
  auth_session_id uuid NOT NULL REFERENCES auth.sessions(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, device_id)
);
REVOKE ALL ON outing_chat_private.push_deliveries FROM PUBLIC, anon, authenticated;
CREATE INDEX push_deliveries_available_idx ON outing_chat_private.push_deliveries(available_at);

CREATE FUNCTION outing_chat_private.enqueue_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO outing_chat_private.push_deliveries(notification_id, device_id, auth_session_id)
    SELECT NEW.id,d.id,d.auth_session_id FROM public.user_devices d
    JOIN auth.sessions s ON s.id=d.auth_session_id AND s.user_id=d.user_id
    WHERE d.user_id=NEW.recipient_user_id AND d.push_environment IS NOT NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION outing_chat_private.enqueue_push() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enqueue_notification_push AFTER INSERT ON public.user_notifications
FOR EACH ROW EXECUTE FUNCTION outing_chat_private.enqueue_push();

CREATE FUNCTION outing_chat_private.notify_chat_participants() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.user_notifications(recipient_user_id,actor_user_id,type,conversation_id,message)
    SELECT cp.user_id, NEW.sender_id, 'chat', NEW.conversation_id, 'You have a new message.'
    FROM public.conversation_participants cp WHERE cp.conversation_id=NEW.conversation_id
      AND cp.user_id<>NEW.sender_id AND NOT EXISTS (
        SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id)
          IN ((cp.user_id,NEW.sender_id),(NEW.sender_id,cp.user_id)));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION outing_chat_private.notify_chat_participants() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_chat_participants AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION outing_chat_private.notify_chat_participants();

CREATE FUNCTION public.claim_push_deliveries_v1(p_environments text[], p_notification bigint DEFAULT NULL)
RETURNS TABLE(notification_id bigint, device_id bigint, attempt integer, token text, environment text, kind text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Retire stale work for read events, revoked sessions, opt-outs and reassigned devices.
  DELETE FROM outing_chat_private.push_deliveries q USING public.user_notifications n, public.user_devices d
  WHERE (p_notification IS NULL OR q.notification_id=p_notification) AND n.id=q.notification_id AND d.id=q.device_id AND (
    n.read_at IS NOT NULL OR n.created_at < now()-interval '24 hours' OR (q.attempts >= 8 AND q.available_at<=now())
    OR q.auth_session_id IS DISTINCT FROM d.auth_session_id OR n.recipient_user_id<>d.user_id
    OR EXISTS(SELECT FROM public.user_settings s WHERE s.user_id=d.user_id AND NOT s.push_opt_in)
    OR NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=d.auth_session_id AND s.user_id=d.user_id)
  );
  RETURN QUERY WITH next_batch AS (
    SELECT q.notification_id,q.device_id FROM outing_chat_private.push_deliveries q
    JOIN public.user_devices candidate ON candidate.id=q.device_id
    WHERE (p_notification IS NULL OR q.notification_id=p_notification) AND q.available_at<=now() AND candidate.push_environment=ANY(p_environments)
    ORDER BY q.available_at LIMIT 25 FOR UPDATE OF q SKIP LOCKED
  ), claimed AS (
    UPDATE outing_chat_private.push_deliveries q SET attempts=q.attempts+1,
      available_at=now()+make_interval(mins=>least(60, 2^q.attempts)::int + 1)
    FROM next_batch b WHERE (q.notification_id,q.device_id)=(b.notification_id,b.device_id)
    RETURNING q.notification_id,q.device_id,q.attempts
  )
  SELECT c.notification_id,c.device_id,c.attempts,d.push_token,d.push_environment,n.type
  FROM claimed c JOIN public.user_devices d ON d.id=c.device_id JOIN public.user_notifications n ON n.id=c.notification_id;
END;
$$;

CREATE FUNCTION public.finish_push_delivery_v1(p_notification bigint, p_device bigint, p_attempt integer)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM outing_chat_private.push_deliveries WHERE notification_id=p_notification
    AND device_id=p_device AND attempts=p_attempt;
$$;
REVOKE ALL ON FUNCTION public.claim_push_deliveries_v1(text[],bigint),public.finish_push_delivery_v1(bigint,bigint,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_deliveries_v1(text[],bigint),public.finish_push_delivery_v1(bigint,bigint,integer)
  TO service_role;
-- Return display names for visible conversation participants in one request. Names
-- of private and blocked profiles use the generic Member label on the client.
CREATE FUNCTION public.get_my_chat_participants_v1(p_conversation_ids bigint[])
RETURNS TABLE(conversation_id bigint,user_id uuid,display_name text,group_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT cp.conversation_id,cp.user_id,
    CASE WHEN public.profile_visible_to_me_v1(cp.user_id) THEN
      COALESCE(NULLIF(trim(concat_ws(' ',p.first_name,p.last_name)),''),NULLIF(p.name,''),p.username)
    END, g.name
  FROM public.conversation_participants own
  JOIN public.conversation_participants cp ON cp.conversation_id=own.conversation_id
  JOIN public.conversations c ON c.id=own.conversation_id
  LEFT JOIN public.groups g ON g.id=c.group_id
  LEFT JOIN public.profiles p ON p.id=cp.user_id
  WHERE own.user_id=auth.uid() AND own.conversation_id=ANY(p_conversation_ids);
$$;
REVOKE ALL ON FUNCTION public.get_my_chat_participants_v1(bigint[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_chat_participants_v1(bigint[]) TO authenticated;
