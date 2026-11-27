# Outing (`outing-rn`)

A social outings, community feed, and realtime chat mobile application built with **React Native**, **Supabase**, **Cloudflare R2**, and **Vercel** deep-link/binary distribution.

---

## High-Level Architecture

```mermaid
flowchart TD
  Client["React Native App (0.84.1 / React 19 / TS 5.8)"]
  Store["Zustand Store + AsyncStorage (src/store/appStore.ts)"]
  Nav["React Navigation (5 Tabs + Stack Screens)"]
  SupaAuth["Supabase Auth (JWT / auth.uid)"]
  SupaDB["Supabase Postgres 17 + PostGIS (RLS + *_v1/*_v2/*_v3 RPCs)"]
  SupaEdge["Supabase Edge Functions (generate-upload-url, chat-media, story-media, dispatch-push, keepalive)"]
  SupaRT["Supabase Realtime"]
  R2["Cloudflare R2 (Media Storage)"]
  Trigger["Trigger.dev (trigger/jobs.ts)"]
  Vercel["Vercel Share Site (getouting.vercel.app)"]
  Cinder["GitHub Releases (root-Manas/cinder-4821)"]

  Client --> Nav
  Client --> Store
  Client --> SupaAuth
  Client --> SupaDB
  Client --> SupaRT
  Client --> SupaEdge
  SupaEdge --> R2
  SupaDB --> Trigger
  Vercel -->|"302 /download & /android-version.json"| Cinder
  Vercel -->|"outing://share/* & .well-known/*"| Client
```

---

## App Design & Core Flows

### Navigation ([src/navigation/AppNavigator.tsx](src/navigation/AppNavigator.tsx))
- **Startup & Auth Gate** ([App.tsx](App.tsx), [src/services/appSession.ts](src/services/appSession.ts)): Waits for Zustand `AsyncStorage` hydration (with `safeStorage` in-memory fallback), listens to Supabase `onAuthStateChange`, restores session, flushes pending uploads, and refreshes notifications/relationships.
- **5 Bottom Tabs**:
  - `OutingsTab` ([OutingsScreen.tsx](src/screens/OutingsScreen.tsx)) — Discover nearby/public outings, filter by activity/date, and create outings.
  - `FeedTab` ([FeedScreen.tsx](src/screens/FeedScreen.tsx)) — Ranked/personalized community feed, likes, comments, saved posts, and media composer.
  - `SearchTab` ([SearchOverlayScreen.tsx](src/screens/SearchOverlayScreen.tsx)) — People, group, and outing discovery respecting privacy settings.
  - `ChatTab` ([ChatScreen.tsx](src/screens/ChatScreen.tsx), [ChatListScreen.tsx](src/screens/chat/ChatListScreen.tsx)) — Direct and group conversations.
  - `MeTab` ([MeScreen.tsx](src/screens/MeScreen.tsx)) — Member profile, activities, and settings.
- **Stack Routes**: `CreateOuting`, `CreateChatGroup`, `OutingDetails`, `GroupDetails`, `PostDetails`, `UserDetails`, `Notifications`, `MyOutings`, `EditProfile`, `SearchOverlay`.

### UI/UX & Client State
- **Theming** ([src/theme/tokens.ts](src/theme/tokens.ts), [src/theme/ThemeContext.tsx](src/theme/ThemeContext.tsx)): Light and dark `ThemeTokens`, consistent spacing scale (`sp`), and `Syne` / `DM Sans` typography (`@fontsource/syne`, `@fontsource/dm-sans`).
- **Primitives** ([src/components/](src/components/)): `NeoCard`, `NeoBtn`, `NeoInput`, `Header`, `Tags`, `SLabel`, `FadeInUp`, `ErrorBoundary`, `ErrorToast`, `PermissionGate`.
- **Request Efficiency** ([src/services/supabaseRequest.ts](src/services/supabaseRequest.ts)): Single-shot `get_bootstrap_state_v1` RPC on startup, optimistic Zustand updates with a throttled bootstrap refresh, and `withAuthRetry` / `ensureValidSession` token handling.

