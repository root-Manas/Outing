BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(13);
CREATE TEMP TABLE discovery_fixture (n integer PRIMARY KEY, uid uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO discovery_fixture(n) SELECT generate_series(1,8);
INSERT INTO auth.users(id,raw_user_meta_data) SELECT uid,'{}'::jsonb FROM discovery_fixture;
UPDATE public.profiles p SET first_name=CASE f.n WHEN 1 THEN 'Viewer' WHEN 2 THEN 'Qzdisco'
  WHEN 3 THEN 'Qzdisco Two' WHEN 4 THEN 'Third Qzdisco' ELSE 'Other' END,last_name=NULL,
  username=CASE f.n WHEN 5 THEN 'qzdiscokey' ELSE 'qzduser' || f.n END
  FROM discovery_fixture f WHERE p.id=f.uid;
INSERT INTO public.user_settings(user_id,profile_private) VALUES ((SELECT uid FROM discovery_fixture WHERE n=6),true)
  ON CONFLICT(user_id) DO UPDATE SET profile_private=true;
INSERT INTO public.blocks(blocker_id,blocked_id)
  SELECT v.uid,b.uid FROM discovery_fixture v,discovery_fixture b WHERE v.n=1 AND b.n=7
  UNION ALL SELECT b.uid,v.uid FROM discovery_fixture v,discovery_fixture b WHERE v.n=1 AND b.n=8;
GRANT SELECT ON discovery_fixture TO authenticated;
SELECT ok(NOT has_function_privilege('anon','public.discover_people_v1(text)','execute'),'guests have no search privilege');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT throws_ok($$SELECT public.discover_people_v1('qzd')$$,'42501','Sign in required','authenticated role without a subject is denied');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM discovery_fixture WHERE n=1),true);
SELECT is(public.discover_people_v1('QzDisCo')#>>'{people,0,id}',(SELECT uid::text FROM discovery_fixture WHERE n=2),'exact name ranks first');
SELECT is(public.discover_people_v1('QzDisCo')#>>'{people,3,id}',(SELECT uid::text FROM discovery_fixture WHERE n=4),'infix name follows both prefix matches');
SELECT is(public.discover_people_v1('qzdiscokey')#>>'{people,0,id}',(SELECT uid::text FROM discovery_fixture WHERE n=5),'exact handle is searchable');
SELECT is(public.discover_people_v1('qzduser6')->'people','[]'::jsonb,'private member excluded from typed search');
SELECT is(public.discover_people_v1('qzduser7')->'people','[]'::jsonb,'viewer block excluded');
SELECT is(public.discover_people_v1('qzduser8')->'people','[]'::jsonb,'reverse block excluded');
SELECT is(public.discover_people_v1('qzduser1')->'people','[]'::jsonb,'viewer excluded from results');
RESET ROLE;
CREATE TEMP TABLE discovery_fill AS SELECT gen_random_uuid() AS uid, n
  FROM generate_series(1,greatest(0,500-(SELECT count(*)::int FROM public.profiles p WHERE NOT EXISTS(
    SELECT FROM public.user_settings s WHERE s.user_id=p.id AND s.profile_private)))) n;
INSERT INTO auth.users(id,raw_user_meta_data)
 SELECT uid,jsonb_build_object('full_name','Discovery volume '||n) FROM discovery_fill;
UPDATE public.profiles p SET first_name='Discovery volume '||f.n,last_name=NULL FROM discovery_fill f WHERE p.id=f.uid;
SET LOCAL ROLE authenticated;
SELECT is(public.discover_people_v1('')->>'search_required','false','500 public profiles still allow suggestions');
RESET ROLE;
INSERT INTO auth.users(id,raw_user_meta_data) VALUES(gen_random_uuid(),'{}'::jsonb);
SET LOCAL ROLE authenticated;
SELECT is(public.discover_people_v1('')->>'search_required','true','501 public profiles require a search');
SELECT is(public.discover_people_v1('')->'people','[]'::jsonb,'large directory returns no unfiltered identities');
SELECT is(jsonb_array_length(public.discover_people_v1('Discovery volume')->'people'),25,'typed search returns at most 25');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;

