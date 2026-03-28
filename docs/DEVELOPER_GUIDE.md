# Outing Developer Guide

## 1. What This Project Is

Outing is a React Native app for community outings, social feed, chat, and trust/verification flows.

Current stack:

- Mobile app: React Native `0.84.1` + React `19`
- State: Zustand (`src/store/appStore.ts`)
- Navigation: React Navigation (tabs + stack)
- Backend: Supabase (Postgres, Auth, Edge Functions)
- Media upload: Cloudflare R2 via Supabase Edge Function pre-signed URLs
- CI/CD: GitHub Actions in `.github/workflows`

## 2. Runtime Boundaries

- Node + pnpm: App runtime/tooling (`App.tsx`, `src/`, tests, lint, typecheck)
- Deno: Supabase Edge Functions (`supabase/functions/**`)
- SQL migrations: `supabase/migrations/**`

Policy:

- Use `pnpm` only for package management in this repo
- Canonical lockfile: `pnpm-lock.yaml`
- `package-lock.json` and `yarn.lock` are ignored

## 3. Prerequisites

- Node `>= 22.11.0`
- pnpm `10.x`
- Java 17 (Android build)
- Android SDK + emulator/device (for Android run)
- Xcode + CocoaPods (for iOS run)
- Supabase CLI (for function serve/deploy)

## 4. First-Time Setup

1. Install dependencies:
```bash
pnpm install
```

2. Create local env:
```bash
copy .env.example .env
```

3. Start Metro:
```bash
pnpm start
```

4. Run Android:
```bash
pnpm android
```

5. Run iOS:
```bash
pnpm ios
```

## 5. Core Scripts

- App lint:
```bash
pnpm lint
```

- Full-repo lint:
```bash
pnpm lint:all
```

- App typecheck:
```bash
pnpm typecheck
```

- Unit tests:
```bash
pnpm test
```

- Supabase function local serve:
```bash
pnpm supabase:function:serve
```

- Supabase function deploy:
```bash
pnpm supabase:function:deploy
```

## 6. App Boot Flow

Entry:

- `App.tsx`

Boot sequence:

1. Enables Android layout animation experimental flag
2. Wraps app with `SafeAreaProvider` and `ThemeProvider`
3. Waits for Zustand persistence hydration
4. If onboarding incomplete: renders `OnboardingScreen`
5. Otherwise: mounts `NavigationContainer` + `AppNavigator`

## 7. Navigation Architecture

File:

- `src/navigation/AppNavigator.tsx`

Tab routes:

- `OutingsTab` -> `OutingsScreen`
- `FeedTab` -> `FeedScreen`
- `SearchTab` -> `SearchOverlayScreen`
- `ChatTab` -> `ChatScreen`
- `MeTab` -> `MeScreen`

Stack routes:

- `GroupDetails`
- `OutingDetails`
- `UserDetails`
- `CreateOuting`
- `CreateChatGroup`
- `Notifications`
- `MyOutings`
- `EditProfile`
- `CommunityVerification`

UX behavior:

- Floating create FAB appears on Outings + Feed tabs
- FAB routes to create outing or open feed composer

## 8. State Management (Zustand)

File:

- `src/store/appStore.ts`

Major state domains:

- Auth/onboarding/session/profile
- Outings/groups/members/participants
- Feed/posts/likes/comments/saved
- Chat direct/group threads and requests
- Notifications/safety actions
- Discovery and verification integrations

Primary action groups:

- Onboarding/profile: `completeOnboarding`, `updateProfile`
- Outings: `createOuting`, `rsvpOuting`, `acceptInvitation`
- Social graph: `followUser`, `requestChat`, `sendNote`
- Chat: `sendDirectMessage`, `sendGroupMessage`, `editMessage`, `deleteMessage`
- Feed: `createPost`, `likePost`, `addComment`, `toggleCommentVote`
- Backend sync: `fetchFeed`, `fetchNearbyOutings`, `signUpWithEmailPassword`, `signInWithEmailPassword`, `signInWithOAuth`, `setUsername`, `requestCommunityVerification`

Persistence:

- Zustand `persist` with AsyncStorage fallback wrapper
- Partial state persistence via `partialize`

## 9. Theme System

Files:

- `src/theme/ThemeContext.tsx`
- `src/theme/tokens.ts`

Behavior:

- Light/dark tokens via context
- `toggle()` exposed from theme provider
- UI components consume `useTheme()` for tokenized colors/spacing

## 10. Data Sources

Mock data:

- `src/data/mock.ts`

Live backend integration points:

- Supabase client: `src/services/supabaseClient.ts`
- Upload flow: `src/services/uploadService.ts`

Current note:

- Some features remain hybrid (local mock + backend calls) while backend integration is being completed.

Auth flow note (strict email verification + OAuth):

- Email path: `signUpWithEmailPassword` creates account, then user verifies via Supabase email confirmation link.
- After email verification, client signs in with `signInWithEmailPassword`.
- OAuth path: client starts `signInWithOAuth` (`google` or `apple`) and refreshes session after browser flow.
- Username is collected post-auth and persisted with `setUsername`; it must be globally unique (`profiles_username_unique_idx` migration).

## 11. Backend (Supabase) Model

Migrations folder:

- `supabase/migrations/`

Core schema includes:

- `profiles`
- `activities`
- `user_activities`
- `groups`
- `group_members`
- `outings`
- `outing_attendees`
- `posts`
- `post_likes`
- `post_comments`
- `conversations`
- `conversation_participants`
- `messages`
- `verification_requests`

Security model:

- RLS enabled on all core tables
- Policies define read/write ownership checks

Geo/search:

- PostGIS enabled
- `get_nearby_outings(...)` function for distance-based outing discovery

## 12. Edge Function: Upload URL Generation

File:

- `supabase/functions/generate-upload-url/index.ts`

What it does:

1. Validates request method + payload
2. Reads R2 credentials from env
3. Sanitizes folder/file segments
4. Generates signed PUT URL using S3-compatible R2 client
5. Returns `{ signedUrl, key, publicUrl }`

Why this exists:

- App uploads media directly to object storage without exposing secret keys client-side

## 13. Verification Flow

UI:

- `src/screens/CommunityVerificationScreen.tsx`

Store action:

- `requestCommunityVerification(docType, docUri)`

Backend path:

1. Upload proof image to R2 via edge function
2. Insert `verification_requests` row
3. Set profile verification status to `pending`

## 14. CI/CD (GitHub Actions)

Workflows:

- `.github/workflows/ci.yml`
- `.github/workflows/deploy-staging.yml`
- `.github/workflows/deploy-production.yml`

CI checks:

- App lint (`pnpm lint`)
- App typecheck (`pnpm typecheck`)
- Unit tests
- Deno check for edge function
- Android debug build (`assembleDebug`)

Deploy pipelines:

- Staging: branch `staging`
- Production: version tags (`v*`) or manual dispatch

How to use it:

1. Push a branch and open a PR to `develop`, `staging`, or `main`
2. GitHub automatically runs `CI` workflow
3. Review check results in:
   - GitHub -> repository -> `Actions` tab
   - Or directly on the PR checks panel
4. Recommended branch protection required checks:
   - `Lint & Type Check`
   - `Edge Function Check (Deno)`
   - `Unit Tests`
   - `Build Android (Debug)`

## 15. Secrets and Env Rules

Never commit:

- service-role keys
- database passwords
- storage secrets
- personal access tokens

Use:

- GitHub Actions secrets for CI/CD
- Supabase project secrets for edge functions
- Local `.env` for developer-only testing (gitignored)

## 16. Troubleshooting

Metro port conflict:

- If `8081` busy, accept alternate port or kill stale metro process

Android dependency resolution issues:

- Check `android/build.gradle` repositories include local async-storage Maven path

TypeScript errors from backend folders:

- Use app-only typecheck via `pnpm typecheck` (tsconfig already scoped)

Supabase function issues:

- Validate env vars used by edge function are set in Supabase secrets/local env

## 17. Current Known Gaps

- Some screens still use `any` navigation typing
- Lint debt remains in several files
- Supabase client currently contains hardcoded values and should move to env imports
- Trigger jobs (`trigger/jobs.ts`) are present but not yet integrated into CI/runtime execution here

## 18. Recommended Dev Workflow

1. Pull latest `main`
2. `pnpm install`
3. `pnpm typecheck`
4. `pnpm lint`
5. `pnpm test`
6. Run app locally (`pnpm start` + `pnpm android`/`pnpm ios`)
7. Before PR, ensure CI-equivalent checks pass locally