---

## Backend & Database Architecture (Supabase)

- **Postgres 17 + PostGIS** (`ap-south-1`, `ACTIVE_HEALTHY`):
  - **`public` schema** (19 app tables, all with RLS enabled): `profiles`, `activities`, `user_activities`, `groups`, `group_members`, `outings`, `outing_attendees`, `posts`, `post_likes`, `post_comments`, `conversations`, `conversation_participants`, `messages`, `message_read_receipts`, `follows`, `blocks`, `user_notifications`, `user_devices`, `user_settings`.
  - **`outing_access_private` schema**: `activity_affinity`, `onboarding_completions`, `recommendation_members`, `saved_posts` (RLS enabled).
  - **`outing_chat_private` schema**: `group_photos`, `live_delivery_config`, `live_delivery_queue`, `message_key` (per-installation encryption keys), `push_deliveries`, `stories`.
- **Security & Contracts** ([docs/API_REFERENCE.md](docs/API_REFERENCE.md)):
  - All user-scoped tables enforce RLS; server-side authorization derives identity from `auth.uid()` rather than client-supplied IDs.
  - PII (`email`, `phone`) is excluded from URL paths/queries and default bootstrap payloads.
  - Versioned RPCs (`*_v1`, `*_v2`, `*_v3`) handle bootstrap, feed ranking, discovery, outing creation/attendance, encrypted chat messaging, and social actions.
- **Edge Functions** (`supabase/functions/`):
  - `generate-upload-url` — Issues pre-signed Cloudflare R2 PUT URLs (`posts`, `avatars`, `verification`).
  - `chat-media` & `story-media` — Private media access for chat attachments and stories.
  - `dispatch-push` — Push notification delivery.
  - `keepalive` — Database keepalive check.

---

## Media, Web Deep Links & Release Distribution

- **Media Storage**: Direct client PUT uploads to **Cloudflare R2** via pre-signed URLs from `generate-upload-url` ([src/services/uploadService.ts](src/services/uploadService.ts)).
- **Background Jobs**: Trigger.dev tasks in [trigger/jobs.ts](trigger/jobs.ts).
- **Web & Deep Links** (`../outing-complete/share-site` on Vercel -> `https://getouting.vercel.app`):
  - `/s/{post,outing,group,profile,invite}` serves OG/Twitter preview pages with `outing://share/...` deep links.
  - `/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association` handle Android/iOS universal link verification.
  - `/download` and `/android-version.json` resolve the latest stable `vX.Y.Z` release (`cinder-4821-X.Y.Z.apk`) from `https://github.com/root-Manas/cinder-4821`.
- **Environments & CI/CD** ([docs/ENVIRONMENT_STRATEGY.md](docs/ENVIRONMENT_STRATEGY.md)):
  - `dev` -> `staging` -> `main` (production) with isolated Supabase projects, R2 buckets, and EAS profiles (`eas.json`).
  - GitHub Actions: [ci.yml](.github/workflows/ci.yml), [deploy-dev.yml](.github/workflows/deploy-dev.yml), [deploy-staging.yml](.github/workflows/deploy-staging.yml), and [deploy-production.yml](.github/workflows/deploy-production.yml).

---

## Local Development & Quality Gates

```bash
# Install dependencies
pnpm install

# Run TypeScript, ESLint, and Jest unit tests
pnpm run typecheck && pnpm run lint && pnpm test -- --watchAll=false

# Run Metro / Android / iOS
pnpm start
pnpm run android
pnpm run ios
```

> **Note**: Never run `pnpm run seed:test-data:flush`, `supabase db reset`, or remote `supabase db push` against staging/production without explicit confirmation. See [docs/README.md](docs/README.md) for the full documentation index.
