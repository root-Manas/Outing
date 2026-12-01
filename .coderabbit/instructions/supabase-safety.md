---
id: supabase-safety
name: Supabase migrations, RLS, and Edge Functions
paths:
  - "supabase/**/*"
---
- For Postgres migrations (`supabase/migrations/**`): flag table rewrites or long locks (`ALTER TABLE ... ADD COLUMN ... DEFAULT` on large tables without care, non-concurrent index creation on active tables), destructive `DROP`/`TRUNCATE` without explicit guard, and missing idempotency (`IF NOT EXISTS` / `CREATE OR REPLACE` where appropriate).
- For RLS policies and RPCs: verify `ENABLE ROW LEVEL SECURITY` is active on user-data tables, policies scope access to `auth.uid()` or membership checks, and `SECURITY DEFINER` functions use an empty or explicitly trusted search path, keep writable schemas out of name resolution, and enforce the intended caller permissions.
- For Edge Functions (`supabase/functions/**`): verify JWT/auth checks, input validation, CORS headers, and that service-role keys are never exposed to clients.
