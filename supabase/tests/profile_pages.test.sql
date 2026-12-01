BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT no_plan();
CREATE TEMP TABLE members AS SELECT n,gen_random_uuid() uid FROM generate_series(1,26) n;
INSERT INTO auth.users(id,raw_user_meta_data,created_at) SELECT uid,'{}', '2021-03-04' FROM members;
UPDATE public.profiles p SET name='You',first_name='User'||n FROM members m WHERE m.uid=p.id;
INSERT INTO public.follows(follower_id,following_id,status)
  SELECT uid,(SELECT uid FROM members WHERE n=1),CASE WHEN n=3 THEN 'pending' ELSE 'accepted' END
  FROM members WHERE n>1;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT host.uid,peer.uid
  FROM members host,members peer WHERE (host.n,peer.n) IN ((1,5),(6,1));
INSERT INTO public.user_settings(user_id,profile_private) SELECT uid,true FROM members WHERE n=4
  ON CONFLICT(user_id) DO UPDATE SET profile_private=true;

CREATE TEMP TABLE events AS WITH inserted AS (
  INSERT INTO public.outings(title,host_id,start_time,max_attendees,status,join_mode,is_private)
  SELECT 'profile '||n,(SELECT uid FROM members WHERE n=1),now()+interval '3 days',8,'upcoming','instant',false
  FROM generate_series(1,24) n RETURNING id,title
) SELECT * FROM inserted;
ALTER TABLE public.outings DISABLE TRIGGER guard_private_outing;
UPDATE public.outings SET is_private=true WHERE id=(SELECT id FROM events WHERE title='profile 24');
ALTER TABLE public.outings ENABLE TRIGGER guard_private_outing;
UPDATE public.outings SET status='cancelled' WHERE id=(SELECT id FROM events WHERE title='profile 23');
INSERT INTO public.outing_attendees(outing_id,user_id,status)
 SELECT (SELECT id FROM events WHERE title='profile 1'),uid,(CASE WHEN n=2 THEN 'going' ELSE 'invited' END)::public.attendance_status
 FROM members WHERE n IN (2,3) ON CONFLICT DO NOTHING;
INSERT INTO public.posts(user_id,text,created_at) SELECT (SELECT uid FROM members WHERE n=1),'post '||n,now() FROM generate_series(1,23) n;
INSERT INTO public.posts(user_id,text,created_at,outing_id)
 SELECT (SELECT uid FROM members WHERE n=1),'private outing',now(),id FROM events WHERE title='profile 24';
INSERT INTO public.posts(user_id,text) SELECT uid,'display-name collision' FROM members WHERE n IN (2,6);
INSERT INTO public.post_likes(post_id,user_id)
  SELECT p.id,m.uid FROM public.posts p,members m WHERE p.text='post 22' AND m.n=2;
INSERT INTO public.post_comments(post_id,user_id,text)
  SELECT p.id,m.uid,'hello' FROM public.posts p,members m WHERE p.text='post 22' AND m.n=2;
GRANT SELECT ON members,events TO authenticated;
SELECT ok(NOT has_function_privilege('anon','public.get_profile_posts_v1(uuid,timestamptz,bigint)','EXECUTE'),'anonymous cannot execute posts RPC');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM members WHERE n=2),true);
CREATE TEMP TABLE posts_first AS SELECT * FROM public.get_profile_posts_v1((SELECT uid FROM members WHERE n=1));
SELECT is((SELECT (likes_count,comments_count,liked_by_me)::text FROM posts_first WHERE text='post 22'),'(1,1,t)','post counts and viewer like are hydrated');
SELECT is((SELECT attendance_count FROM public.get_profile_outings_v1((SELECT uid FROM members WHERE n=1),
  now()+interval '3 days',(SELECT id FROM events WHERE title='profile 2')) WHERE title='profile 1'),
  (SELECT count(*)::integer FROM public.outing_attendees a JOIN events e ON e.id=a.outing_id WHERE e.title='profile 1' AND a.status IN ('going','attended')),
  'only confirmed occupancy contributes to the card');
