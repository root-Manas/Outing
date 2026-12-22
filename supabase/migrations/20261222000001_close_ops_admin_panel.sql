DROP FUNCTION IF EXISTS public.ops_queue_v1(text, bigint);
DROP FUNCTION IF EXISTS public.ops_detail_v1(bigint);
DROP FUNCTION IF EXISTS public.ops_decide_v1(bigint, integer, text, text);
DROP FUNCTION IF EXISTS outing_ops_private.queue(text, bigint);
DROP FUNCTION IF EXISTS outing_ops_private.detail(bigint);
DROP FUNCTION IF EXISTS outing_ops_private.decide(bigint, integer, text, text);
DROP FUNCTION IF EXISTS outing_ops_private.require_staff();
DROP TABLE IF EXISTS outing_ops_private.decisions;
DROP TABLE IF EXISTS outing_ops_private.staff;
