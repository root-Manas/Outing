BEGIN;
SET LOCAL search_path=public,extensions,pg_temp;
SELECT plan(28);
CREATE TEMP TABLE identities AS SELECT gen_random_uuid() AS member, gen_random_uuid() AS staff, gen_random_uuid() AS request;
INSERT INTO auth.users(id,raw_user_meta_data) SELECT unnest(ARRAY[member,staff]),'{}'::jsonb FROM identities;
INSERT INTO outing_ops_private.staff SELECT staff FROM identities;
CREATE TEMP TABLE post_fixture AS WITH post AS (
  INSERT INTO public.posts(user_id,text) SELECT staff,'Post under review' FROM identities RETURNING id
) SELECT id FROM post;
GRANT SELECT ON identities,post_fixture TO authenticated;
SELECT ok(NOT has_function_privilege('anon','public.submit_report_v1(uuid,text,text,text,text)','EXECUTE'),'guest cannot submit');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',(SELECT member::text FROM identities),true);
SELECT throws_ok('INSERT INTO outing_ops_private.staff SELECT member FROM identities','42501',NULL,'member cannot promote themselves');
SELECT throws_ok('SELECT * FROM outing_ops_private.reports','42501',NULL,'direct report reads denied');
SELECT throws_ok('SELECT public.ops_queue_v1(''open'',null)','42501',NULL,'queue requires staff');
SELECT throws_ok('SELECT public.ops_detail_v1(1)','42501',NULL,'detail requires staff');
SELECT throws_ok('SELECT public.ops_decide_v1(1,0,''resolved'',''test'')','42501',NULL,'decisions require staff');
SELECT throws_ok('SELECT public.submit_report_v1(gen_random_uuid(),''issue'',null,''App issue'','''')','P0001','Invalid report','issue requires detail');
SELECT throws_ok('SELECT public.submit_report_v1(gen_random_uuid(),''outing'',''-11'',''Safety concern'','''')','P0001','Target unavailable','unknown outing cannot be reported');
CREATE TEMP TABLE receipt AS SELECT public.submit_report_v1(request,'issue',null,'App issue','Cannot open settings') AS id FROM identities;
SELECT is((SELECT public.submit_report_v1(request,'issue',null,'App issue','Cannot open settings') FROM identities),(SELECT id FROM receipt),'duplicate requests return original receipt');
SELECT throws_ok('SELECT public.submit_report_v1(request,''issue'',null,''App issue'',''different'') FROM identities','P0001','Request already used','request identity binds to original submission');
CREATE TEMP TABLE reported_post AS SELECT public.submit_report_v1(gen_random_uuid(),'post',id::text,'Safety concern','') AS id FROM post_fixture;
CREATE TEMP TABLE deletion AS SELECT public.request_my_account_deletion_v1() AS id;
SELECT is(public.get_my_account_deletion_request_v1(),(SELECT id FROM deletion),'owner keeps the deletion receipt');
SELECT set_config('request.jwt.claim.sub',(SELECT staff::text FROM identities),true);
SELECT ok(public.ops_queue_v1('open',null) @> jsonb_build_array(jsonb_build_object(
  'id',(SELECT id FROM deletion),'category','Account deletion','account_deletion',true)), 'staff can distinguish deletion requests in the queue');
SELECT is(public.ops_detail_v1((SELECT id FROM deletion))->>'category','Account deletion','staff detail labels the deletion request');
SELECT ok((public.ops_detail_v1((SELECT id FROM deletion))->>'details') LIKE '%reporter UUID%','staff receives the account administrator handoff');
SELECT is(public.ops_detail_v1((SELECT id FROM receipt))->>'category','App issue','ordinary issues keep their own category');
SELECT lives_ok('SELECT public.ops_decide_v1((SELECT id FROM deletion),0,''in_review'',''Assigned to account administrator'')','staff can accept the request');
SELECT throws_ok('SELECT public.ops_decide_v1((SELECT id FROM deletion),1,''resolved'',''Incomplete'')',
  'P0001','Complete the account deletion before resolving this request','active accounts cannot have a resolved deletion receipt');
SELECT is(public.ops_detail_v1((SELECT id FROM deletion))->>'revision','1','premature resolution leaves the revision intact');
SELECT is(public.ops_detail_v1((SELECT id FROM reported_post))->>'target_label','Post under review','post excerpt taken from database');
SELECT is(public.ops_queue_v1('open',(SELECT id FROM receipt)) @> jsonb_build_array(jsonb_build_object('id',(SELECT id FROM receipt))),false,'pagination excludes cursor');
SELECT ok(public.ops_queue_v1('open',null) @> jsonb_build_array(jsonb_build_object('id',(SELECT id FROM receipt))),'staff sees queue');
SELECT is(public.ops_detail_v1((SELECT id FROM receipt))->>'reporter',(SELECT member::text FROM identities),'reporter comes from auth identity');
SELECT lives_ok('SELECT public.ops_decide_v1((SELECT id FROM receipt),0,''resolved'',''Verified fix'')','staff decision succeeds');
SELECT is(public.ops_detail_v1((SELECT id FROM receipt))#>>'{history,0,actor}',(SELECT staff::text FROM identities),'audit records decision maker');
SELECT throws_ok('SELECT public.ops_decide_v1((SELECT id FROM receipt),0,''dismissed'',''duplicate'')','P0001','Report changed. Refresh and try again.','stale revision rejected');
SELECT is(public.ops_detail_v1((SELECT id FROM receipt))->>'state','resolved','decision persists in detail');
RESET ROLE;
UPDATE outing_ops_private.reports SET reporter=NULL WHERE id=(SELECT id FROM deletion);
SET LOCAL ROLE authenticated;
SELECT lives_ok('SELECT public.ops_decide_v1((SELECT id FROM deletion),1,''resolved'',''Verified account removal'')','staff can resolve after account removal clears reporter');
RESET ROLE;
DELETE FROM outing_ops_private.staff WHERE user_id=(SELECT staff FROM identities);
SET LOCAL ROLE authenticated;
SELECT throws_ok('SELECT public.ops_detail_v1((SELECT id FROM receipt))','42501',NULL,'revocation takes effect immediately');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;

