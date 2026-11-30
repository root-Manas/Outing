ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS first_name TEXT,
ADD COLUMN IF NOT EXISTS last_name TEXT,
ADD COLUMN IF NOT EXISTS username TEXT;

UPDATE public.profiles
SET
  first_name = COALESCE(NULLIF(first_name, ''), NULLIF(split_part(name, ' ', 1), '')),
  last_name = COALESCE(
    NULLIF(last_name, ''),
    NULLIF(
      trim(
        CASE
          WHEN position(' ' IN name) > 0 THEN substring(name FROM position(' ' IN name) + 1)
          ELSE ''
        END
      ),
      ''
    )
  )
WHERE name IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_unique_idx
ON public.profiles (lower(username))
WHERE username IS NOT NULL;
