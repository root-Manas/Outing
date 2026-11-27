# Chat delivery

The Worker accepts an authenticated mobile WebSocket at `/socket`. Supabase Auth validates the bearer session. Sixteen hibernatable SQLite Durable Object shards route message IDs to sockets tagged with the recipient UUID. Message content and group membership stay in Postgres. The app reuses its existing participant-scoped read RPC and catches up on reconnect.

## Enable

1. Apply migration `20261126000056_cloudflare_chat_delivery.sql`. An empty delivery configuration keeps the existing Supabase Realtime transport active.
2. Deploy from this directory with Wrangler. Set `SUPABASE_ANON_KEY` to the public key for the project named by `SUPABASE_URL`. Set `DELIVERY_SECRET` to a random secret with at least 32 characters. Both can be supplied through Wrangler secrets.
3. Set the singleton record in `outing_chat_private.live_delivery_config` with a trusted admin connection. Use the Worker's exact HTTPS `/deliver` URL and the same signing secret. Use parameter binding when supplying the secret. A Cloudflare-provided workers.dev address is sufficient.
4. Verify two signed-in test participants receive direct and group updates. After a dropped socket, the client resyncs the inbox and retries with backoff and jitter.

The message transaction queues signed HTTP requests using pg_net. A per-minute pg_cron job clears confirmed requests and retries failures. Offline clients recover message contents from Postgres. Clearing the private config disables new outgoing webhooks and restores Supabase Realtime on the next configuration refresh and connection.

For the socket integration test, make Wrangler's installed `miniflare` module resolvable by Node (for a global Wrangler installation set `NODE_PATH` to its `node_modules` directory). Run `node --test workers/chat-live/test/socket.cjs` from the repository root.


The loopback-only capacity probe uses the same local Wrangler installation and simulated authenticated accounts. Run `node workers/chat-live/test/capacity.cjs` to open 1,000 sockets, fan out one signed delivery, verify recipient isolation, and reconnect the cohort. It reports Worker transport latency independently of Supabase, devices, and wide-area network latency.
