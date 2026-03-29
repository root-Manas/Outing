# Developer Guide

## Architecture
- Mobile: React Native app with Zustand store
- Backend: Supabase Auth + Postgres + RLS + RPC
- Media: Supabase Edge Function signer -> Cloudflare R2 object storage

## Data Contracts and Identity
- Auth identity: UUID from Supabase Auth (`auth.uid()`)
- Profile model:
  - `username`: public unique handle (lowercase, constrained)
  - `name`: display full name
  - `first_name` / `last_name`: structured profile name fields
- Canonical contact field in profile: `phone`
- Bootstrap payload rule: do not include direct contact PII (`phone`, `email`) unless the screen/action explicitly requires it.

## Security Baseline
- RLS required on all user-scoped tables.
- Never trust client user IDs for authorization decisions; use `auth.uid()` server-side.
- Do not expose raw infra errors to end users.
- Keep PII out of route path/query; rely on authenticated context and body payloads.

## Request Efficiency Plan (First Principles)
- Minimize round trips on cold/warm app start:
  - use `get_bootstrap_state_v1` for profile + activities + groups + memberships + outings + attendance.
- Keep bootstrap minimal: return only fields required by default shell/screens.
- Keep derived/ranked queries server-side via RPC (`get_feed`, `get_nearby_outings`).
- After mutation, avoid broad refetch storms:
  - perform optimistic local update
  - schedule one throttled bootstrap refresh
- Use pagination/cursors for large collections; avoid large offsets for high-scale tables.
- Ensure all hot-path filters are index-backed.

## Scale Notes (20M users)
- Uniqueness checks must rely on DB constraints/indexes, never row-by-row scans.
- Key patterns:
  - unique username index on `lower(username)`
  - composite indexes for membership and attendance joins
  - conversation/message indexes for chat timeline reads
- Keep payload contracts compact and versioned (`*_v1` naming) so clients can evolve safely.

## Invalid JWT Operational Playbook
Symptoms:
- Edge Function returns `401`, often seen as `Invalid JWT`.

Common causes:
1. Expired access token.
2. Token copied with malformed quoting/line breaks in curl.
3. Environment mismatch (token from one Supabase project, request sent to another).

Actions:
1. Refresh or re-login to get a new access token.
2. Retry function call with exact bearer token.
3. Confirm app/project URL and anon key belong to same Supabase project.
4. Show a friendly client error and redirect to re-auth when token is invalid.

## Dev Commands (pnpm)
1. Quality gates:
- `pnpm run typecheck`
- `pnpm test -- --watchAll=false`
2. Apply DB migrations:
- `pnpm dlx supabase db push`
3. Deploy function updates:
- `pnpm dlx supabase functions deploy generate-upload-url`

## Environment-Aware Setup
1. Local app env:
- copy `.env.example` -> `.env`
- use only one environment's keys at a time (`development` OR `staging` OR `production`)
2. EAS profiles:
- `eas.json` has `development`, `preview` (staging), and `production` profiles.
3. Branch promotion:
- `dev` -> `staging` -> `main`
- each branch deploys to its matching Supabase project and app env.

## Mobile Build and Distribution
1. EAS Build vs user availability:
- `eas build` creates a new native binary (`.apk/.aab/.ipa`).
- Users do not receive a new EAS build automatically inside an already installed app.
- Distribution is via TestFlight/App Store (iOS) or Play/Internal distribution (Android).

2. iOS user flow:
- Testing: upload build to TestFlight and add testers in App Store Connect.
- Production: submit approved build to App Store.
- Users install/update through TestFlight or App Store.

3. OTA updates (EAS Update):
- OTA can update JS/assets without reinstalling.
- OTA does not replace native code.
- If `expo-updates` is not installed/configured, channel-based updates are inactive.

4. Native module changes require rebuild:
- Any new native dependency (for example `react-native-video`) requires a fresh iOS/Android build.
- Hot reload is not enough for newly added native modules.
