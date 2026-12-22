ALTER TABLE public.outing_attendees
  ADD COLUMN IF NOT EXISTS is_mod boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS checked_in_at timestamptz;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS outing_phase text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'posts_outing_phase_check'
  ) THEN
    ALTER TABLE public.posts
      ADD CONSTRAINT posts_outing_phase_check CHECK (outing_phase IS NULL OR outing_phase IN ('pre', 'post'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_post_outing_phase_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o_start timestamptz;
  o_end timestamptz;
  o_host uuid;
  o_cutoff timestamptz;
  is_verified boolean;
BEGIN
  IF NEW.outing_id IS NULL THEN
    NEW.outing_phase := NULL;
    RETURN NEW;
  END IF;

  SELECT start_time, end_time, host_id INTO o_start, o_end, o_host
  FROM public.outings WHERE id = NEW.outing_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  o_cutoff := coalesce(o_end, o_start);
  IF o_cutoff IS NOT NULL AND now() < o_cutoff THEN
    IF NEW.outing_phase = 'post' THEN
      RAISE EXCEPTION 'Post-outing recaps unlock after the outing ends.' USING ERRCODE = '22023';
    END IF;
    NEW.outing_phase := 'pre';
    RETURN NEW;
  END IF;

  is_verified := (NEW.user_id = o_host) OR EXISTS (
    SELECT 1 FROM public.outing_attendees a
    WHERE a.outing_id = NEW.outing_id
      AND a.user_id = NEW.user_id
      AND a.status = 'attended'
  );

  IF is_verified THEN
    NEW.outing_phase := 'post';
  ELSIF NEW.outing_phase = 'post' THEN
    RAISE EXCEPTION 'Check in to the outing to post a verified recap.' USING ERRCODE = '22023';
  ELSE
    NEW.outing_phase := coalesce(NEW.outing_phase, 'pre');
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER posts_outing_phase_guard
  BEFORE INSERT OR UPDATE OF outing_id, outing_phase ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_post_outing_phase_v1();

CREATE OR REPLACE FUNCTION public.check_in_outing_v1(
  p_outing bigint,
  p_member uuid DEFAULT NULL,
  p_lat float8 DEFAULT NULL,
  p_lng float8 DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, pg_temp
AS $$
DECLARE
  caller uuid := auth.uid();
  target_uid uuid := coalesce(p_member, caller);
  event public.outings%ROWTYPE;
  caller_is_mod boolean := false;
  target_status public.attendance_status;
  win_start timestamptz;
  win_end timestamptz;
  near_venue boolean := false;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO event FROM public.outings WHERE id = p_outing;
  IF NOT FOUND OR event.status = 'cancelled' THEN
    RETURN jsonb_build_object('status', 'unavailable');
  END IF;

  win_start := event.start_time - interval '30 minutes';
  win_end := coalesce(event.end_time, event.start_time) + interval '4 hours';

  IF p_member IS NULL THEN
    IF now() < win_start THEN
      RETURN jsonb_build_object('status', 'too_early');
    END IF;
    IF now() > win_end THEN
      RETURN jsonb_build_object('status', 'closed');
    END IF;
    IF caller = event.host_id THEN
      RETURN jsonb_build_object('status', 'attended', 'xp', 0);
    END IF;
    SELECT status INTO target_status FROM public.outing_attendees
    WHERE outing_id = p_outing AND user_id = caller;
    IF target_status = 'attended' THEN
      RETURN jsonb_build_object('status', 'already', 'xp', 0);
    END IF;
    IF target_status IS DISTINCT FROM 'going' THEN
      RETURN jsonb_build_object('status', 'not_going');
    END IF;

    IF event.location IS NULL THEN
      near_venue := true;
    ELSIF p_lat IS NOT NULL AND p_lng IS NOT NULL
      AND abs(p_lat) <= 90 AND abs(p_lng) <= 180 THEN
      near_venue := st_dwithin(
        event.location,
        st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
        1500
      );
    END IF;

    IF NOT near_venue THEN
      RETURN jsonb_build_object('status', 'needs_host');
    END IF;

    UPDATE public.outing_attendees
      SET status = 'attended', checked_in_at = now()
      WHERE outing_id = p_outing AND user_id = caller;
    RETURN jsonb_build_object('status', 'attended', 'xp', 35);
  END IF;

  SELECT coalesce(is_mod, false) INTO caller_is_mod
  FROM public.outing_attendees WHERE outing_id = p_outing AND user_id = caller;
  IF caller IS DISTINCT FROM event.host_id AND NOT caller_is_mod THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;
  IF now() < win_start THEN
    RETURN jsonb_build_object('status', 'too_early');
  END IF;

  UPDATE public.outing_attendees
    SET status = 'attended', checked_in_at = now()
    WHERE outing_id = p_outing AND user_id = target_uid AND status IN ('going', 'attended');
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_going');
  END IF;
  RETURN jsonb_build_object('status', 'attended', 'xp', 35);
END;
$$;

CREATE OR REPLACE FUNCTION public.check_in_all_outing_v1(p_outing bigint) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller uuid := auth.uid();
  event public.outings%ROWTYPE;
  caller_is_mod boolean := false;
  updated_count integer := 0;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO event FROM public.outings WHERE id = p_outing;
  IF NOT FOUND OR event.status = 'cancelled' THEN RETURN 0; END IF;
  SELECT coalesce(is_mod, false) INTO caller_is_mod
  FROM public.outing_attendees WHERE outing_id = p_outing AND user_id = caller;
  IF caller IS DISTINCT FROM event.host_id AND NOT caller_is_mod THEN
    RAISE EXCEPTION 'Only the host or a mod can verify attendance';
  END IF;
  IF now() < event.start_time - interval '30 minutes' THEN
    RAISE EXCEPTION 'Check-in opens 30 minutes before start time';
  END IF;

  UPDATE public.outing_attendees
    SET status = 'attended', checked_in_at = now()
    WHERE outing_id = p_outing AND status = 'going';
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_outing_mod_v1(
  p_outing bigint,
  p_member uuid,
  p_is_mod boolean
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller uuid := auth.uid();
  event_host uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT host_id INTO event_host FROM public.outings WHERE id = p_outing;
  IF NOT FOUND OR event_host IS DISTINCT FROM caller THEN
    RAISE EXCEPTION 'Only the host can assign mods';
  END IF;
  UPDATE public.outing_attendees
    SET is_mod = p_is_mod
    WHERE outing_id = p_outing AND user_id = p_member AND status IN ('going', 'attended');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_outing_checkin_roster_v1(p_outing bigint)
RETURNS TABLE(
  user_id uuid,
  display_name text,
  avatar_url text,
  status text,
  is_mod boolean,
  checked_in_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    oa.user_id,
    coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), nullif(p.name, ''), p.username, 'Member') AS display_name,
    p.avatar_url,
    oa.status::text,
    coalesce(oa.is_mod, false) AS is_mod,
    oa.checked_in_at
  FROM public.outing_attendees oa
  JOIN public.profiles p ON p.id = oa.user_id
  WHERE oa.outing_id = p_outing
    AND oa.status IN ('going', 'attended', 'missed')
    AND outing_access_private.can_read_roster(p_outing)
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id, b.blocked_id) IN ((oa.user_id, (SELECT auth.uid())), ((SELECT auth.uid()), oa.user_id))
    )
  ORDER BY (oa.status = 'attended') DESC, oa.is_mod DESC, p.id ASC;
$$;

REVOKE ALL ON FUNCTION public.check_in_outing_v1(bigint, uuid, float8, float8),
  public.check_in_all_outing_v1(bigint),
  public.set_outing_mod_v1(bigint, uuid, boolean),
  public.get_outing_checkin_roster_v1(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_in_outing_v1(bigint, uuid, float8, float8),
  public.check_in_all_outing_v1(bigint),
  public.set_outing_mod_v1(bigint, uuid, boolean),
  public.get_outing_checkin_roster_v1(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION outing_access_private.get_my_profile_stats()
RETURNS TABLE(
  points integer,
  skill_level text,
  sessions integer,
  streak integer,
  city_rank integer,
  attended_count bigint,
  recent jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  WITH me AS (
    SELECT p.id, coalesce(p.points, 0) AS stored_points, nullif(btrim(p.city), '') AS city
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
  ),
  hosted AS (
    SELECT o.id, o.title, coalesce(o.end_time, o.start_time) AS occurred_at
    FROM public.outings o, me
    WHERE o.host_id = me.id
      AND o.status <> 'cancelled'
      AND coalesce(o.end_time, o.start_time) <= now()
      AND EXISTS (
        SELECT 1 FROM public.outing_attendees a
        WHERE a.outing_id = o.id AND a.status = 'attended' AND a.user_id <> me.id
      )
  ),
  attended AS (
    SELECT o.id, o.title, coalesce(a.checked_in_at, o.end_time, o.start_time, o.created_at) AS occurred_at
    FROM public.outing_attendees a
    JOIN public.outings o ON o.id = a.outing_id
    CROSS JOIN me
    WHERE a.user_id = me.id
      AND a.status = 'attended'
      AND o.host_id <> me.id
      AND o.status <> 'cancelled'
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((me.id, o.host_id), (o.host_id, me.id))
      )
  ),
  my_posts AS (
    SELECT p.id, p.created_at AS occurred_at, (p.outing_phase = 'post') AS is_recap
    FROM public.posts p, me
    WHERE p.user_id = me.id
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM hosted) AS hosted_cnt,
      (SELECT count(*) FROM attended) AS attended_cnt,
      (SELECT count(*) FROM my_posts WHERE is_recap) AS recap_cnt,
      (SELECT count(*) FROM my_posts WHERE NOT is_recap) AS regular_post_cnt
  ),
  xp AS (
    SELECT
      greatest(
        coalesce((SELECT stored_points FROM me), 0),
        ((c.hosted_cnt * 60) + (c.attended_cnt * 35) + (c.recap_cnt * 20) + (c.regular_post_cnt * 5))::integer
      ) AS total_points,
      (c.hosted_cnt + c.attended_cnt)::integer AS total_sessions,
      c.attended_cnt
    FROM counts c
  ),
  active_days AS (
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM hosted
    UNION
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM attended
    UNION
    SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM my_posts
  ),
  numbered_days AS (
    SELECT d, (CURRENT_DATE - d) AS gap,
           row_number() OVER (ORDER BY d DESC) AS rn
    FROM active_days
  ),
  streak_calc AS (
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM numbered_days WHERE gap IN (0, 1)) THEN
        (SELECT count(*)::integer FROM numbered_days nd
         WHERE nd.gap - (SELECT min(gap) FROM numbered_days WHERE gap IN (0, 1)) = nd.rn - 1)
      ELSE 0
    END AS streak
  ),
  city_peers AS (
    SELECT pr.id,
           greatest(
             coalesce(pr.points, 0),
             (
               (SELECT count(*) FROM public.outings ho
                WHERE ho.host_id = pr.id AND ho.status <> 'cancelled'
                  AND coalesce(ho.end_time, ho.start_time) <= now()
                  AND EXISTS (SELECT 1 FROM public.outing_attendees oa2 WHERE oa2.outing_id = ho.id AND oa2.status = 'attended' AND oa2.user_id <> pr.id)) * 60
               + (SELECT count(*) FROM public.outing_attendees oa JOIN public.outings ao ON ao.id = oa.outing_id
                  WHERE oa.user_id = pr.id AND oa.status = 'attended' AND ao.host_id <> pr.id AND ao.status <> 'cancelled'
                    AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE (b.blocker_id, b.blocked_id) IN ((pr.id, ao.host_id), (ao.host_id, pr.id)))) * 35
               + (SELECT count(*) FROM public.posts po WHERE po.user_id = pr.id AND po.outing_phase = 'post') * 20
               + (SELECT count(*) FROM public.posts po WHERE po.user_id = pr.id AND po.outing_phase IS DISTINCT FROM 'post') * 5
             )::integer
           ) AS peer_points
    FROM public.profiles pr, me
    WHERE me.city IS NOT NULL
      AND lower(btrim(pr.city)) = lower(me.city)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id, b.blocked_id) IN ((me.id, pr.id), (pr.id, me.id))
      )
  ),
  rank_calc AS (
    SELECT CASE
      WHEN (SELECT city FROM me) IS NULL THEN NULL
      ELSE (
        SELECT (1 + count(*))::integer
        FROM city_peers cp, me, xp
        WHERE cp.id <> me.id AND cp.peer_points > xp.total_points
      )
    END AS city_rank
  ),
  recent_items AS (
    SELECT * FROM (
      SELECT 'Hosted ' || title AS label, '+60 XP' AS xp, occurred_at FROM hosted
      UNION ALL
      SELECT 'Checked in · ' || title AS label, '+35 XP' AS xp, occurred_at FROM attended
      UNION ALL
      SELECT CASE WHEN is_recap THEN 'Verified recap' ELSE 'Posted update' END AS label,
             CASE WHEN is_recap THEN '+20 XP' ELSE '+5 XP' END AS xp, occurred_at FROM my_posts
    ) items
    ORDER BY occurred_at DESC
    LIMIT 10
  )
  SELECT
    xp.total_points AS points,
    CASE
      WHEN xp.total_points >= 1500 THEN 'Legend'
      WHEN xp.total_points >= 700 THEN 'Captain'
      WHEN xp.total_points >= 300 THEN 'Connector'
      WHEN xp.total_points >= 100 THEN 'Regular'
      ELSE 'Explorer'
    END AS skill_level,
    xp.total_sessions AS sessions,
    sc.streak,
    rc.city_rank,
    xp.attended_cnt AS attended_count,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object('label', r.label, 'xp', r.xp) ORDER BY r.occurred_at DESC)
      FROM recent_items r
    ), '[]'::jsonb) AS recent
  FROM xp, streak_calc sc, rank_calc rc;
