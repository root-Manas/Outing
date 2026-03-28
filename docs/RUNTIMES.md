# Runtime Boundaries

This repo intentionally uses multiple runtimes, but with strict boundaries:

- `pnpm` + `node`: React Native app (`App.tsx`, `src/`, build/test/lint scripts)
- `deno` (via Supabase CLI): Edge Function code in `supabase/functions/`

## Package Manager Policy

- Use `pnpm` only for JS dependencies in this repo.
- Do not commit `package-lock.json` or `yarn.lock`.
- Canonical lockfile: `pnpm-lock.yaml`.

## TypeScript Policy

- Root `tsconfig.json` is app-only and excludes `supabase/` and `trigger/`.
- Run app typecheck with:
  - `pnpm typecheck`

## Supabase Edge Function Commands

- Local serve:
  - `pnpm supabase:function:serve`
- Deploy:
  - `pnpm supabase:function:deploy`
