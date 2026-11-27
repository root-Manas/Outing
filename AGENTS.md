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
- **Client**: React Native `0.84.1` + React `19.2.3` + TypeScript `5.8` + Zustand `5` (`src/store/appStore.ts`) + React Navigation (`src/navigation/AppNavigator.tsx`).
- **Backend**: Supabase Auth + Postgres (RLS + versioned `*_v1` RPCs) + Edge Functions (`supabase/functions/generate-upload-url`, `keepalive`).
- **Media**: Pre-signed PUT uploads to Cloudflare R2 via `generate-upload-url` (`src/services/uploadService.ts`).
- **Background jobs**: Trigger.dev (`trigger/jobs.ts`).
- **Website, Deep Links & Binary Distribution**: Sibling `../outing-complete/share-site` deploys to Vercel (`root-manas-projects/outing`, `https://getouting.vercel.app`, `legacyHost: outing-woad.vercel.app` in `../outing-complete/share-config.json`). `/download` and `/android-version.json` resolve the latest stable `vX.Y.Z` release (`cinder-4821-X.Y.Z.apk`) from `https://github.com/root-Manas/cinder-4821`.
- **Shell Token Efficiency**: `rtk` (`0.42.4`) is installed — use RTK compact wrappers / `rtk proxy` for shell commands per `../AGENTS.md`.
- **Environments**: `dev` -> `staging` -> `main` (prod). See `docs/ENVIRONMENT_STRATEGY.md`.

## Key Directories & Files
- Startup & session restore: `App.tsx`, `src/services/appSession.ts`
- State & persistence: `src/store/appStore.ts` (AsyncStorage + `safeStorage` fallback)
- Services: `src/services/` (`profileService.ts`, `socialService.ts`, `outingAttendance.ts`, `chatPhotoService.ts`, `notificationService.ts`, `permissionService.ts`, `supabaseRequest.ts`)
- Screens: `src/screens/` (`OutingsScreen.tsx`, `FeedScreen.tsx`, `chat/`, `details/`, `onboarding/`)
- UI & Theme: `src/theme/tokens.ts`, `src/theme/ThemeContext.tsx`, `src/components/` (`NeoCard`, `NeoBtn`, `NeoInput`, `ErrorBoundary`, `ui/ErrorToast`, `PermissionGate`)
- Database: `supabase/migrations/`, `supabase/tests/`
- Docs: `docs/README.md` (index of all architecture, schema, QA, and release docs)

## Security & Data Contracts
- **RLS required** on all user-scoped tables; authorize server-side with `auth.uid()` — never trust client-supplied user IDs.
- **PII minimization**: Never put `email` or `phone` in URL paths/queries or default bootstrap payloads unless explicitly required.
- **Schema changes**: Always via versioned SQL in `supabase/migrations/`; never edit staging/prod schemas manually.
- **RPCs**: Use versioned naming (`get_<domain>_v1`, `set_<domain>_v1`, `<action>_<domain>_v1`).
