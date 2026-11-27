---
name: outing-verify-and-gate
description: >-
  Run Outing's TypeScript, ESLint, and Jest verification gates in a single
  token-efficient pass without touching live databases or destructive scripts.
---

# Outing Verify and Gate

Use this skill after making code changes in `outing-rn` to verify type safety, lint rules, and unit tests.

## Safe Verification Command

Run all local quality gates in one chained command:

```bash
pnpm run typecheck && pnpm run lint && pnpm test -- --watchAll=false
```

## Notes & Guardrails
- `pnpm run typecheck` runs `tsc --noEmit -p tsconfig.json` (excludes `supabase/`, `trigger/`, `android/`, `ios/`).
- `pnpm run lint` runs ESLint on `src` and `App.tsx`.
- `pnpm test -- --watchAll=false` runs Jest against mocked backend responses in `__tests__/`.
- **Never** run `pnpm run seed:test-data:flush` or `pnpm run smoke:backend:persistence` against staging/prod without explicit user confirmation.
- If a check fails, fix all reported errors before re-running.
