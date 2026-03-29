# Live Supabase DB Audit (2026-03-30)

This audit is based on direct queries to the live project database (`hsefqqmyrhjoavbfkexl`), not migration files.

## 1. Persistence Contract Status

## Fixed now
- `get_feed` and `get_feed_v1` return:
  - `likes_count`
  - `comments_count`
  - `liked_by_me`
- `get_nearby_outings_v1` returns:
  - `attendance_count`

Live verification sample:
- `get_feed_v1(...):` rows returned `likes_count`, `comments_count`, `liked_by_me` with persisted values.
- Example observed row: `likes_count=1`, `comments_count=1`, `liked_by_me=true`.

## Remaining persistence gaps (live schema)
- No `public.user_notifications` table.
- No `public.push_tokens` / `public.user_devices` table.
- `public.profiles` has no `is_private` column.
- `public.profiles` has no `last_seen` column.

## 2. Chat RPC Status (live)

Present in live DB:
- `get_or_create_direct_conversation_v1`
- `get_messages_for_conversations_v1`
- `chat_encrypt_text_v1`
- `chat_decrypt_text_v1`
- `encrypt_message_text_v1`
- Trigger `messages_encrypt_text_v1` exists on `public.messages`.

## 3. About `instance_id` and `00000000-0000-0000-0000-000000000000`

You asked what this is and whether it should be removed.

- `instance_id` is a Supabase Auth (GoTrue) internal tenancy/instance marker.
- In single-project setups, it is commonly the zero UUID (`00000000-0000-0000-0000-000000000000`).
- This is expected platform metadata, not an app bug.
- Do **not** drop or alter `auth.*` system columns/tables manually.

Live `instance_id` columns exist in:
- `auth.users`
- `auth.refresh_tokens`
- `auth.audit_log_entries`

## 4. SSO Cleanup Reality

Live DB check:
- `auth.sso_providers` row count: `0`
- `auth.sso_domains` row count: `0`

So there is nothing active to delete for SSO right now.

If you want SSO fully disabled operationally, do it in Supabase Auth provider settings (dashboard). Avoid dropping `auth.sso_*` tables.

## 5. Safe vs Unsafe Deletion

Safe targets (app-owned data only, if you explicitly want purge):
- Rows in `public.*` app tables (posts, likes, comments, outings, etc.).

Not safe to delete:
- Supabase-managed schemas/tables (`auth.*`, `storage.*`, `realtime.*`, `supabase_migrations.*`).
- Internal columns like `instance_id`.

## 6. Guardrails to prevent future contract drift

1. Keep RPC contracts versioned (`*_v1`, `*_v2`) and never remove fields silently.
2. Add a small contract smoke test that validates required RPC columns (`likes_count`, `liked_by_me`, etc.) against live DB in release checklist.
3. In frontend mapping, use backend fields as source of truth; fallback only for backward compatibility.
4. For every new UI count/badge, add the aggregate field to backend RPC at the same time.
