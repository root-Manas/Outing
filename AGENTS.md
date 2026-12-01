# Outing (`outing-rn`) — Agent Rules & Project Context

## Core Operating Rules
0. **Language**: Always communicate with the user in plain, clear English.
1. **Learn first**: Read the relevant docs (`docs/CURRENT_STATE.md`, `docs/API_REFERENCE.md`, `docs/DEVELOPER_GUIDE.md`) and locate symbols with search before reading or editing code.
2. **Question before changing**: Before every change, verify it clearly improves **safety, security, efficiency, or UI/UX value**. If not, rethink or ask the user.
3. **Token efficiency**: Use targeted searches and bounded `read_file` line ranges. Rely on `.agents/skills/*` for repeatable workflows instead of re-exploring the codebase.
4. **Use skills for everything**: Check `.agents/skills/` and installed skills before starting any task.
5. **Never lose data / Never take the server down / Never run destructive actions without asking**:
   - Never run `git reset --hard`, `git checkout --`, `git clean`, `rm` on tracked/untracked work, `seed:test-data:flush`, `supabase db reset`, `supabase db push` to staging/prod, or production deploys without explicit user approval.
   - Be mindful of uncommitted local changes in the working tree.
6. **Remember everything**: Keep architecture decisions, contracts, and learnings accurate here or in `docs/` when they change.

## Architecture & Project Map
- **Client**: React Native `0.84.1` + React `19.2.3` + TypeScript `5.8` + Zustand `5` (`src/store/appStore.ts`) + React Navigation (`src/app/AppNavigator.tsx`).
- **Backend**: Supabase Auth + Postgres (RLS + versioned `*_v1` RPCs) + Edge Functions (`supabase/functions/generate-upload-url`, `keepalive`).
- **Media**: Pre-signed PUT uploads to Cloudflare R2 via `generate-upload-url` (`src/features/media/uploadService.ts`).
- **Background jobs**: Trigger.dev (`trigger/jobs.ts`).
- **Website, Deep Links & Binary Distribution**: The checkout’s `share-site/` deploys to Vercel (`root-manas-projects/outing`, `https://getouting.vercel.app`, `legacyHost: outing-woad.vercel.app` in `share-config.json`). `/download` and `/android-version.json` resolve the latest stable `vX.Y.Z` release (`cinder-4821-X.Y.Z.apk`) from `https://github.com/root-Manas/cinder-4821`.
- **Shell Token Efficiency**: `rtk` (`0.42.4`) is installed — use RTK compact wrappers / `rtk proxy` for shell commands per `../AGENTS.md`.
- **Release target**: The user uses production. Keep local work local until a release is requested. Production Android signing uses the manual `.github/workflows/sign-android.yml` workflow.

## Key Directories & Files
- Startup & session restore: `App.tsx`, `src/features/auth/appSession.ts`
- State & persistence: `src/store/appStore.ts` (AsyncStorage + `safeStorage` fallback)
- Feature logic: `src/features/` (auth, feed, chat, notifications, outings, people, reports). Shared clients and utilities live in `src/lib/`.
- Screens: `src/pages/`, grouped by feature; navigation lives in `src/app/`.
- UI & Theme: `src/theme/tokens.ts`, `src/theme/ThemeContext.tsx`, `src/components/` (`NeoCard`, `NeoBtn`, `NeoInput`, `ErrorBoundary`, `ErrorToast`, `PermissionGate`)
- Database: `supabase/migrations/`, `supabase/tests/`
- Docs: `docs/README.md` (index of all architecture, schema, QA, and release docs)

## Security & Data Contracts
- **RLS required** on all user-scoped tables; authorize server-side with `auth.uid()` — never trust client-supplied user IDs.
- **PII minimization**: Never put `email` or `phone` in URL paths/queries or default bootstrap payloads unless explicitly required.
- **Schema changes**: Always via versioned SQL in `supabase/migrations/`; never edit staging/prod schemas manually.
- **RPCs**: Use versioned naming (`get_<domain>_v1`, `set_<domain>_v1`, `<action>_<domain>_v1`).

