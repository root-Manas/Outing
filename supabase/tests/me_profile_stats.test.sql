BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT no_plan();

CREATE TEMP TABLE members AS SELECT n, gen_random_uuid() uid FROM generate_series(1, 3) n;
INSERT INTO auth.users(id, raw_user_meta_data, created_at)
  SELECT uid, '{}', '2024-01-01' FROM members;
UPDATE public.profiles p
  SET name = 'Member ' || m.n, city = 'Mumbai', points = CASE WHEN m.n = 2 THEN 500 ELSE 0 END
  FROM members m WHERE m.uid = p.id;

CREATE TEMP TABLE hosted_events AS
  WITH inserted AS (
    INSERT INTO public.outings(title, host_id, start_time, max_attendees, status, join_mode, is_private)
    SELECT 'Hosted ' || n, (SELECT uid FROM members WHERE n = 1), now() + (n || ' days')::interval, 8, 'upcoming', 'instant', false
    FROM generate_series(1, 2) n
    RETURNING id, title
  ) SELECT * FROM inserted;

CREATE TEMP TABLE peer_events AS
  WITH inserted AS (
    INSERT INTO public.outings(title, host_id, start_time, max_attendees, status, join_mode, is_private)
    SELECT 'Peer ' || n, (SELECT uid FROM members WHERE n = 2), now() + (n || ' hours')::interval, 10,
      (CASE WHEN n = 23 THEN 'cancelled' ELSE 'upcoming' END)::public.outing_status, 'instant', false
    FROM generate_series(1, 23) n
    RETURNING id, title
  ) SELECT * FROM inserted;

INSERT INTO public.outing_attendees(outing_id, user_id, status)
  SELECT id, (SELECT uid FROM members WHERE n = 1),
    CASE WHEN title = 'Peer 22' THEN 'invited'::public.attendance_status ELSE 'going'::public.attendance_status END
  FROM peer_events;

INSERT INTO public.posts(user_id, text, created_at)
  SELECT (SELECT uid FROM members WHERE n = 1), 'My post ' || n, now()
  FROM generate_series(1, 2) n;

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_my_profile_stats_v1()', 'EXECUTE'),
  'anonymous cannot execute get_my_profile_stats_v1'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.get_profile_attended_outings_v1(timestamptz,bigint)', 'EXECUTE'),
  'anonymous cannot execute get_profile_attended_outings_v1'
);

GRANT SELECT ON members TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', (SELECT uid::text FROM members WHERE n = 1), true);

CREATE TEMP TABLE my_stats AS SELECT * FROM public.get_my_profile_stats_v1();
SELECT is((SELECT attended_count FROM my_stats), 21::bigint, 'attended_count excludes invited and cancelled outings');
SELECT is((SELECT sessions FROM my_stats), 23::integer, 'sessions sums hosted and attended outings');
SELECT is((SELECT points FROM my_stats), (2 * 50 + 21 * 30 + 2 * 15)::integer, 'points reflect hosted, attended, and posts');
SELECT is((SELECT skill_level FROM my_stats), 'elite', 'skill_level matches computed XP threshold');
SELECT is((SELECT city_rank FROM my_stats), 1::integer, 'city_rank orders members within the same city');
SELECT ok(jsonb_array_length((SELECT recent FROM my_stats)) = 10, 'recent XP events are capped at 10');

CREATE TEMP TABLE attended_first AS SELECT * FROM public.get_profile_attended_outings_v1();
SELECT is((SELECT count(*) FROM attended_first), 20::bigint, 'attended first page is bounded to 20');
SELECT is(
  (SELECT count(*) FROM public.get_profile_attended_outings_v1(
    (SELECT min(start_time) FROM attended_first),
    (SELECT min(id) FROM attended_first)
  )),
  1::bigint,
  'attended second page returns remaining outing'
);

RESET ROLE;
SELECT * FROM finish();
