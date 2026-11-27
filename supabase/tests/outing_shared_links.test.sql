BEGIN;
SET LOCAL search_path = public, extensions, pg_temp;
SELECT plan(9);
CREATE TEMP TABLE link_users AS SELECT gen_random_uuid() AS host, gen_random_uuid() AS guest, gen_random_uuid() AS invitee;
INSERT INTO auth.users(id,raw_user_meta_data)
  SELECT unnest(ARRAY[host,guest,invitee]), '{}'::jsonb FROM link_users;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT host::text FROM link_users),true); END $$;
SET LOCAL TIMEZONE TO 'Pacific/Kiritimati';
SELECT throws_ok($$SELECT public.create_outing_v2('Schedule window','coffee','Friends','Venue','',
  date_trunc('day',now()) + interval '1 day' - interval '1 microsecond',3,false,'instant','{}','{}','today','Pacific/Kiritimati')$$,
  '22023','Choose a date from tomorrow through six months ahead.','same local day is rejected');
SELECT throws_ok($$SELECT public.create_outing_v2('Schedule window','coffee','Friends','Venue','',
  (current_date + interval '6 months 1 day')::timestamptz,3,false,'instant','{}','{}','too-late','Pacific/Kiritimati')$$,
  '22023','Choose a date from tomorrow through six months ahead.','past the last calendar day is rejected');
-- Seed legacy private rows that predate the premium creation gate.
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE link_outings AS SELECT
  (public.create_outing_v2('Public shared outing','coffee','Open crew','Park','',current_date+interval '1 day',
    5,false,'instant','{}','{}','public','Pacific/Kiritimati')->>'outing_id')::bigint AS public_id,
  (public.create_outing_v2('Private shared outing','coffee','Members','Cafe','',current_date+interval '6 months',
    5,true,'host_review',ARRAY[invitee],'{}','private','Pacific/Kiritimati')->>'outing_id')::bigint AS private_id
  FROM link_users;

ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
CREATE TEMP TABLE link_posts AS WITH inserted AS (
  INSERT INTO public.posts(user_id,text,outing_id)
  SELECT host,'Public content',public_id FROM link_users,link_outings
  UNION ALL SELECT host,'Members only',private_id FROM link_users,link_outings
  RETURNING id,outing_id
) SELECT id,outing_id FROM inserted;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT guest::text FROM link_users),true); END $$;
SELECT is((SELECT public.get_shared_item_v1('outing',public_id)->>'location_name' FROM link_outings),'Park','public venue resolves');
SELECT ok((SELECT public.get_shared_item_v1('outing',private_id) IS NULL FROM link_outings),'private outing hidden from outsider');
SELECT is((SELECT public.get_shared_item_v1('post',id)->>'text' FROM link_posts,link_outings WHERE outing_id=public_id),'Public content','post fetched by exact ID');
SELECT ok((SELECT public.get_shared_item_v1('post',id) IS NULL FROM link_posts,link_outings WHERE outing_id=private_id),'private outing post stays private');
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT host,guest FROM link_users;
SELECT ok((SELECT public.get_shared_item_v1('post',id) IS NULL FROM link_posts,link_outings WHERE outing_id=public_id),'blocked user cannot open shared post');
SELECT ok((SELECT public.get_shared_item_v1('outing',public_id) IS NULL FROM link_outings),'blocked user cannot open shared outing');
SELECT ok(NOT has_function_privilege('anon','public.get_shared_item_v1(text,bigint)','execute'),'anonymous clients cannot fetch link data');
SELECT * FROM finish();
ROLLBACK;
