# API Reference (Frontend + Backend + DB + R2)

## Runtime Surface
- Client: React Native (`src/store/appStore.ts` orchestrates API calls)
- Auth/DB: Supabase Auth + Postgres (`public` schema, RLS)
- Upload signing: Edge Function `generate-upload-url`
- Media bytes: Cloudflare R2 (pre-signed PUT)

## RPC Naming Convention
- Versioned RPC names are required for all new contracts.
- Pattern:
  - Reads: `get_<domain>_v<version>`
  - Mutations: `set_<domain>_v<version>` or `<action>_<domain>_v<version>`
- Legacy non-versioned RPCs remain as compatibility aliases where needed.

## Naming and Identity Model
- `first_name`: human first name, display-friendly, can contain spaces/hyphens.
- `last_name`: human family name, display-friendly.
- `name`: composed full display name used for quick rendering/fallback.
- `username`: unique handle, stable and queryable, lowercased, constrained by DB regex and unique index.

Recommendation:
- Keep `username` as the canonical public lookup key.
- Keep `name` as denormalized display value.
- Keep `first_name`/`last_name` for personalization and edit forms.

## PII Routing Policy
- Do not put `email` or `phone` in URL path/query for app APIs.
- Use authenticated context (`auth.uid()`) and DB row ownership to fetch/update personal fields.
- For logs and analytics, redact or hash PII where possible.
- `email` remains in Auth domain; profile APIs should not require email as an input key.

## Auth Contracts
Base URL: `${SUPABASE_URL}`

### `POST /auth/v1/signup`
- Purpose: create auth user
- Called by: `signUpWithEmailPassword`
- Input:
```json
{
  "email": "user@example.com",
  "password": "Abcd@1234",
  "options": {
    "data": {
      "first_name": "Jane",
      "last_name": "Doe",
      "full_name": "Jane Doe"
    }
  }
}
```
- Output: user/session metadata from Supabase Auth

### `POST /auth/v1/token?grant_type=password`
- Purpose: email/password login
- Called by: `signInWithEmailPassword`
- Input:
```json
{
  "email": "user@example.com",
  "password": "Abcd@1234"
}
```
- Output: access token + refresh token + user

### `GET /auth/v1/user`
- Purpose: validate session context
- Called by: `refreshSession`

### `POST /auth/v1/logout`
- Purpose: sign out
- Called by: `signOut`

## Edge Function Contract

### `POST /functions/v1/generate-upload-url`
- Purpose: issue R2 pre-signed upload URL
- Called by: `uploadMedia`
- Auth: required (`Authorization: Bearer <access_token>`)
- Input:
```json
{
  "fileName": "avatar.jpg",
  "fileType": "image/jpeg",
  "folder": "avatars"
}
```
- Allowed folders: `posts | avatars | verification`
- Allowed mime: `image/* | video/*`
- Output:
```json
{
  "signedUrl": "https://...",
  "key": "avatars/<auth_user_uuid>/<uuid>-avatar.jpg",
  "publicUrl": "https://cdn.outing.app/avatars/<auth_user_uuid>/<uuid>-avatar.jpg"
}
```
- Typical failures:
  - `401 Unauthorized`: missing/expired/invalid JWT
  - `400`: invalid payload or unsupported folder/mime
  - `403`: disallowed web origin (if CORS restricted)

## RPC Contracts

### `rpc('get_bootstrap_state_v1')`
- Purpose: one-shot authenticated app bootstrap/sync payload
- Called by: `syncBackendData`
- Auth context: implicit via JWT (`auth.uid()`)
- Input: none
- Privacy: intentionally excludes sensitive contact fields (for example `phone`, `email`)
- Output:
```json
{
  "profile": { "id": "uuid", "name": "", "first_name": "", "last_name": "", "username": "", "city": "", "bio": "", "avatar_url": "", "age": 28, "gender": "" },
  "activities": [{ "activity_id": "hiking" }],
  "groups": [{ "id": 1, "name": "", "activity_id": "", "host_id": "uuid", "is_private": true, "description": "", "created_at": "" }],
  "memberships": [{ "group_id": 1, "user_id": "uuid" }],
  "outings": [{ "id": 1, "title": "", "activity_id": "", "group_id": 1, "start_time": "", "max_attendees": 10, "description": "", "host_id": "uuid", "created_at": "" }],
  "attendance": [{ "outing_id": 1, "status": "going", "user_id": "uuid" }]
}
```

### `rpc('get_my_app_snapshot')`
- Status: compatibility alias to `get_bootstrap_state_v1`.

### `rpc('get_feed')`
- Purpose: ranked feed retrieval
- Called by: `fetchFeed`

### `rpc('get_feed_v1')`
- Purpose: versioned alias for `get_feed` (preferred)
- Called by: `fetchFeed` with compatibility fallback

### `rpc('get_nearby_outings')`
- Purpose: nearby outings lookup
- Called by: `fetchNearbyOutings`

### `rpc('get_nearby_outings_v1')`
- Purpose: versioned alias for `get_nearby_outings` (preferred)
- Called by: `fetchNearbyOutings` with compatibility fallback

### `rpc('set_my_location')`
- Purpose: persist profile geography from device location
- Input:
```json
{
  "p_lat": 18.5204,
  "p_lng": 73.8567,
  "p_city": "Pune"
}
```

### `rpc('set_my_location_v1')`
- Purpose: versioned alias for `set_my_location` (preferred)
- Called by: onboarding/profile save with compatibility fallback

## Table Mutation Contracts Used by Client
- `profiles`: onboarding/profile updates (`username`, `name`, `phone`, `avatar_url`, `city`, `bio`, `age`, `gender`)
- `user_activities`: selected interests (`user_id`, `activity_id`)
- `groups`: creation/metadata (`name`, `host_id`, `is_private`, ...)
- `group_members`: membership upsert (`group_id`, `user_id`, `role`)
- `outings`: outing creation (`title`, `group_id`, `host_id`, `start_time`, ...)
- `outing_attendees`: RSVP state (`outing_id`, `user_id`, `status`)
- `posts`: post creation (`user_id`, `caption`, `media_url`, ...)
- `post_likes`: like/unlike (`post_id`, `user_id`)
- `post_comments`: comments (`post_id`, `user_id`, `text`)
- `conversations`, `conversation_participants`, `messages`: group chat persistence

## Request Reduction Strategy (All App Operations)
- Read-heavy boot flow: use `get_bootstrap_state_v1` instead of multi-table fan-out.
- Feed and discovery: keep RPCs (`get_feed`, `get_nearby_outings`) as server-computed contracts.
- Mutations: write minimal rows, then trigger throttled bootstrap refresh for consistency.
- Avoid duplicate reads by deduping in-flight requests and using short sync cooldown.

## Invalid JWT (401) Diagnosis
Given your curl sample, `401 Invalid JWT` most commonly means the bearer token is expired or malformed in transit.

Checklist:
1. Use a fresh `access_token` from an active session right before curl.
2. Send exactly one bearer token in `Authorization`, no extra quotes/newlines.
3. Keep `apikey` as anon key, but auth identity must come from bearer JWT.
4. If token is stale, call login/refresh first, then retry.

Expected user-facing behavior:
- Client should show a friendly session-expired message and trigger re-auth, not raw `Edge Function returned non-2xx` text.
