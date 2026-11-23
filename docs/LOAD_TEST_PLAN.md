# Simple Load Test Plan

Goal: validate that the current RPCs hold up under Friday launch traffic without building a full performance harness.

## Test Rules
- Use a staging or pre-prod database with production-like data shape.
- Measure p50, p95, error rate, and timeout rate.
- Treat HTTP 5xx, `PGRST202`, auth failures, and query timeouts as errors unless explicitly expected.
- Run one warm-up pass before the measured pass.

## Targets by RPC

| RPC | Load shape | Target p95 | Error budget |
|---|---|---|---|
| `get_bootstrap_state_v1` | 20 concurrent users, 1 request each on start, 3 minute burst | <= 500 ms | < 1% |
| `get_feed_v1` | 30 concurrent users, repeated refreshes, 3 minute burst | <= 400 ms | < 1% |
| `get_nearby_outings_v1` | 20 concurrent users, location-based refreshes | <= 400 ms | < 1% |
| `search_users_v1` | 25 concurrent users, debounced search bursts | <= 300 ms | < 1% |
| `get_user_profile_public_v1` | 30 concurrent users, profile opens | <= 300 ms | < 1% |
| `get_post_comments_v1` | 20 concurrent users, comment thread opens | <= 400 ms | < 1% |
| `create_post_comment_v1` | 5 to 10 writes/sec sustained for 5 minutes | <= 700 ms | < 1% |
| `get_or_create_direct_conversation_v3` | 10 concurrent users creating chats | <= 500 ms | < 1% |
| `send_chat_message_v3` | 5 to 10 messages/sec across active conversations | <= 700 ms | < 1% |
| `get_messages_for_conversations_v3` | 10 concurrent chat opens / refreshes | <= 500 ms | < 1% |
| `set_my_location_v1` | 10 writes/sec sustained | <= 300 ms | < 1% |
| `get_public_outings_v1` | 20 concurrent users, discovery refreshes | <= 400 ms | < 1% |

## Minimal Scenarios

1. Cold app start
- Hit `get_bootstrap_state_v1` for fresh sessions.
- Verify no timeout spikes and no missing core payload fields.

2. Feed and discovery
- Run `get_feed_v1`, `get_nearby_outings_v1`, and `get_public_outings_v1` in parallel.
- Verify latency stays within target under repeated refresh.

3. Search and profile lookup
- Burst `search_users_v1` with short queries.
- Open several profiles with `get_user_profile_public_v1`.

4. Chat path
- Create conversations with `get_or_create_direct_conversation_v3`.
- Send messages with `send_chat_message_v3`.
- Refresh message lists with `get_messages_for_conversations_v3`.

5. Comment path
- Read threads with `get_post_comments_v1`.
- Post comments with `create_post_comment_v1`.

6. Location updates
- Send repeated `set_my_location_v1` calls from a small user set.

## Stop Conditions
- p95 above target on any critical RPC for two consecutive runs
- Error rate above 1%
- Timeouts or connection resets
- Read-after-write inconsistency on chat, comments, or outings
- Any privacy leak in returned fields

## Output to Capture
- Test window and data snapshot used
- Per-RPC p50 / p95 / max latency
- Error counts by RPC
- Slow query samples or server logs
- Pass/fail per scenario
