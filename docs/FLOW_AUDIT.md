# Flow Audit

## Scope
- App: React Native client (`src/screens`, `src/store`, `src/services`)
- Backend: Supabase Auth + Postgres (RLS) + RPC + Edge Functions + R2
- Objective: verify CTA parity, data isolation, and request efficiency

## Status Legend
- `Backend`: persisted and read from backend source of truth
- `Partial`: backend-connected but still has local-first behavior or identity mismatch
- `Local`: client-only behavior, no durable backend parity

## Executive Summary
- Request optimization improved: bootstrap now uses one RPC (`get_bootstrap_state_v1`) instead of repeated fan-out table reads.
- Core auth/feed/upload paths are backend-backed.
- Several collaboration flows remain partial/local due to numeric-ID vs UUID identity mismatch.

## CTA Audit (Current)

### Onboarding
- Create Account / Login / Session refresh: `Backend`
- Profile completion + activity persistence + location RPC: `Backend`
- UX guard for partial onboarding completion after auth creation: `Partial`

### Feed
- Read feed (`get_feed` RPC): `Backend`
- Create post with upload URL + DB insert: `Partial` (needs stronger transactional finalize pattern)
- Like / comment write paths: `Partial` (write exists, list/read parity still mixed with local state)

### Outings and Groups
- Create outing/group + self membership/attendance write: `Partial`
- Join / RSVP / leave: `Partial`
- Host approval/decline and cross-user state propagation: `Local`/`Partial`

### Chat
- Group creation and send-group-message write path exists: `Partial`
- Direct message flows and most message lifecycle actions still local-first: `Local`

### Profile
- Edit profile + avatar upload path: `Backend`
- Some profile render fallback behaviors remain local-safe defaults: `Partial`

## Request-Fanout Findings
Previously observed repeated read cycle:
- `profiles`
- `user_activities`
- `groups`
- `group_members`
- `outings`
- `outing_attendees`

Now:
- Preferred path: single `rpc('get_bootstrap_state_v1')`
- Compatibility alias retained: `get_my_app_snapshot`
- Legacy multi-query fallback is still in code for safety when RPC is unavailable

## Security and Data Isolation Findings
- RLS and authenticated RPCs are in place for major tables.
- Edge upload signing validates JWT via `auth.getUser()` and folder/mime allow-lists.
- User-facing error messages should stay abstract; technical details should remain in dev logs only.

## Remaining Gaps to Reach Full Backend Parity
1. Replace numeric local user IDs with UUID-first identity model throughout store and screens.
2. Move all host moderation and direct-message flows to backend contracts.
3. Move notification state to backend persistence and read APIs.
4. Add end-to-end tests for auth -> onboarding -> upload -> post -> read.

## Completed in This Pass
- Added developer-facing bootstrap RPC name: `get_bootstrap_state_v1`.
- Kept old RPC name as compatibility alias.
- Updated app sync path to prefer new RPC.
- Standardized versioned RPC aliases for feed/nearby/location (`get_feed_v1`, `get_nearby_outings_v1`, `set_my_location_v1`) with legacy fallback.
- Minimized bootstrap payload by excluding direct contact PII fields.
- Re-audited and updated docs to reflect current route contracts and optimization strategy.
