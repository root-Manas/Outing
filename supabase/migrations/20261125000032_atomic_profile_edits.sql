-- Save the editable profile and its selected activities as one transaction.
CREATE FUNCTION public.update_my_profile_v1(p_owner uuid, p_patch jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_owner THEN
    RAISE EXCEPTION 'Profile owner changed';
  END IF;
  UPDATE public.profiles SET
    name = COALESCE(p_patch->>'name', name),
    first_name = COALESCE(p_patch->>'firstName', split_part(p_patch->>'name', ' ', 1), first_name),
    last_name = COALESCE(p_patch->>'lastName', regexp_replace(p_patch->>'name', '^\S+\s*', ''), last_name),
    username = COALESCE(p_patch->>'username', username),
    bio = COALESCE(p_patch->>'bio', bio),
    city = COALESCE(p_patch->>'city', city),
    phone = COALESCE(p_patch->>'mobile', phone),
    age = COALESCE((p_patch->>'age')::integer, age),
    gender = COALESCE(p_patch->>'gender', gender),
    avatar_url = COALESCE(p_patch->>'avatarUrl', avatar_url),
    updated_at = now()
  WHERE id = p_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile unavailable'; END IF;
  IF p_patch ? 'activities' THEN
    DELETE FROM public.user_activities WHERE user_id = p_owner;
    INSERT INTO public.user_activities (user_id, activity_id)
    SELECT DISTINCT p_owner, value FROM jsonb_array_elements_text(p_patch->'activities');
  END IF;
  IF p_patch ? 'latitude' AND p_patch ? 'longitude' THEN
    PERFORM public.set_my_location_v1((p_patch->>'latitude')::float, (p_patch->>'longitude')::float, p_patch->>'city');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.update_my_profile_v1(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_profile_v1(uuid, jsonb) TO authenticated;
