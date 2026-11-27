---
name: outing-supabase-safety
description: >-
  Safe workflow for inspecting or authoring Supabase Postgres migrations,
  RLS policies, RPCs, and Edge Functions in Outing without risking data loss or downtime.
---

# Outing Supabase Safety

Use this skill whenever a task touches `supabase/migrations/`, `supabase/functions/`, `supabase/tests/`, or backend API contracts.

## Before Editing
1. Check `docs/API_REFERENCE.md` and `docs/DB_ACTUAL_SCHEMA.md` for existing RPC contracts and table schemas.
2. Review the latest migrations in `supabase/migrations/` to match naming and numbering (`YYYYMMDD0000XX_<name>.sql`).

## Required Security & Contract Rules
- **RLS**: Every user-scoped table must have Row Level Security enabled.
- **Auth**: Always derive identity from `auth.uid()` server-side; never trust client-passed user IDs.
- **Versioned RPCs**: Name new RPCs `get_<domain>_v1`, `set_<domain>_v1`, or `<action>_<domain>_v1`.
- **Zero-downtime**: Prefer additive migrations (`ADD COLUMN IF NOT EXISTS`, new `*_v2` RPCs) over breaking renames/drops.
- **Tests**: Add or update SQL verification in `supabase/tests/`.

## Destructive Action Guardrail
- **Never** run `supabase db push`, `supabase db reset`, `supabase functions deploy`, or any command targeting remote `dev`/`staging`/`prod` projects without explicit user confirmation.
