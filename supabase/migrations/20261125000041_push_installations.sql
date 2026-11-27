-- Token lifetimes follow the authenticated session that registered the installation.
ALTER TABLE public.user_devices
  ADD COLUMN auth_session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE,
  ADD COLUMN push_environment text CHECK (push_environment IN ('fcm','apns','apns-sandbox'));
CREATE INDEX user_devices_auth_session_id_idx ON public.user_devices(auth_session_id);
CREATE UNIQUE INDEX user_devices_registered_install_idx ON public.user_devices(platform, device_id)
  WHERE auth_session_id IS NOT NULL;

CREATE FUNCTION public.register_my_push_installation_v1(
  p_owner uuid, p_installation uuid, p_platform text, p_environment text, p_token text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  session_id uuid := (auth.jwt()->>'session_id')::uuid;
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() OR p_installation IS NULL
    OR p_platform IS NULL OR p_platform NOT IN ('ios','android') THEN
    RAISE EXCEPTION 'Invalid device registration';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_installation::text, 0));
  IF p_token IS NULL THEN
    DELETE FROM public.user_devices WHERE user_id = p_owner
      AND platform = p_platform AND device_id = p_installation::text;
    RETURN;
  END IF;
  IF length(trim(p_token)) NOT BETWEEN 1 AND 4096 OR p_environment IS NULL
    OR (p_platform = 'android' AND p_environment <> 'fcm')
    OR (p_platform = 'ios' AND p_environment NOT IN ('apns', 'apns-sandbox'))
    OR NOT EXISTS (SELECT FROM auth.sessions s WHERE s.id = session_id AND s.user_id = p_owner) THEN
    RAISE EXCEPTION 'Invalid device registration';
  END IF;

  DELETE FROM public.user_devices WHERE platform = p_platform AND device_id = p_installation::text
    AND push_token <> p_token;
  INSERT INTO public.user_devices(user_id,device_id,platform,push_token,push_environment,auth_session_id,last_seen)
    VALUES(p_owner,p_installation::text,p_platform,p_token,p_environment,session_id,now())
    ON CONFLICT(push_token) DO UPDATE SET user_id = EXCLUDED.user_id, device_id = EXCLUDED.device_id,
      platform = EXCLUDED.platform, push_environment = EXCLUDED.push_environment,
      auth_session_id = EXCLUDED.auth_session_id, last_seen = now();
END;
$$;
REVOKE ALL ON FUNCTION public.register_my_push_installation_v1(uuid,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_my_push_installation_v1(uuid,uuid,text,text,text) TO authenticated;
