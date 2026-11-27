BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(10);
CREATE TEMP TABLE people AS SELECT gen_random_uuid() host, gen_random_uuid() seated,gen_random_uuid() departed,gen_random_uuid() admin;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT u,'{}'::jsonb FROM people CROSS JOIN LATERAL unnest(ARRAY[host,seated,departed,admin]) u;
SELECT set_config('request.jwt.claim.sub',(SELECT host::text FROM people),true);
CREATE TEMP TABLE dedicated AS SELECT (j->>'outing_id')::bigint oid,(j->>'group_id')::bigint gid FROM (
  SELECT create_outing_v1('Repair dedicated','coffee','Repair crew','Park','',now()+interval '2 days',5,false,'instant','{}','{}','repair') j) d;
CREATE TEMP TABLE shared AS SELECT (j->>'outing_id')::bigint oid,(j->>'group_id')::bigint gid FROM (
  SELECT create_outing_v1('Shared fixture','coffee','Shared crew','Park','',now()+interval '2 days',5,false,'instant','{}','{}','shared') j) d;
INSERT INTO public.outings(title,start_time,group_id,host_id) SELECT 'Another event',now()+interval '3 days',gid,host FROM shared,people;
CREATE TEMP TABLE standalone AS SELECT group_id AS gid FROM public.create_group_conversation_v1('Standalone',ARRAY[(SELECT departed FROM people)]);
INSERT INTO public.outing_attendees(outing_id,user_id,status) SELECT oid,seated,'going' FROM dedicated,people;
DELETE FROM public.group_members WHERE group_id=(SELECT gid FROM dedicated) AND user_id IN (SELECT seated FROM people UNION SELECT host FROM people);
DELETE FROM public.conversation_participants WHERE conversation_id IN (SELECT id FROM public.conversations WHERE group_id=(SELECT gid FROM dedicated));
INSERT INTO public.group_members(group_id,user_id,role)
  SELECT gid,departed,'member'::public.group_role FROM dedicated,people UNION ALL SELECT gid,departed,'member' FROM shared,people;
INSERT INTO public.group_members(group_id,user_id,role) SELECT gid,admin,'admin' FROM dedicated,people;
INSERT INTO public.conversation_participants(conversation_id,user_id)
  SELECT c.id,v.uid FROM public.conversations c,dedicated d,people p,unnest(ARRAY[p.departed,p.admin]) v(uid) WHERE c.group_id=d.gid;
SELECT outing_access_private.reconcile_outing_members();
SELECT outing_access_private.reconcile_outing_members();
SELECT is((SELECT count(*) FROM public.group_members,dedicated,people WHERE group_id=gid AND user_id=host AND role='admin'),1::bigint,'host restored as admin');
SELECT is((SELECT count(*) FROM public.conversation_participants p JOIN public.conversations c ON c.id=p.conversation_id,dedicated,people WHERE c.group_id=gid AND p.user_id=host),1::bigint,'host chat restored');
SELECT is((SELECT count(*) FROM public.group_members,dedicated,people WHERE group_id=gid AND user_id=seated),1::bigint,'confirmed guest group restored exactly once');
SELECT is((SELECT count(*) FROM public.conversation_participants p JOIN public.conversations c ON c.id=p.conversation_id,dedicated,people WHERE c.group_id=gid AND p.user_id=seated),1::bigint,'confirmed guest chat restored exactly once');
SELECT is((SELECT count(*) FROM public.group_members,dedicated,people WHERE group_id=gid AND user_id=departed),0::bigint,'stale ordinary member removed from dedicated group');
SELECT is((SELECT count(*) FROM public.conversation_participants p JOIN public.conversations c ON c.id=p.conversation_id,dedicated,people WHERE c.group_id=gid AND p.user_id=departed),0::bigint,'stale chat access removed');
SELECT is((SELECT count(*) FROM public.group_members,dedicated,people WHERE group_id=gid AND user_id=admin AND role='admin'),1::bigint,'group admin preserved');
SELECT is((SELECT count(*) FROM public.group_members,shared,people WHERE group_id=gid AND user_id=departed),1::bigint,'shared group preserved');
SELECT is((SELECT count(*) FROM public.group_members,standalone,people WHERE group_id=gid AND user_id=departed),1::bigint,'standalone group preserved');
SELECT ok(NOT has_function_privilege('authenticated','outing_access_private.reconcile_outing_members()','execute'),'repair cannot be invoked by app accounts');
SELECT * FROM finish();
ROLLBACK;
