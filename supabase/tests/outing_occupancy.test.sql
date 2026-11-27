BEGIN;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(7);
CREATE TEMP TABLE occupants AS SELECT gen_random_uuid() AS host, gen_random_uuid() AS guest, gen_random_uuid() AS outsider;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT uid,'{}'::jsonb FROM occupants
  CROSS JOIN LATERAL unnest(ARRAY[host,guest,outsider]) AS uid;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT host::text FROM occupants),true); END $$;
CREATE TEMP TABLE capacity_fixture AS SELECT (public.create_outing_v1('Capacity test','coffee','Capacity crew','The park',
   '',now()+interval '2 days',100,false,'instant',ARRAY[]::uuid[],ARRAY[]::bigint[],'capacity-test')->>'outing_id')::bigint AS id;
SELECT is((SELECT 100-attendance_count FROM get_outing_occupancy_v1(ARRAY[(SELECT id FROM capacity_fixture)])),99::bigint,'the host uses the first place');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT guest::text FROM occupants),true); END $$;
SELECT is((SELECT public.change_outing_attendance_v1(id) FROM capacity_fixture),'confirmed','a second account joins');
SELECT is((SELECT 100-attendance_count FROM get_outing_occupancy_v1(ARRAY[(SELECT id FROM capacity_fixture)])),98::bigint,'second account occupies the next place');
SELECT is((SELECT (o->>'attendance_count')::int FROM jsonb_array_elements(get_bootstrap_state_v1()->'outings') o
  WHERE (o->>'id')::bigint=(SELECT id FROM capacity_fixture)),2,'member bootstrap sees both registrations');
SELECT is((SELECT attendance_count FROM get_public_outings_v2(500) WHERE id=(SELECT id FROM capacity_fixture)),2::bigint,'directory sees both registrations');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT outsider::text FROM occupants),true); END $$;
SELECT is((SELECT attendance_count FROM get_outing_occupancy_v1(ARRAY[(SELECT id FROM capacity_fixture)])),2::bigint,'public counts are independent of viewer membership');
-- Seed legacy private rows that predate the premium creation gate.
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
UPDATE public.outings SET is_private=true WHERE id=(SELECT id FROM capacity_fixture);
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;

SELECT is((SELECT count(*) FROM get_outing_occupancy_v1(ARRAY[(SELECT id FROM capacity_fixture)])),0::bigint,'private counts are hidden from outsiders');
SELECT * FROM finish();
ROLLBACK;
