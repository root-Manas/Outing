---
id: migration-safety
name: Supabase migration safety check
mode: warning
report: coderabbit
paths:
  - "supabase/migrations/**/*.sql"
---
Check that new or modified SQL migrations avoid destructive data loss, enforce RLS on new user tables, set explicit `search_path` on `SECURITY DEFINER` functions, and avoid unnecessary table locks.