SELECT is((SELECT count(*) FROM posts_first),20::bigint,'post page is bounded');
SELECT is((SELECT count(*) FROM posts_first WHERE user_id<>(SELECT uid FROM members WHERE n=1)),0::bigint,'post authorship is UUID only');
SELECT is((SELECT count(*) FROM public.get_profile_posts_v1((SELECT uid FROM members WHERE n=1),
  (SELECT min(created_at) FROM posts_first),(SELECT min(id) FROM posts_first))),3::bigint,'equal-timestamp posts paginate without repeats');
SELECT is((SELECT posts_count FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=1))),23::bigint,'private outing posts excluded from public count');
SELECT is((SELECT joined_at FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=1))),'2021-03-04'::timestamptz,'joined timestamp is the auth creation date');
SELECT is((SELECT hosted_count FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=1))),22::bigint,'only public noncancelled hosted outings visible');
CREATE TEMP TABLE public_events AS SELECT * FROM public.get_profile_outings_v1((SELECT uid FROM members WHERE n=1));
SELECT is((SELECT count(*) FROM public_events),20::bigint,'outing first page bounded');
SELECT is((SELECT count(*) FROM public.get_profile_outings_v1((SELECT uid FROM members WHERE n=1),
  (SELECT min(start_time) FROM public_events),(SELECT min(id) FROM public_events))),2::bigint,'outing cursor handles equal times');
SELECT is((SELECT count(*) FROM public.get_profile_connections_v1((SELECT uid FROM members WHERE n=1),'followers')),0::bigint,'visitor cannot enumerate another account follow edges');
SELECT is((SELECT count(*) FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=4))),0::bigint,'private profile summary is unavailable');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM members WHERE n=1),true);
SELECT is((SELECT posts_count FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=1))),24::bigint,'owner can read private outing post');
SELECT is((SELECT followers_count FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=1))),21::bigint,'pending, both block directions, and private profiles excluded');
CREATE TEMP TABLE page_edges AS SELECT * FROM public.get_profile_connections_v1((SELECT uid FROM members WHERE n=1),'followers');
SELECT is((SELECT count(*) FROM page_edges),20::bigint,'owner can read bounded accepted followers');
SELECT is((SELECT count(*) FROM public.get_profile_connections_v1((SELECT uid FROM members WHERE n=1),'followers',
  (SELECT id FROM page_edges ORDER BY id DESC LIMIT 1))),1::bigint,'followers can page');
SELECT is((SELECT user_id FROM public.get_my_blocked_profiles_v1()),(SELECT uid FROM members WHERE n=5),'blocked contacts expose only the owners blocked UUIDs');
SELECT is((SELECT count(*) FROM public.get_profile_posts_v1((SELECT uid FROM members WHERE n=6))),0::bigint,'reverse block hides profile posts');
SELECT is((SELECT count(*) FROM public.get_profile_summary_v1((SELECT uid FROM members WHERE n=6))),0::bigint,'reverse block hides summary');
CREATE TEMP TABLE receipt AS SELECT public.request_my_account_deletion_v1() id;
SELECT is(public.request_my_account_deletion_v1(),(SELECT id FROM receipt),'repeated deletion request uses open receipt');
SELECT is(public.get_my_account_deletion_request_v1(),(SELECT id FROM receipt),'owner sees pending deletion receipt');
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM members WHERE n=2),true);
SELECT is(public.get_my_account_deletion_request_v1(),NULL::bigint,'deletion ticket is private');
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT a.uid,b.uid FROM members a,members b WHERE a.n=5 AND b.n=1;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT uid::text FROM members WHERE n=1),true);
SELECT is((SELECT display_name FROM public.get_my_blocked_profiles_v1()),'Member','reverse block redacts current identity even in block manager');
SELECT is((SELECT user_id FROM public.get_my_blocked_profiles_v1()),(SELECT uid FROM members WHERE n=5),'owner may still undo their own block');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
