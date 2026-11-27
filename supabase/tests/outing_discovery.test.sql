BEGIN;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(5);
CREATE TEMP TABLE venue_fixture AS SELECT gen_random_uuid() host, gen_random_uuid() guest, gen_random_uuid() invited;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT id,'{}'::jsonb FROM venue_fixture f
  CROSS JOIN LATERAL unnest(ARRAY[f.host,f.guest,f.invited]) AS id;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',host::text,true) FROM venue_fixture; END $$;
-- Seed an outing from before the premium creation gate.
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE venue_id AS SELECT (public.create_outing_v1('Pinned venue test','coffee','Pin Test','Cafe @ 18.52, 73.85',
  'Bring water', now()+interval '2 days',2,true,'host_review',ARRAY[(SELECT invited FROM venue_fixture)],ARRAY[]::bigint[],'pin-test')->>'outing_id')::bigint id;
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
GRANT SELECT ON venue_id,venue_fixture TO authenticated;
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM public.set_my_location_v1(18.52,73.86,'Pune'); END $$;
SELECT ok((SELECT distance_m BETWEEN 1000 AND 1100 FROM public.get_my_outing_distances_v1(ARRAY[(SELECT id FROM venue_id)])),
  'distance uses the actual venue pin and the viewer saved point');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',guest::text,true) FROM venue_fixture;
  PERFORM public.set_my_location_v1(18.52,73.86,'Pune'); END $$;
SELECT is((SELECT count(*)::int FROM public.get_my_outing_distances_v1(ARRAY[(SELECT id FROM venue_id)])),
  0,'private outing distances respect row visibility');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',host::text,true) FROM venue_fixture; END $$;
UPDATE public.outings SET location_name='Different cafe in Pune' WHERE id=(SELECT id FROM venue_id);
SELECT is((SELECT count(*)::int FROM public.get_my_outing_distances_v1(ARRAY[(SELECT id FROM venue_id)])),
  0,'replacing a pin with an address clears the old coordinates');
UPDATE public.outings SET location_name='0, 0' WHERE id=(SELECT id FROM venue_id);
SELECT ok((SELECT location IS NOT NULL AND st_y(location::geometry)=0 AND st_x(location::geometry)=0 FROM public.outings WHERE id=(SELECT id FROM venue_id)),'zero coordinates are valid');
SELECT throws_ok('UPDATE public.outings SET location_name=''99, 0'' WHERE id=(SELECT id FROM venue_id)',
  '22023','Venue coordinates are outside the valid range','invalid latitude is rejected');
SELECT * FROM finish();
ROLLBACK;
