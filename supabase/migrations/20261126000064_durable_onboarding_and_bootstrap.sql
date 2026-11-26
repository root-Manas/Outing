-- Activities are editable preferences. A completed onboarding survives later edits.
CREATE TABLE outing_access_private.onboarding_completions (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE outing_access_private.onboarding_completions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON outing_access_private.onboarding_completions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON outing_access_private.onboarding_completions TO authenticated;
CREATE POLICY read_own_completion ON outing_access_private.onboarding_completions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- The same qualification applies to the backfill and to old and new client writes.
CREATE VIEW outing_access_private.ready_onboarding WITH (security_invoker=true) AS
SELECT p.id FROM public.profiles p
WHERE nullif(btrim(p.phone),'') IS NOT NULL AND nullif(btrim(p.username),'') IS NOT NULL
  AND p.age IS NOT NULL AND nullif(btrim(p.gender),'') IS NOT NULL
  AND (p.location IS NOT NULL OR nullif(btrim(p.city),'') IS NOT NULL)
  AND EXISTS (SELECT FROM public.user_activities a WHERE a.user_id=p.id);
REVOKE ALL ON outing_access_private.ready_onboarding FROM PUBLIC, anon, authenticated;
INSERT INTO outing_access_private.onboarding_completions(user_id)
SELECT id FROM outing_access_private.ready_onboarding;

CREATE FUNCTION outing_access_private.record_onboarding_completion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE owner_id uuid;
BEGIN
  IF TG_TABLE_NAME='profiles' THEN owner_id := NEW.id; ELSE owner_id := NEW.user_id; END IF;
  INSERT INTO outing_access_private.onboarding_completions(user_id)
    SELECT r.id FROM outing_access_private.ready_onboarding r WHERE r.id=owner_id
      AND NOT EXISTS (SELECT FROM outing_access_private.onboarding_completions c WHERE c.user_id=owner_id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION outing_access_private.record_onboarding_completion() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER record_onboarding_after_interest AFTER INSERT ON public.user_activities
  FOR EACH ROW EXECUTE FUNCTION outing_access_private.record_onboarding_completion();
CREATE TRIGGER record_onboarding_after_profile AFTER UPDATE ON public.profiles
  FOR EACH ROW WHEN (OLD.phone IS DISTINCT FROM NEW.phone OR OLD.username IS DISTINCT FROM NEW.username
    OR OLD.age IS DISTINCT FROM NEW.age OR OLD.gender IS DISTINCT FROM NEW.gender OR OLD.city IS DISTINCT FROM NEW.city
    OR OLD.location IS DISTINCT FROM NEW.location)
  EXECUTE FUNCTION outing_access_private.record_onboarding_completion();

-- Session routing reads only the owner's profile and interests. No groups,
-- outings or attendance counts are required to decide which screen to open.
CREATE FUNCTION public.get_my_onboarding_state_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT jsonb_build_object('profile',coalesce((SELECT to_jsonb(s) FROM (
    SELECT p.id,p.name,p.first_name,p.last_name,p.username,p.city,p.bio,p.phone,p.avatar_url,p.age,p.gender,
           public.st_y(p.location::public.geometry) AS latitude,public.st_x(p.location::public.geometry) AS longitude,
           c.completed_at AS onboarding_completed_at
    FROM public.profiles p LEFT JOIN outing_access_private.onboarding_completions c ON c.user_id=p.id
    WHERE p.id=(SELECT auth.uid())
  ) s),'{}'::jsonb),
  'activities', coalesce((SELECT jsonb_agg(jsonb_build_object('activity_id',a.activity_id) ORDER BY a.activity_id)
    FROM public.user_activities a WHERE a.user_id=(SELECT auth.uid())),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.get_my_onboarding_state_v1() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_onboarding_state_v1() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_bootstrap_state_v1()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_result JSONB;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  WITH
  memberships_cte AS MATERIALIZED (
    SELECT gm.group_id, gm.user_id FROM public.group_members gm WHERE gm.user_id=v_uid
  ),
  attendance_cte AS MATERIALIZED (
    SELECT oa.outing_id, oa.status, oa.user_id FROM public.outing_attendees oa WHERE oa.user_id=v_uid
  ),
  group_ids AS (
    SELECT id FROM public.groups WHERE host_id=v_uid UNION SELECT group_id FROM memberships_cte
  ),
  outing_ids AS (
    SELECT id FROM public.outings WHERE host_id=v_uid
    UNION
    SELECT a.outing_id FROM attendance_cte a JOIN public.outings o ON o.id=a.outing_id
    WHERE o.is_private IS FALSE OR a.status IN ('going','attended','invited','pending')
  ),
  groups_cte AS (
    SELECT
      g.id,
      g.name,
      g.activity_id,
      g.host_id,
      hp.name AS host_name,
      g.is_private,
      g.description,
      g.created_at
    FROM public.groups g
    LEFT JOIN public.profiles hp ON hp.id = g.host_id
    JOIN group_ids ids ON ids.id=g.id
    ORDER BY g.created_at DESC
  ),
  outings_cte AS (
    SELECT
      o.id,
      o.title,
      o.activity_id,
      o.group_id,
      o.start_time,
      o.max_attendees,
      o.is_private,
      (SELECT count(*) FROM public.outing_attendees a WHERE a.outing_id=o.id
         AND a.status IN ('going','attended')) AS attendance_count,
      o.location_name,
      public.st_y(o.location::public.geometry) AS venue_latitude,
      public.st_x(o.location::public.geometry) AS venue_longitude,
      o.join_mode,
      o.description,
      o.host_id,
      o.created_at
    FROM public.outings o
    JOIN outing_ids ids ON ids.id=o.id
    WHERE NOT EXISTS (SELECT FROM public.blocks b WHERE
      (b.blocker_id,b.blocked_id) IN ((v_uid,o.host_id),(o.host_id,v_uid)))
    ORDER BY o.created_at DESC
  )
  SELECT public.get_my_onboarding_state_v1() || jsonb_build_object(
    'groups', COALESCE((SELECT jsonb_agg(to_jsonb(groups_cte)) FROM groups_cte), '[]'::jsonb),
    'memberships', COALESCE((SELECT jsonb_agg(to_jsonb(memberships_cte)) FROM memberships_cte), '[]'::jsonb),
    'outings', COALESCE((SELECT jsonb_agg(to_jsonb(outings_cte)) FROM outings_cte), '[]'::jsonb),
    'attendance', COALESCE((SELECT jsonb_agg(to_jsonb(attendance_cte)) FROM attendance_cte), '[]'::jsonb)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;
CREATE OR REPLACE FUNCTION public.get_area_outings_v1(p_after timestamptz DEFAULT NULL, p_after_id bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  viewer uuid := auth.uid();
  origin public.geography;
  area text;
  packed jsonb;
  rows_json jsonb;
  from_cache boolean;
BEGIN
  IF viewer IS NULL THEN RAISE insufficient_privilege; END IF;
  IF (p_after IS NULL) <> (p_after_id IS NULL) OR p_after_id<=0 THEN
    RAISE EXCEPTION 'Invalid discovery cursor' USING ERRCODE='22023';
  END IF;
  -- Round the signed-in profile's saved point to a tenth of a degree. The
  -- extra 10 km around the 100 km area covers users near a cell edge.
  SELECT public.st_setsrid(public.st_makepoint(
      round(public.st_x(p.location::public.geometry)::numeric,1)::float8,
      round(public.st_y(p.location::public.geometry)::numeric,1)::float8),4326)::public.geography
    INTO origin FROM public.profiles p WHERE p.id=viewer AND p.location IS NOT NULL;
  area := coalesce(public.st_astext(origin::public.geometry),'global');
  from_cache := p_after IS NULL;
  IF from_cache THEN
    SELECT candidates INTO packed FROM outing_discovery_private.area_pages WHERE cell=area AND expires_at>clock_timestamp();
    IF packed IS NULL AND pg_try_advisory_xact_lock(hashtextextended(area,20947)) THEN
      SELECT candidates INTO packed FROM outing_discovery_private.area_pages WHERE cell=area AND expires_at>clock_timestamp();
      IF packed IS NULL THEN
        packed := outing_discovery_private.candidates(origin,NULL,NULL,NULL,65);
        DELETE FROM outing_discovery_private.area_pages
        WHERE cell IN (SELECT cell FROM outing_discovery_private.area_pages
          WHERE expires_at < now()-interval '5 minutes' AND cell<>area
          ORDER BY expires_at LIMIT 16 FOR UPDATE SKIP LOCKED);
        INSERT INTO outing_discovery_private.area_pages VALUES(area,clock_timestamp()+interval '60 seconds',packed)
          ON CONFLICT(cell) DO UPDATE SET expires_at=excluded.expires_at,candidates=excluded.candidates;
      END IF;
    ELSIF packed IS NULL THEN
      -- Another transaction is warming this area. Serve this viewer's page
      -- immediately without waiting for an unrelated request to commit.
      from_cache := false;
    END IF;
  END IF;
  LOOP
    IF NOT from_cache THEN packed := outing_discovery_private.candidates(origin,p_after,p_after_id,viewer,25); END IF;
    -- Titles, venues and permissions always come from current rows, including
    -- after an edit to private, a cancellation, or a block in either direction.
    SELECT coalesce(jsonb_agg(to_jsonb(card) ORDER BY card.start_time,card.id),'[]'::jsonb) INTO rows_json
      FROM (SELECT o.id,o.title,o.activity_id,o.group_id,o.start_time,o.max_attendees,o.location_name,
          o.join_mode,o.is_private,o.description,o.host_id,o.created_at,p.n AS attendance_count,
          public.st_y(o.location::public.geometry) AS venue_latitude,public.st_x(o.location::public.geometry) AS venue_longitude
        FROM jsonb_to_recordset(packed) AS p(id bigint,n bigint) JOIN public.outings o ON o.id=p.id
        WHERE o.status='upcoming' AND o.is_private IS FALSE AND o.start_time>=now()
          AND (origin IS NULL OR o.location IS NULL OR public.st_dwithin(o.location,origin,110000))
          AND NOT EXISTS (SELECT FROM public.blocks b WHERE
            (b.blocker_id,b.blocked_id) IN ((viewer,o.host_id),(o.host_id,viewer)))
        ORDER BY o.start_time,o.id LIMIT 25) card;
    EXIT WHEN NOT from_cache OR jsonb_array_length(packed)<65 OR jsonb_array_length(rows_json)=25;
    -- A viewer who blocked many hosts must still reach later eligible rows.
    from_cache := false;
  END LOOP;
  RETURN rows_json;
END;
$$;
NOTIFY pgrst,'reload schema';
