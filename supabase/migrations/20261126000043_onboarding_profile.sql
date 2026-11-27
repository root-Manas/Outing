-- Keep the phone submitted during email signup when confirmation and onboarding
-- occur in separate sessions. This is contact data, not a verified auth factor.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, avatar_url, first_name, last_name, phone)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'avatar_url',
          NEW.raw_user_meta_data->>'first_name', NEW.raw_user_meta_data->>'last_name',
          CASE WHEN NEW.raw_user_meta_data->>'contact_phone' ~ '^[+][1-9][0-9]{1,14}$'
               THEN NEW.raw_user_meta_data->>'contact_phone' END);
  RETURN NEW;
END;
$$;

-- Keep the owner-only settings copy current for both old and new clients.
CREATE FUNCTION public.sync_profile_contact_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.user_settings(user_id, phone) VALUES (NEW.id, NEW.phone)
  ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone
    WHERE user_settings.phone IS DISTINCT FROM EXCLUDED.phone;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_profile_contact_v1() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_profile_contact_insert_v1 AFTER INSERT ON public.profiles
  FOR EACH ROW WHEN (NEW.phone IS NOT NULL) EXECUTE FUNCTION public.sync_profile_contact_v1();
CREATE TRIGGER sync_profile_contact_update_v1 AFTER UPDATE OF phone ON public.profiles
  FOR EACH ROW WHEN (OLD.phone IS DISTINCT FROM NEW.phone) EXECUTE FUNCTION public.sync_profile_contact_v1();

INSERT INTO public.user_settings(user_id, phone)
  SELECT id, phone FROM public.profiles WHERE phone IS NOT NULL
ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone
  WHERE user_settings.phone IS DISTINCT FROM EXCLUDED.phone;

-- Profiles have owner-only SELECT policies. Expose the availability of one
-- valid handle without disclosing IDs or profile records.
CREATE FUNCTION public.is_username_available_v1(p_username text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND lower(btrim(p_username)) ~ '^[a-z0-9_]{3,20}$'
    AND NOT EXISTS (SELECT FROM public.profiles
      WHERE lower(username) = lower(btrim(p_username)) AND id <> auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_username_available_v1(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_username_available_v1(text) TO authenticated;
