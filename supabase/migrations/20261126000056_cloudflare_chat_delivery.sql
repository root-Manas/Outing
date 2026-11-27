CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

CREATE TABLE outing_chat_private.live_delivery_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  endpoint text NOT NULL CHECK (endpoint ~ '^https://[a-zA-Z0-9.-]+/deliver$'),
  secret text NOT NULL CHECK (length(secret) >= 32)
);
REVOKE ALL ON outing_chat_private.live_delivery_config FROM PUBLIC, anon, authenticated;

CREATE TABLE outing_chat_private.live_delivery_queue (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id bigint NOT NULL REFERENCES public.messages ON DELETE CASCADE,
  recipient uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id bigint,
  attempted_at timestamptz
);
REVOKE ALL ON outing_chat_private.live_delivery_queue FROM PUBLIC, anon, authenticated;
CREATE INDEX live_delivery_pending ON outing_chat_private.live_delivery_queue(id) WHERE request_id IS NULL;
CREATE INDEX live_delivery_attempts ON outing_chat_private.live_delivery_queue(attempted_at) WHERE request_id IS NOT NULL;

-- Current clients can switch back to Postgres Changes by clearing the single config row.
CREATE FUNCTION public.my_chat_socket_url_v1() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT replace(left(endpoint, -length('/deliver')), 'https://', 'wss://') || '/socket'
  FROM outing_chat_private.live_delivery_config WHERE singleton AND (SELECT auth.uid()) IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.my_chat_socket_url_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_chat_socket_url_v1() TO authenticated;

CREATE FUNCTION outing_chat_private.dispatch_live_batch() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  cfg outing_chat_private.live_delivery_config%ROWTYPE;
  row_ids bigint[];
  payload jsonb;
  request bigint;
  sent_epoch text;
BEGIN
  SELECT * INTO cfg FROM outing_chat_private.live_delivery_config WHERE singleton;
  IF NOT FOUND THEN RETURN false; END IF;
  WITH batch AS (
    SELECT q.id, q.recipient, q.message_id FROM outing_chat_private.live_delivery_queue q
    JOIN public.messages m ON m.id=q.message_id
    JOIN public.conversation_participants cp ON cp.user_id=q.recipient AND cp.conversation_id=m.conversation_id
    WHERE q.request_id IS NULL ORDER BY q.id LIMIT 256 FOR UPDATE OF q SKIP LOCKED
  )
  SELECT array_agg(id), jsonb_agg(jsonb_build_object('user', recipient, 'id', message_id::text))
  INTO row_ids, payload FROM batch;
  IF row_ids IS NULL THEN RETURN false; END IF;
  -- pg_net starts the HTTP request only after the enclosing transaction commits.
  sent_epoch := floor(extract(epoch from clock_timestamp()))::bigint::text;
  SELECT net.http_post(url:=cfg.endpoint, body:=payload,
    headers:=jsonb_build_object('Content-Type','application/json','X-Outing-Time',sent_epoch,
      'X-Outing-Signature',encode(extensions.hmac(sent_epoch || '.' || payload::text, cfg.secret, 'sha256'),'hex')),
    timeout_milliseconds:=10000) INTO request;
  UPDATE outing_chat_private.live_delivery_queue SET request_id=request, attempted_at=now() WHERE id=ANY(row_ids);
  RETURN true;
END;
$$;

CREATE FUNCTION outing_chat_private.enqueue_live_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM outing_chat_private.live_delivery_config WHERE singleton) THEN RETURN NEW; END IF;
  INSERT INTO outing_chat_private.live_delivery_queue(message_id,recipient)
    SELECT NEW.id, p.user_id FROM public.conversation_participants p WHERE p.conversation_id=NEW.conversation_id;
  -- Keep the committed queue if the HTTP extension temporarily cannot enqueue a request.
  BEGIN
    PERFORM outing_chat_private.dispatch_live_batch();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Chat notification deferred (SQLSTATE %)', SQLSTATE;
  END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER notify_chat_live AFTER INSERT OR UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION outing_chat_private.enqueue_live_message();

CREATE FUNCTION outing_chat_private.retry_live_delivery() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i integer;
BEGIN
  DELETE FROM outing_chat_private.live_delivery_queue q USING net._http_response r
    WHERE q.request_id=r.id AND r.status_code BETWEEN 200 AND 299;
  -- Phones always catch up from Postgres on reconnect. Obsolete invalidations can expire.
  DELETE FROM outing_chat_private.live_delivery_queue WHERE created_at < now()-interval '1 day';
  UPDATE outing_chat_private.live_delivery_queue SET request_id=NULL,attempted_at=NULL
    WHERE attempted_at<now()-interval '90 seconds';
  FOR i IN 1..8 LOOP
    EXIT WHEN NOT outing_chat_private.dispatch_live_batch();
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION outing_chat_private.dispatch_live_batch(), outing_chat_private.enqueue_live_message(),
  outing_chat_private.retry_live_delivery() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('outing-chat-live-delivery','* * * * *','SELECT outing_chat_private.retry_live_delivery()');
NOTIFY pgrst,'reload schema';