## People, outings, and Places

- Use server UUIDs for people and database outing IDs for outings. The numeric user IDs in Zustand are display keys that can collide. Bootstrap returns the viewer’s memberships and cannot supply a full group roster.
- Migration `20261201000003_people_graph.sql` ranks people from shared past outings, shared activities, reciprocal accepted follows, recency, and city. Discovery falls back to `discover_people_v1` for cold starts. The create flow offers suggestions during Host Approval setup. Passing an existing outing ID to the suggestion RPC requires its host.
- Count only `going` and `attended` for occupancy and followed-attendee counts. Public instant-join outings may show aggregate counts before joining. Approval-only and private outings require roster access. Preserve two-way block checks and profile visibility. For You applies a capped social boost to its first 24 candidates. All keeps its existing ordering.
- Migration `20261201000004_outing_places.sql` links verified venue pins to shared Places. Maps and distance calculations use the authored point. The rounded coordinates identify a place and must never replace the meeting point. Plain text, unresolved links, and conflicting pins remain unlinked. The detail RPC returns up to eight visible upcoming public outings at the same place.
- Keep graph reads bounded on the free tier. Scheduled relationship materialization and embeddings are deferred. Check real query latency and I/O before adding background refreshes.

## Local verification

Run these from the app checkout:

```powershell
rtk proxy node node_modules/typescript/bin/tsc --noEmit
rtk proxy node node_modules/eslint/bin/eslint.js . --quiet
rtk proxy node node_modules/jest/bin/jest.js --runInBand --silent
```

For changes to graph or place visibility, also run `supabase/tests/people_graph.test.sql` and `supabase/tests/outing_places.test.sql` against a local PostgreSQL/PostGIS database with the prerequisite migrations. Check older APK behavior when adding an RPC. Confirm live migration history separately before any authorized rollout.

## Lessons from implementation

| What happened or what we decided | How we handled it and how to check it |
| --- | --- |
| The snapshot mapper assigned the signed-in user to every membership row. Ordinary bootstrap data hid the bug because its query currently returns only that user’s memberships. | Map each row’s actual `user_id` and deduplicate per group. The snapshot regression in `__tests__/appStore.behavior.test.ts` supplies two distinct users and repeats one row. |
| My first social-proof query applied the named-roster gate to every count. That hid the discovery signal on public instant-join outings until after someone joined. | Allow aggregate counts before joining those outings. Keep names behind roster access and gate approval-only and private counts. `supabase/tests/people_graph.test.sql` checks these permissions separately. |
| A Google Maps link could contain both the venue name in its path and exact coordinates in its query. Reading the query for both fields turned “River Park” into “Pinned location.” | Read the name and pin separately. A map viewport alone is insufficient evidence of a meeting point. Both cases have regressions in `__tests__/outingSchedule.test.ts`. |
| A general directory fallback is useful for a new account, but using it after a host-only invite lookup fails would show suggestions outside that outing’s eligibility rules. | Restrict the fallback to general discovery or draft invitations. An existing outing keeps its host-scoped result, including an empty result or error. `__tests__/peopleSuggestions.test.tsx` covers permission denial, a missing RPC, and switching accounts during a request. |
| We chose live ranking because attendance rows have no change timestamp for incremental refresh, and enumerating every attendee pair grows quadratically with outing size. | Query signals for the current viewer. Revisit a scheduled table if production measurements show a specific query needs it. The unit and database tests establish behavior; production latency is still unmeasured. |
| Matching venues by proximity alone can merge two businesses in one building. Rounding a meeting pin can also change where Maps sends people. | Match normalized names with a coordinate cell and use finer precision for unnamed pins. Keep the authored coordinates for navigation. A venue near a cell boundary can remain split. `supabase/tests/outing_places.test.sql` covers distinct businesses, small pin variations, and preservation of the exact pin. |
