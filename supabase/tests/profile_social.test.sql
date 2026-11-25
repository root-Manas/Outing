BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions, pg_temp;

CREATE TEMP TABLE profile_fixture AS SELECT gen_random_uuid() AS owner_id, gen_random_uuid() AS peer_id;
GRANT SELECT ON profile_fixture TO authenticated;
INSERT INTO auth.users(id,raw_user_meta_data)
 SELECT id,jsonb_build_object('full_name','Profile regression user') FROM profile_fixture f
 CROSS JOIN LATERAL unnest(ARRAY[f.owner_id,f.peer_id]) AS id;

SET LOCAL ROLE authenticated;
SELECT plan(11);
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT owner_id::text FROM profile_fixture),true); END $$;
DO $$ BEGIN PERFORM public.update_my_profile_v1((SELECT owner_id FROM profile_fixture),
  '{"name":"Original Name","activities":["coffee"]}'); END $$;
SELECT is((SELECT name FROM public.profiles WHERE id=(SELECT owner_id FROM profile_fixture)),'Original Name','profile patch persists');
SELECT is((SELECT array_agg(activity_id ORDER BY activity_id) FROM public.user_activities WHERE user_id=(SELECT owner_id FROM profile_fixture)),
  ARRAY['coffee']::text[], 'selected activities persist with the same patch');

-- The foreign-key failure must undo the earlier profile update and activity deletion.
DO $$ BEGIN
  PERFORM public.update_my_profile_v1((SELECT owner_id FROM profile_fixture),
    '{"name":"Discard This Name","activities":["missing-activity-rollback-test"]}');
  RAISE EXCEPTION 'Expected activity validation failure';
EXCEPTION WHEN foreign_key_violation THEN NULL;
END $$;
SELECT is((SELECT name FROM public.profiles WHERE id=(SELECT owner_id FROM profile_fixture)),'Original Name','failed activity replace rolls back the profile name');
SELECT is((SELECT array_agg(activity_id ORDER BY activity_id) FROM public.user_activities WHERE user_id=(SELECT owner_id FROM profile_fixture)),
  ARRAY['coffee']::text[], 'failed activity replace restores prior selections');

DO $$ BEGIN PERFORM public.apply_social_action_v1(owner_id,peer_id,'follow') FROM profile_fixture; END $$;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT peer_id::text FROM profile_fixture),true); END $$;
SELECT is((SELECT count(*)::int FROM public.user_notifications n, profile_fixture f WHERE
  n.recipient_user_id=f.peer_id AND n.actor_user_id=f.owner_id AND n.type='follow'),1,'recipient receives the follow notification');
SELECT is((SELECT count(*)::int FROM public.get_user_profile_public_v1((SELECT owner_id FROM profile_fixture))),1,'visible member can be opened');

DO $$ BEGIN PERFORM public.apply_social_action_v1(peer_id,owner_id,'block') FROM profile_fixture; END $$;
SELECT is((SELECT count(*)::int FROM public.follows x, profile_fixture f WHERE x.following_id=f.peer_id AND x.follower_id=f.owner_id),0,
  'blocking removes the existing relationship');
SELECT is((SELECT count(*)::int FROM public.get_user_profile_public_v1((SELECT owner_id FROM profile_fixture))),0,'blocker no longer sees the blocked profile');
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT owner_id::text FROM profile_fixture),true); END $$;
SELECT is((SELECT count(*)::int FROM public.get_user_profile_public_v1((SELECT peer_id FROM profile_fixture))),0,'blocked member cannot open the blocker profile');

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT peer_id::text FROM profile_fixture),true); END $$;
DO $$ BEGIN PERFORM public.apply_social_action_v1(peer_id,owner_id,'unblock') FROM profile_fixture; END $$;
INSERT INTO public.user_settings(user_id,profile_private) SELECT peer_id,true FROM profile_fixture
 ON CONFLICT(user_id) DO UPDATE SET profile_private=EXCLUDED.profile_private;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',(SELECT owner_id::text FROM profile_fixture),true); END $$;
SELECT is((SELECT count(*)::int FROM public.search_users_v1('Profile regression user',50) s, profile_fixture f WHERE s.id=f.peer_id),
  0,'private profile stays out of people search');
SELECT is((SELECT count(*)::int FROM public.get_user_profile_public_v1((SELECT peer_id FROM profile_fixture))),0,'private profile is hidden on direct lookup');

SELECT * FROM finish();
ROLLBACK;
