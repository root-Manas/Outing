BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(46);
CREATE TEMP TABLE people AS SELECT gen_random_uuid() host,gen_random_uuid() guest,gen_random_uuid() other_user;
INSERT INTO auth.users(id,raw_user_meta_data)
 SELECT u,'{}'::jsonb FROM people CROSS JOIN LATERAL unnest(ARRAY[host,guest,other_user]) u;
GRANT SELECT ON people TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
SELECT throws_ok($q$SELECT create_outing_v2('Private gate','coffee','Group','Place','',now()+interval '2 days',
  3,true,'instant',ARRAY[(SELECT guest FROM people)],'{}','private','UTC')$q$, '22023','Private outings are coming soon.',
  'new clients cannot publish a private outing');
SELECT throws_ok($q$SELECT create_outing_v1('Private gate','coffee','Group','Place','',now()+interval '2 days',
  3,true,'instant',ARRAY[(SELECT guest FROM people)],'{}','private')$q$, '22023','Private outings are coming soon.',
  'old clients cannot publish a private outing');
SELECT is((SELECT count(*)::int FROM public.groups WHERE host_id=(SELECT host FROM people)),0,'failed creation leaves no group');
CREATE TEMP TABLE event AS SELECT (result->>'outing_id')::bigint id,(result->>'group_id')::bigint gid
 FROM (SELECT create_outing_v1('Review test','coffee','Group','Park','',now()+interval '2 days',
  2,false,'host_review',ARRAY[]::uuid[],'{}','review') result) e;
SELECT throws_ok($q$SELECT public.edit_outing_v1(id,'Review test',now()+interval '2 days','Park','',2,true,'instant') FROM event$q$,
  '22023','Private outings are coming soon.','editing a public outing cannot make it private');
SELECT is((SELECT leave_outing_v1(id) FROM event),'blocked','host cannot leave');
DELETE FROM public.outing_attendees WHERE outing_id=(SELECT id FROM event) AND user_id=(SELECT host FROM people);
SELECT is((SELECT status::text FROM public.outing_attendees WHERE outing_id=(SELECT id FROM event)),'going','legacy host leave keeps host seat');
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM people),true);
SELECT is((SELECT change_outing_attendance_v1(id) FROM event),'pending','review requires approval');
SELECT is((SELECT change_outing_attendance_v1(id) FROM event),'pending','repeat request stays pending');
SELECT is((SELECT count(*)::int FROM public.get_outing_requests_v1((SELECT id FROM event))),0,'only host sees requests');
SELECT is((SELECT count(*)::int FROM public.get_outing_roster_v1((SELECT id FROM event))),0,'pending applicant does not see roster');
RESET ROLE;
CREATE TEMP TABLE room_fixture AS SELECT c.id FROM public.conversations c JOIN event e ON c.group_id=e.gid;
GRANT SELECT ON room_fixture TO authenticated;
INSERT INTO public.conversation_participants(conversation_id,user_id) SELECT room_fixture.id,guest FROM room_fixture,people;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.get_my_chat_participants_v1(ARRAY[(SELECT id FROM room_fixture)])),0,'stale group membership cannot expose roster RPC');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE conversation_id=(SELECT id FROM room_fixture) AND user_id<>(SELECT guest FROM people)),0,'stale chat membership cannot expose roster through table');
RESET ROLE;
DELETE FROM public.conversation_participants WHERE conversation_id=(SELECT id FROM room_fixture) AND user_id=(SELECT guest FROM people);
SET LOCAL ROLE authenticated;
SELECT ok(NOT outing_access_private.can_join_group((SELECT gid FROM event),'member'),'group self-join cannot bypass approval');
SELECT is((SELECT leave_outing_v1(id) FROM event),'left','guest can withdraw pending request');
SELECT is((SELECT leave_outing_v1(id) FROM event),'not_joined','repeat withdrawal is harmless');
SELECT is((SELECT change_outing_attendance_v1(id) FROM event),'pending','withdrawn guest can request again');
SELECT set_config('request.jwt.claim.sub',(SELECT other_user::text FROM people),true);
SELECT is((SELECT change_outing_attendance_v1(id,guest,true) FROM event,people),'blocked','other guest cannot moderate');
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
SELECT is((SELECT change_outing_attendance_v1(id,guest,false) FROM event,people),'declined','host can decline');
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM people),true);
SELECT is((SELECT change_outing_attendance_v1(id) FROM event),'pending','declined guest can request again');
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT host,guest FROM people;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.get_outing_requests_v1((SELECT id FROM event))),0,'hosts do not see blocked guests in review');
SELECT is((SELECT (create_outing_v1('Invite filter','coffee','Crew','Park','',now()+interval '2 days',4,false,
  'host_review',ARRAY[guest,other_user,host,other_user],'{}','invite-filter')->>'invited_count')::int FROM people),
  1,'invites omit blocked guests, the host and duplicate IDs');
