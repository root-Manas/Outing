BEGIN;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(9);

CREATE TEMP TABLE outing_fixture AS
  SELECT gen_random_uuid() AS host, gen_random_uuid() AS guest, gen_random_uuid() AS other_user;
INSERT INTO auth.users(id,raw_user_meta_data)
  SELECT id, '{"full_name":"Outing test user"}'::jsonb FROM outing_fixture f
  CROSS JOIN LATERAL unnest(ARRAY[f.host,f.guest,f.other_user]) AS id;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT host::text FROM outing_fixture),true); END $$;

-- Seed legacy private rows that predate the premium creation gate.
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE created AS SELECT public.create_outing_v1('Outing lifecycle test','coffee','Test Crew','Park',
  'Bring water', now()+interval '2 days', 2, true,'host_review', ARRAY[guest,guest,host], ARRAY[]::bigint[], 'private-1') AS result
  FROM outing_fixture;

ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
SELECT is((SELECT (result->>'invited_count')::int FROM created),1,'self and repeated invitations are excluded');
SELECT is((SELECT public.create_outing_v1('Outing lifecycle test','coffee','Test Crew','Park',
  'Bring water', now()+interval '2 days',2,true,'host_review',ARRAY[guest],ARRAY[]::bigint[],'private-1') FROM outing_fixture),
  (SELECT result FROM created),'retry returns original IDs and invitation count');
SELECT is((SELECT count(*)::int FROM public.outing_attendees a, created c WHERE a.outing_id=(c.result->>'outing_id')::bigint),2,
  'host and guest have durable participation records');

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT other_user::text FROM outing_fixture),true); END $$;
SELECT is((SELECT public.change_outing_attendance_v1((result->>'outing_id')::bigint) FROM created),'blocked','unknown user cannot join a private outing');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT guest::text FROM outing_fixture),true); END $$;
SELECT is((SELECT public.change_outing_attendance_v1((result->>'outing_id')::bigint) FROM created),'confirmed','invited user may join');
SELECT is((SELECT public.change_outing_attendance_v1((result->>'outing_id')::bigint) FROM created),'already','a repeated RSVP keeps the same seat');

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT host::text FROM outing_fixture),true); END $$;
CREATE TEMP TABLE reviewed AS SELECT (public.create_outing_v1('Public reviewed outing','coffee','Review crew','Park',
 '',now()+interval '1 day',2,false,'host_review',ARRAY[]::uuid[],ARRAY[]::bigint[],'review-1')->>'outing_id')::bigint AS id;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT guest::text FROM outing_fixture),true); END $$;
SELECT is((SELECT public.change_outing_attendance_v1(id) FROM reviewed),'pending','public host-review outing accepts requests');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT host::text FROM outing_fixture),true); END $$;
SELECT is((SELECT public.change_outing_attendance_v1(id,guest,true) FROM reviewed,outing_fixture),'confirmed','host approves a real pending member');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT other_user::text FROM outing_fixture),true); END $$;
SELECT is((SELECT public.change_outing_attendance_v1(id) FROM reviewed),'full','host and approved member fill capacity');

SELECT * FROM finish();
ROLLBACK;
