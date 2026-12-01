BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT no_plan();
CREATE TEMP TABLE place_users AS SELECT n,gen_random_uuid() uid FROM generate_series(1,4) n;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT uid,'{}'::jsonb FROM place_users;
CREATE TEMP TABLE place_events AS WITH events AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,status,join_mode,is_private,location_name)
  SELECT title,uid,now()+interval '4 days',8,'upcoming','instant',false,venue FROM (VALUES
    ('source',1,'North Gate @ 18.52121, 73.85431'), ('peer',1,'  NORTH-GATE @ 18.52122, 73.85432'),
    ('different shop',1,'Other Gate @ 18.52121, 73.85431'), ('other branch',1,'North Gate @ 19.52121, 73.85431'),
    ('address',1,'North Gate'), ('anonymous',1,'18.52121, 73.85431'), ('generic',1,'Pinned location @ 18.52121, 73.85431'),
    ('anonymous near',1,'18.52122, 73.85432'), ('blocked',3,'North Gate @ 18.52121, 73.85431'),
    ('reverse block',4,'North Gate @ 18.52121, 73.85431'), ('past',1,'North Gate @ 18.52121, 73.85431'),
    ('cancelled',1,'North Gate @ 18.52121, 73.85431'), ('private',1,'North Gate @ 18.52121, 73.85431')
  ) f(title,host,venue) JOIN place_users u ON u.n=f.host RETURNING id,title
) SELECT * FROM events;
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
UPDATE public.outings SET is_private=true WHERE id=(SELECT id FROM place_events WHERE title='private');
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
UPDATE public.outings SET start_time=now()-interval '1 day' WHERE id=(SELECT id FROM place_events WHERE title='past');
UPDATE public.outings SET status='cancelled' WHERE id=(SELECT id FROM place_events WHERE title='cancelled');
CREATE TEMP VIEW keys AS SELECT e.*,l.place_id FROM place_events e LEFT JOIN outing_places_private.outing_places l ON l.outing_id=e.id;
SELECT is((SELECT place_id FROM keys WHERE title='source'),(SELECT place_id FROM keys WHERE title='peer'),'case, spacing, punctuation and small pin variations resolve together');
SELECT is((SELECT place_id FROM outing_places_private.resolve_pin(U&'Jose\0301 @ 18.52121, 73.85431', NULL)),
          (SELECT place_id FROM outing_places_private.resolve_pin(U&'Jos\00E9 @ 18.52121, 73.85431', NULL)),
          'Unicode composed and decomposed labels share a place');
SELECT isnt((SELECT place_id FROM keys WHERE title='source'),(SELECT place_id FROM keys WHERE title='other branch'),'distant branch is distinct');
SELECT isnt((SELECT place_id FROM keys WHERE title='source'),(SELECT place_id FROM keys WHERE title='different shop'),'different businesses sharing a building are distinct');
SELECT is((SELECT place_id FROM keys WHERE title='address'),NULL::bytea,'unconfirmed text is unlinked');
SELECT is((SELECT place_id FROM keys WHERE title='anonymous'),(SELECT place_id FROM keys WHERE title='generic'),'generic labels use anonymous location identity');
SELECT isnt((SELECT place_id FROM keys WHERE title='anonymous'),(SELECT place_id FROM keys WHERE title='anonymous near'),'anonymous nearby coordinates stay distinct');
SELECT is((SELECT location_name FROM public.outings WHERE id=(SELECT id FROM keys WHERE title='peer')),'  NORTH-GATE @ 18.52122, 73.85432','authored label and exact pin survive resolution');
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT a.uid,b.uid FROM place_users a,place_users b WHERE (a.n,b.n) IN ((2,3),(4,2));
GRANT SELECT ON place_events,place_users TO authenticated;
SELECT ok(NOT has_schema_privilege('authenticated','outing_places_private','usage'),'place index is private');
SELECT ok(NOT has_function_privilege('anon','public.get_related_place_outings_v1(bigint)','execute'),'anonymous clients cannot request suggestions');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT throws_ok($$SELECT * FROM public.get_related_place_outings_v1(1)$$,'42501',NULL,'signed in subject required');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM place_users WHERE n=2),true);
SELECT is((SELECT array_agg(title) FROM public.get_related_place_outings_v1((SELECT id FROM place_events WHERE title='source'))),ARRAY['peer'],'only eligible upcoming related outings returned');
SELECT is((SELECT count(*)::integer FROM public.get_related_place_outings_v1((SELECT id FROM place_events WHERE title='blocked'))),0,'inaccessible source never returns related outings');
SELECT is((SELECT count(*)::integer FROM public.get_related_place_outings_v1((SELECT id FROM place_events WHERE title='private'))),0,'private source cannot be used to infer the venue');
RESET ROLE;
UPDATE public.outings SET location_name='Just an address' WHERE id=(SELECT id FROM keys WHERE title='peer');
SELECT is((SELECT place_id FROM keys WHERE title='peer'),NULL::bytea,'editing to unconfirmed text detaches the old place');
UPDATE public.outings SET location_name='North Gate @ 19.52121, 73.85431' WHERE id=(SELECT id FROM keys WHERE title='peer');
SELECT is((SELECT place_id FROM keys WHERE title='peer'),(SELECT place_id FROM keys WHERE title='other branch'),'editing the pin links the matching new place');
DELETE FROM public.outings WHERE id=(SELECT id FROM keys WHERE title='anonymous near');
SELECT ok(NOT EXISTS(SELECT FROM outing_places_private.places WHERE label_key='' AND latitude=18.52122 AND longitude=73.85432),'deleting the last linked outing removes that place');
INSERT INTO public.outings(title,host_id,start_time,max_attendees,status,join_mode,is_private,location_name)
  SELECT 'related '||n, (SELECT uid FROM place_users WHERE n=1), now()+interval '2 days'+n*interval '1 hour',
  8,'upcoming','instant',false,'North Gate @ 18.52121, 73.85431' FROM generate_series(1,10) n;
SET LOCAL ROLE authenticated;
SELECT is((SELECT array_agg(title) FROM public.get_related_place_outings_v1((SELECT id FROM place_events WHERE title='source'))),
  ARRAY['related 1','related 2','related 3','related 4','related 5','related 6','related 7','related 8'],'returns at most eight, soonest first');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
