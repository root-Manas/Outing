CREATE OR REPLACE FUNCTION outing_chat_private.dispatch_pending_push()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  endpoint text;
  dispatch_secret text;
BEGIN
  IF NOT EXISTS (SELECT FROM outing_chat_private.push_deliveries WHERE available_at <= now()) THEN
    RETURN false;
  END IF;

  SELECT s.decrypted_secret INTO endpoint FROM vault.decrypted_secrets s WHERE s.name = 'outing_push_dispatch_url';
  SELECT s.decrypted_secret INTO dispatch_secret FROM vault.decrypted_secrets s WHERE s.name = 'outing_push_dispatch_secret';
  IF endpoint IS NULL OR endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/dispatch-push$'
    OR dispatch_secret IS NULL OR length(dispatch_secret) < 32 THEN
    RETURN false;
  END IF;

  PERFORM net.http_post(url := endpoint, headers := jsonb_build_object('Content-Type', 'application/json',
    'x-dispatch-secret', dispatch_secret), body := '{}'::jsonb, timeout_milliseconds := 60000);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION outing_chat_private.dispatch_pending_push() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('outing-push-delivery','* * * * *','SELECT outing_chat_private.dispatch_pending_push()');
