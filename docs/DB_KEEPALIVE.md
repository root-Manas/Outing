# Development Database Keepalive

Supabase Free projects may pause after a week with too little database activity. Supabase says a few database requests per day are usually enough to avoid pausing, but does not guarantee that synthetic checks will prevent it. Paid projects do not pause for inactivity.

This repo includes a minimal `keepalive` Edge Function. It makes one `profiles.id` read and returns only `{"status":"ok"}` on success or HTTP 503 on failure. It does not return profile data or credentials. A random monitor token protects the endpoint from drive-by requests; it is not a Supabase key.

## Deploy

From `outing-rn`, with the Supabase CLI installed and this project linked, create a random token and store it as a Supabase Function secret:

```sh
KEEPALIVE_TOKEN="$(openssl rand -hex 32)"
pnpm exec supabase secrets set KEEPALIVE_TOKEN="$KEEPALIVE_TOKEN"
pnpm exec supabase functions deploy keepalive
```

The function also uses Supabase's server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment variables. Do not add the service role key to the app or monitor. Save the generated `KEEPALIVE_TOKEN` somewhere private for the monitor URL; do not commit it.

## Add the free UptimeRobot monitor

1. Create a free account at [UptimeRobot](https://uptimerobot.com/).
2. Add a new **HTTP(s)** monitor.
3. Set the URL to `https://<project-ref>.supabase.co/functions/v1/keepalive?token=<KEEPALIVE_TOKEN>`.
4. Set the check interval to **3 hours** (8 database reads per day). Supabase says a few requests a day are usually enough to avoid inactivity pausing, but does not guarantee it. If the dashboard does not offer a 3-hour choice, create the HTTP monitor through the UptimeRobot API with `interval=10800` seconds. The free plan's 5-minute figure is its minimum check interval, not a requirement to poll that often.
5. Save the monitor and confirm it reports HTTP 200 with `{"status":"ok"}`. Treat the full monitor URL as a secret because it contains the token.

The no-sign-up AI quick setup flow creates a default 5-minute monitor. Use the dashboard or account API instead to set the requested 3-hour cadence.

The request executes a real database query through the Edge Function. If the monitor reports 503, inspect the function logs in Supabase. If the project has already paused, resume it from the Supabase Dashboard before expecting the monitor to recover it.

This is a development convenience, not an uptime guarantee. For a project people rely on, Supabase recommends upgrading to a paid plan to prevent inactivity pausing.
