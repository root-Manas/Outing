# API Reference

## Base
- Supabase project URL: `SUPABASE_URL` from env
- Auth header: `Authorization: Bearer <access_token>` for all protected calls
- Content type: `application/json`

## Auth Routes
### `POST /auth/v1/signup`
- Purpose: Create account
- Body:
```json
{
  "email": "user@example.com",
  "password": "string",
  "data": {
    "first_name": "string",
    "last_name": "string",
    "full_name": "string"
  }
}
```
- Response: Supabase auth user + optional session/error

### `POST /auth/v1/token?grant_type=password`
- Purpose: Sign in with email/password
- Body:
```json
{
  "email": "user@example.com",
  "password": "string"
}
```
- Response: session tokens, user

### `POST /auth/v1/authorize`
- Purpose: OAuth sign-in (Google)
- Input: provider + redirect options
- Response: auth URL/session per Supabase flow

### `GET /auth/v1/user`
- Purpose: Refresh/read active session user
- Response: current authenticated user

## Edge Function
### `POST /functions/v1/generate-upload-url`
- Source: `supabase/functions/generate-upload-url/index.ts`
- Purpose: Return pre-signed R2 upload URL for media
- Body:
```json
{
  "fileName": "photo.jpg",
  "fileType": "image/jpeg",
  "folder": "posts"
}
```
- Response:
```json
{
  "signedUrl": "https://...",
  "key": "posts/<uuid>-photo.jpg",
  "publicUrl": "https://cdn.outing.app/posts/<uuid>-photo.jpg"
}
```
- Errors:
  - `400` if missing fields
  - `400` if `fileType` is not `image/*` or `video/*`

## RPC Functions
### `rpc('get_feed')`
- Source: `supabase/migrations/20260328000008_feed_algorithm.sql`
- Purpose: Personalized feed retrieval with relevance scoring
- Args:
```json
{
  "p_user_id": "uuid",
  "p_lat": 18.5204,
  "p_lng": 73.8567,
  "p_radius_m": 20000,
  "p_limit": 20,
  "p_offset": 0
}
```
- Returns: list of posts joined with author metadata + `relevancy_score`

### `rpc('get_nearby_outings')`
- Source: `supabase/migrations/20260328000000_initial_schema.sql`
- Purpose: Outings within radius from coordinates
- Args:
```json
{
  "lat": 18.5204,
  "lng": 73.8567,
  "radius_m": 10000
}
```
- Returns: matching `outings` rows

## Table APIs Used by App
### `profiles`
- Read: own profile (`select`)
- Update: onboarding/profile updates (`update` where `id = auth.uid()`)
- Input fields used: `name`, `first_name`, `last_name`, `username`, `phone`, `bio`

### `user_activities`
- Insert: selected onboarding activities
- Body items:
```json
{ "user_id": "uuid", "activity_id": "running" }
```

### `posts`
- Insert: feed post creation
- Body fields used:
```json
{
  "user_id": "uuid",
  "text": "string",
  "activity_id": "running",
  "outing_id": 12,
  "media_url": "https://...",
  "media_kind": "image",
  "location_name": "Pune"
}
```

## RLS Expectations
- Policies were hardened in migration `20260328000010_harden_rls_and_purge_data.sql`.
- Access is user-scoped for app data (own profile/data, memberships, messages, etc.).
- If a request returns empty unexpectedly, verify auth session and JWT role.

## Validation Checklist
1. `npm run typecheck` passes.
2. `npx eslint . --quiet` passes.
3. Auth signup/signin returns valid session.
4. `generate-upload-url` returns `signedUrl` and upload works.
5. `get_feed` and `get_nearby_outings` return data only for allowed scope under current RLS.