$$;

CREATE OR REPLACE FUNCTION public.get_feed_v2(
  p_user_id UUID,
  p_lat FLOAT DEFAULT NULL,
  p_lng FLOAT DEFAULT NULL,
  p_radius_m FLOAT DEFAULT 50000,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id BIGINT,
  user_id UUID,
  text TEXT,
  activity_id TEXT,
  outing_id BIGINT,
  outing_phase TEXT,
  media_url TEXT,
  media_kind public.media_kind,
  location_name TEXT,
  location GEOGRAPHY(POINT, 4326),
  created_at TIMESTAMPTZ,
  author_name TEXT,
  author_avatar_url TEXT,
  relevancy_score FLOAT,
  likes_count INTEGER,
  comments_count INTEGER,
  liked_by_me BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.user_id,
    p.text,
    p.activity_id,
    p.outing_id,
    p.outing_phase,
    p.media_url,
    p.media_kind,
    p.location_name,
    p.location,
    p.created_at,
    pr.name AS author_name,
    pr.avatar_url AS author_avatar_url,
    public.calculate_content_score(
      p_user_id,
      p.activity_id,
      p.location,
      p_lat,
      p_lng,
      COALESCE(lk.likes_count, 0),
      COALESCE(cm.comments_count, 0),
      p.created_at
    ) AS relevancy_score,
    COALESCE(lk.likes_count, 0) AS likes_count,
    COALESCE(cm.comments_count, 0) AS comments_count,
    COALESCE(me.liked_by_me, false) AS liked_by_me
  FROM public.posts p
  JOIN public.profiles pr
    ON p.user_id = pr.id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INT AS likes_count
    FROM public.post_likes pl
    WHERE pl.post_id = p.id
  ) lk ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::INT AS comments_count
    FROM public.post_comments pc
    WHERE pc.post_id = p.id
  ) cm ON TRUE
  LEFT JOIN LATERAL (
    SELECT TRUE AS liked_by_me
    FROM public.post_likes pl_me
    WHERE pl_me.post_id = p.id
      AND pl_me.user_id = p_user_id
    LIMIT 1
  ) me ON TRUE
  ORDER BY relevancy_score DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_feed_v2(UUID, FLOAT, FLOAT, FLOAT, INTEGER, INTEGER) TO authenticated;

NOTIFY pgrst, 'reload schema';