SELECT is((SELECT change_outing_attendance_v1(id,guest,true) FROM event,people),'blocked','blocked guest cannot be approved');
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM people),true);
SELECT is((SELECT change_outing_attendance_v1(id) FROM event),'blocked','guest blocked by the host cannot join');
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
RESET ROLE;
DELETE FROM public.blocks WHERE blocker_id=(SELECT host FROM people) AND blocked_id=(SELECT guest FROM people);
SET LOCAL ROLE authenticated;
SELECT is((SELECT change_outing_attendance_v1(id,guest,true) FROM event,people),'confirmed','host can approve unblocked guest');
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM people),true);
SELECT is((SELECT count(*)::int FROM public.group_members WHERE group_id=(SELECT gid FROM event) AND user_id=(SELECT guest FROM people)),1,'approved guest joins the group');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE user_id=(SELECT guest FROM people)),1,'approved guest joins the conversation');
SELECT throws_ok($$SELECT leave_outing_v1(id) FROM event$$,'22023','Enter a reason to leave (up to 500 characters).','legacy leave requires a reason');
SELECT throws_ok($$SELECT public.leave_outing_with_reason_v1(id,E'\n\t ') FROM event$$,'22023','Enter a reason to leave (up to 500 characters).','whitespace reason is rejected');
SELECT is((SELECT count(*)::int FROM public.get_outing_roster_v1((SELECT id FROM event))),2,'approved guest sees confirmed members');
SELECT is((SELECT public.leave_outing_with_reason_v1(id,'Schedule conflict')->>'decision' FROM event),'left','confirmed guest can leave with a reason');
SELECT is((SELECT count(*)::int FROM public.get_outing_roster_v1((SELECT id FROM event))),0,'leaving removes roster access immediately');
SELECT is((SELECT count(*)::int FROM public.group_members WHERE group_id=(SELECT gid FROM event) AND user_id=(SELECT guest FROM people)),0,'withdrawn seat drops group access');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE user_id=(SELECT guest FROM people)),0,'withdrawn seat drops conversation access');
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
SELECT public.edit_outing_v1(id,'Open outing',now()+interval '2 days','Park','',2,false,'instant') FROM event;
SELECT set_config('request.jwt.claim.sub',(SELECT guest::text FROM people),true);
INSERT INTO public.outing_attendees(outing_id,user_id,status)
  SELECT id,guest,'going' FROM event,people ON CONFLICT(outing_id,user_id) DO UPDATE SET status='going';
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE user_id=(SELECT guest FROM people)),1,
  'legacy instant join obtains its seat and chat');
DELETE FROM public.outing_attendees WHERE outing_id=(SELECT id FROM event) AND user_id=(SELECT guest FROM people);
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE user_id=(SELECT guest FROM people)),1,
  'direct delete cannot bypass the required reason');
UPDATE public.outing_attendees SET status='cancelled' WHERE outing_id=(SELECT id FROM event) AND user_id=(SELECT guest FROM people);
SELECT is((SELECT status::text FROM public.outing_attendees WHERE outing_id=(SELECT id FROM event) AND user_id=(SELECT guest FROM people)),'going','direct status update cannot bypass reason');
SELECT is((SELECT public.leave_outing_with_reason_v1(id,'Travel plans')->>'decision' FROM event),'left','instant member can leave');
SELECT is((SELECT count(*)::int FROM public.get_outing_roster_v1((SELECT id FROM event))),0,'nonparticipant cannot read instant outing roster');
RESET ROLE;
INSERT INTO public.blocks(blocker_id,blocked_id) SELECT guest,host FROM people;
SET LOCAL ROLE authenticated;
SELECT is((SELECT change_outing_attendance_v1(id) FROM event),'blocked','guest who blocked the host cannot join');
SELECT ok(NOT outing_access_private.can_write_own_attendance_v1((SELECT id FROM event),(SELECT guest FROM people),'going'),
  'legacy instant join also respects a block');
SELECT ok(NOT has_function_privilege('anon','public.leave_outing_v1(bigint)','execute'),'signed-out users cannot withdraw others');
SELECT ok(public.get_group_outing_v1((SELECT gid FROM event)) IS NULL,'blocked guest cannot use the group outing link');
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
SELECT is(public.get_group_outing_v1((SELECT gid FROM event)),(SELECT id FROM event),'host can open their outing from the group');
SELECT is((public.set_my_outing_attendance_v2((SELECT id FROM event),false)->>'seats')::int,1,'repeat host RSVP returns exact occupancy');
SELECT ok(NOT has_function_privilege('anon','public.get_group_outing_v1(bigint)','execute'),'signed-out viewers cannot resolve group outings');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM outing_access_private.departures d,event e WHERE d.outing_id=e.id AND reason IN ('Schedule conflict','Travel plans')),2,'each successful departure persisted its reason');
SELECT * FROM finish();
ROLLBACK;
