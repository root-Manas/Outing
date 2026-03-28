-- Performance and scale indexes for high-volume workloads

-- FEED / SOCIAL
CREATE INDEX IF NOT EXISTS posts_created_at_desc_idx
  ON public.posts (created_at DESC);

CREATE INDEX IF NOT EXISTS posts_user_created_at_desc_idx
  ON public.posts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS posts_activity_created_at_desc_idx
  ON public.posts (activity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS post_likes_post_id_idx
  ON public.post_likes (post_id);

CREATE INDEX IF NOT EXISTS post_comments_post_created_at_idx
  ON public.post_comments (post_id, created_at DESC);

CREATE INDEX IF NOT EXISTS follows_follower_status_following_idx
  ON public.follows (follower_id, status, following_id);

-- OUTINGS / GROUPS
CREATE INDEX IF NOT EXISTS outings_host_start_time_idx
  ON public.outings (host_id, start_time DESC);

CREATE INDEX IF NOT EXISTS outings_group_start_time_idx
  ON public.outings (group_id, start_time DESC);

CREATE INDEX IF NOT EXISTS outings_status_start_time_idx
  ON public.outings (status, start_time DESC);

CREATE INDEX IF NOT EXISTS outing_attendees_user_status_outing_idx
  ON public.outing_attendees (user_id, status, outing_id);

CREATE INDEX IF NOT EXISTS group_members_user_group_idx
  ON public.group_members (user_id, group_id);

-- CHAT
CREATE INDEX IF NOT EXISTS messages_conversation_created_at_idx
  ON public.messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS conversation_participants_user_conversation_idx
  ON public.conversation_participants (user_id, conversation_id);

-- IDENTITY / LOOKUPS
CREATE INDEX IF NOT EXISTS profiles_city_idx
  ON public.profiles (city);

CREATE INDEX IF NOT EXISTS activities_category_idx
  ON public.activities (category);

-- Constraints for predictable data quality
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_username_format_chk'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_username_format_chk
      CHECK (username IS NULL OR username ~ '^[a-z0-9_]{3,20}$');
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'outings_max_attendees_chk'
      AND conrelid = 'public.outings'::regclass
  ) THEN
    ALTER TABLE public.outings
      ADD CONSTRAINT outings_max_attendees_chk
      CHECK (max_attendees IS NULL OR max_attendees >= 2);
  END IF;
END;
$$;
