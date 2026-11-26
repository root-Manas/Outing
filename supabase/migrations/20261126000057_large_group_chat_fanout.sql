CREATE INDEX live_delivery_message_pending ON outing_chat_private.live_delivery_queue(message_id,id) WHERE request_id IS NULL;
CREATE FUNCTION outing_chat_private.dispatch_live_batch(p_message_id bigint) RETURNS boolean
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
    WHERE q.request_id IS NULL AND (p_message_id IS NULL OR q.message_id=p_message_id) ORDER BY q.id LIMIT 256 FOR UPDATE OF q SKIP LOCKED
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

CREATE OR REPLACE FUNCTION outing_chat_private.enqueue_live_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  recipients integer;
  i integer;
BEGIN
  IF NOT EXISTS (SELECT FROM outing_chat_private.live_delivery_config WHERE singleton) THEN RETURN NEW; END IF;
  INSERT INTO outing_chat_private.live_delivery_queue(message_id,recipient)
    SELECT NEW.id, p.user_id FROM public.conversation_participants p WHERE p.conversation_id=NEW.conversation_id;
  GET DIAGNOSTICS recipients = ROW_COUNT;
  -- Up to 1024 recipients get an immediate hint. Larger groups continue through
  -- the existing durable retry queue. Scope these four batches to this message.
  BEGIN
    FOR i IN 1..least(4,(recipients+255)/256) LOOP
      EXIT WHEN NOT outing_chat_private.dispatch_live_batch(NEW.id);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Chat notification deferred (SQLSTATE %)', SQLSTATE;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION outing_chat_private.dispatch_live_batch(bigint) FROM PUBLIC,anon,authenticated;

-- Preserve the existing unscoped retry interface and its privileges.
CREATE OR REPLACE FUNCTION outing_chat_private.dispatch_live_batch() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  SELECT outing_chat_private.dispatch_live_batch(NULL::bigint);
$$;
