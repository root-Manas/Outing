-- Private, user-scoped contact payload for account/edit screens.
-- Keep contact fields out of broad bootstrap payloads.

CREATE OR REPLACE FUNCTION public.get_my_private_profile_v1()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'phone', p.phone
  )
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.get_my_private_profile_v1() TO authenticated;

NOTIFY pgrst, 'reload schema';
