INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('story-media','story-media',false,47185920,ARRAY['image/jpeg','image/png','video/mp4','video/quicktime']);

CREATE TABLE outing_chat_private.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now()+interval '1 hour'),
  deleted_at timestamptz,
  kind text CHECK (kind IN ('photo','video')),
  duration_seconds double precision CHECK (duration_seconds > 0 AND duration_seconds <= 120),
  CHECK (published_at IS NULL OR (kind IS NOT NULL AND ((kind='video') = (duration_seconds IS NOT NULL)))),
  area text CHECK (char_length(area) <= 100)
);
REVOKE ALL ON outing_chat_private.stories FROM PUBLIC,anon,authenticated;
CREATE INDEX stories_expiry ON outing_chat_private.stories(expires_at);
CREATE INDEX stories_author ON outing_chat_private.stories(author,published_at DESC);

CREATE FUNCTION public.reserve_story_v1() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE owner_id uuid:=auth.uid(); story_id uuid;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to post a story'; END IF;
  INSERT INTO outing_chat_private.stories(author) VALUES(owner_id) RETURNING id INTO story_id;
  RETURN story_id;
END $$;

CREATE FUNCTION public.can_upload_story_v1(object_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT FROM outing_chat_private.stories s
    WHERE s.author=auth.uid() AND object_path=s.author::text||'/'||s.id::text
    AND s.published_at IS NULL AND s.deleted_at IS NULL AND s.expires_at>now());
$$;
CREATE POLICY "Upload reserved story photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='story-media' AND owner_id=(SELECT auth.uid())::text AND public.can_upload_story_v1(name));

CREATE FUNCTION public.publish_story_v1(p_id uuid,p_author uuid,p_kind text,p_duration double precision,p_area text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE story outing_chat_private.stories%ROWTYPE;
BEGIN
  SELECT * INTO story FROM outing_chat_private.stories WHERE id=p_id AND author=p_author FOR UPDATE;
  IF NOT FOUND OR story.deleted_at IS NOT NULL OR story.expires_at<=now() THEN RAISE EXCEPTION 'Story unavailable'; END IF;
  IF story.published_at IS NOT NULL THEN RETURN; END IF;
  IF NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='story-media'
      AND name=story.author::text||'/'||story.id::text AND owner_id=story.author::text)
    THEN RAISE EXCEPTION 'Upload the story photo first'; END IF;
  UPDATE outing_chat_private.stories SET published_at=now(), expires_at=now()+interval '24 hours',
    kind=p_kind,duration_seconds=p_duration,area=nullif(left(trim(p_area),100),'') WHERE id=p_id;
END $$;

CREATE FUNCTION public.get_stories_v1(p_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid,author_id uuid,author_name text,avatar_url text,published_at timestamptz,expires_at timestamptz,area text,kind text,duration_seconds double precision)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT s.id,s.author,coalesce(nullif(p.name,''),nullif(p.username,''),'Member'),p.avatar_url,s.published_at,s.expires_at,s.area,s.kind,s.duration_seconds
  FROM outing_chat_private.stories s JOIN public.profiles p ON p.id=s.author
  WHERE auth.uid() IS NOT NULL AND s.published_at IS NOT NULL AND s.expires_at>now() AND s.deleted_at IS NULL
    AND (p_id IS NULL OR s.id=p_id)
    AND (s.author=auth.uid() OR (
      NOT EXISTS(SELECT FROM public.blocks b WHERE (b.blocker_id,b.blocked_id) IN ((s.author,auth.uid()),(auth.uid(),s.author)))
      AND (NOT EXISTS(SELECT FROM public.user_settings u WHERE u.user_id=s.author AND u.profile_private)
        OR EXISTS(SELECT FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=s.author AND f.status='accepted'))
    ))
  ORDER BY (s.author=auth.uid()) DESC,s.published_at DESC,s.id DESC LIMIT 100;
$$;

-- Dismiss immediately; bytes are deleted through the Storage API.
CREATE FUNCTION public.retire_story_v1(p_id uuid,p_draft_only boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE outing_chat_private.stories SET deleted_at=coalesce(deleted_at,now()),expires_at=least(expires_at,now())
    WHERE id=p_id AND author=auth.uid() AND (NOT p_draft_only OR published_at IS NULL);
  RETURN FOUND;
END $$;

CREATE FUNCTION public.expired_stories_v1() RETURNS TABLE(id uuid,author uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT s.id,s.author FROM outing_chat_private.stories s WHERE s.expires_at<=now() ORDER BY s.expires_at LIMIT 32;
$$;
CREATE FUNCTION public.forget_expired_stories_v1(p_ids uuid[]) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  DELETE FROM outing_chat_private.stories s WHERE s.id=ANY(p_ids) AND s.expires_at<=now();
$$;

REVOKE ALL ON FUNCTION public.reserve_story_v1(),public.can_upload_story_v1(text),
  public.get_stories_v1(uuid),public.retire_story_v1(uuid,boolean)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reserve_story_v1(),public.can_upload_story_v1(text),
  public.get_stories_v1(uuid),public.retire_story_v1(uuid,boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.publish_story_v1(uuid,uuid,text,double precision,text),public.expired_stories_v1(),public.forget_expired_stories_v1(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publish_story_v1(uuid,uuid,text,double precision,text),public.expired_stories_v1(),public.forget_expired_stories_v1(uuid[]) TO service_role;
