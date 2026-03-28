-- Profile contract cleanup + secure location setter + missing activity write policies

-- 1) Remove duplicate contact_number column after backfilling to phone
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'contact_number'
  ) THEN
    UPDATE public.profiles
    SET phone = COALESCE(phone, contact_number)
    WHERE contact_number IS NOT NULL;

    ALTER TABLE public.profiles
      DROP COLUMN contact_number;
  END IF;
END;
$$;

-- 2) Allow users to maintain their own activity selections
DROP POLICY IF EXISTS "Users can add own activities." ON public.user_activities;
CREATE POLICY "Users can add own activities." ON public.user_activities
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own activities." ON public.user_activities;
CREATE POLICY "Users can delete own activities." ON public.user_activities
  FOR DELETE USING (auth.uid() = user_id);

-- 3) Secure helper to persist precise GPS coordinates into geography column
CREATE OR REPLACE FUNCTION public.set_my_location(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_city TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RAISE EXCEPTION 'Invalid coordinates';
  END IF;

  UPDATE public.profiles
  SET
    location = ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
    city = COALESCE(NULLIF(TRIM(p_city), ''), city),
    updated_at = NOW()
  WHERE id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_my_location(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;
