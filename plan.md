# Outing (`outing-rn`) — Architecture, Performance & Profiling Plan

> **Goal:** Industry-standard codebase organization, instant zero-transition UX, maximum runtime speed on mobile devices, and minimal server/database compute to stay well within **Supabase Free**, **Cloudflare Free**, **Vercel Free**, and **Trigger.dev Free** limits.

---

## 1. Zero-Transition & Instant-UI Policy

Transitions and decorative in-app effects waste frame time and perceived speed. Every screen change, modal, button tap, and cold start should feel instantaneous:

- **Remove JS Animated Splash (`src/components/SplashScreen.tsx`, 412 lines):** Rely solely on the fast native Android/iOS launch screen (`OutingLaunchTheme` / `LaunchScreen.storyboard`) and drop the multi-stage JS letter/dot/bar animation so the app is interactive immediately once hydrated.
- **Stack Navigation (`src/navigation/AppNavigator.tsx`):** Change `animation: 'slide_from_right'` to `animation: 'none'` so screen pushes and pops happen instantaneously.
- **Modals (`animationType="none"`):** Switch `animationType="fade"` and `animationType="slide"` to `"none"` across `AppNavigator.tsx`, `FeedScreen.tsx`, `ChatThreadScreen.tsx`, `OutingDetailsScreen.tsx`, `PostDetailsScreen.tsx`, `UserDetailsScreen.tsx`, `GroupDetailsScreen.tsx`, `MeScreen.tsx`, `StoryRail.tsx`, `ActivityBubblePicker.tsx`, `CustomPrompt.tsx`, `ChatComponents.tsx`, and `GroupChatDetails.tsx`.
- **Strip Decorative Component Animations:**
  - Remove `FadeInUp.tsx` mount animations (`Animated.timing` opacity/translateY).
  - Remove `Animated.spring` press scaling in `NeoBtn.tsx` (use crisp instant opacity/color feedback).
  - Remove `Animated.parallel` / `Animated.spring` entrance in `PermissionGate.tsx` and slide/spring in `ErrorToast.tsx`.
  - Keep only minimal functional indicators where genuinely helpful (e.g., typing indicator in `ChatComponents.tsx`).

---

## 2. Codebase Structure, Type Safety & Redundancy Cleanup

### Current Friction Points Found in Audit
- **Monolithic Store (`src/store/appStore.ts`, 4,109 lines):** Makes 34 direct Supabase calls alongside 42 separate modules in `src/services/`, plus legacy numeric-to-UUID shims (`stableUserIdFromUuid`).
- **Weak Type Safety & Navigation Contracts:**
  - `src/services/supabaseClient.ts` has no generated `Database` generic (`supabase gen types typescript`), leaving RPC responses untyped (`any[]` + manual `String`/`Number` coercions).
  - **141 explicit `any`s** across `src/`, and `AppNavigator.tsx` has no typed `ParamList` (`navigation: any`, `route: any`).
- **Startup Burst & Render Anti-Patterns:**
  - `App.tsx` triggers `syncBackendData()` and `startForegroundSync()` simultaneously on sign-in, firing 5+ parallel requests on mount/resume.
  - `App.tsx:121` calls `require('./src/screens/onboarding/OnboardingScreen')` inline inside render.
  - `DevMenu.tsx:43` uses a whole-store `useAppStore()` subscription.
- **Blind Error Handling & Lint Debt:**
  - **26 empty `catch` blocks** silently swallow failures; `telemetryService.ts` stores crash logs in `AsyncStorage` only and never uploads them.
  - **51 raw `console.*` calls** in `src/` and **1,022 ESLint warnings** with no `--max-warnings` gate.
- **Oversized Screens & Inline Styles:**
  - `FeedScreen.tsx` (933 lines), `ChatThreadScreen.tsx` (805 lines), `OutingDetailsScreen.tsx` (655 lines), `SearchOverlayScreen.tsx` (622 lines).
  - Only **5 of 49** `.tsx` files use `StyleSheet.create`; 44 allocate inline style objects on every render.

### Structural Fixes
- **Generate Supabase Types & Type Navigation:** Add generated `Database` types to `supabaseClient.ts` and a typed `RootStackParamList` / `TabParamList` in `AppNavigator.tsx`.
- **Unify Backend Access & Split `appStore.ts`:** Move all 34 Supabase calls out of `appStore.ts` into `src/services/`, and split Zustand into domain slices (`auth`, `profile`, `outings`, `feed`, `chat`) holding only client/UI/session state.
- **Consolidate Startup Sync & Upload Telemetry:** Deduplicate `App.tsx` + `foregroundSync.ts` into a single coordinated sync, remove inline `require()` in `App.tsx`, and flush redacted `telemetryService.ts` crash/perf summaries cleanly.
- **Decompose Screens & Adopt `StyleSheet.create`:** Split oversized screens into subcomponents/hooks and convert inline styles to `StyleSheet.create` using `src/theme/tokens.ts`.

---

## 3. Package, Node Modules & Build Config Audit

### Packages to Remove Outright
- **`@react-native/new-app-screen`:** 0 imports — leftover template boilerplate.
- **`@fontsource/dm-sans` & `@fontsource/syne`:** 0 imports — web CSS packages; fonts already load natively from `assets/fonts/` via `react-native.config.js`.
- **`react-native-image-crop-picker`:** Used once in `EditProfileScreen.tsx`, duplicating `react-native-image-picker` (used in 7 files) and adding native UCrop bloat.
- **Root Cleanup:** Remove untracked `package-lock.json` (keep `pnpm-lock.yaml`) and unused `eas.json` (builds run via Gradle + GitHub Actions).

### Build Configuration Fixes
- **Enable R8 / ProGuard (`android/app/build.gradle:64`):** Change `def enableProguardInReleaseBuilds = false` → `true` (with `shrinkResources true`) to strip unused Java/Kotlin bytecode from heavy native dependencies like `react-native-video` (ExoPlayer) and `firebase-messaging`.
- **Enable Parallel Gradle Builds (`android/gradle.properties:18`):** Uncomment `org.gradle.parallel=true` and enable build caching.
- **Strip Production Logs (`babel.config.js`):** Add `transform-remove-console` in production builds so the 51 `console.*` calls don't run on the JS thread in release APKs.

---

## 4. High-Speed, Free-Tier Compute & Package Shifts

### Free-Tier Constraints to Protect
- **Supabase Free:** 500 MB DB, 5 GB egress/month, 200 concurrent Realtime connections, 500K Edge Function invocations/month.
- **Cloudflare Free:** 10 GB R2 storage (**zero egress fees**), 100K Worker requests/day.

### Module & Runtime Shifts
| Layer | Current | Target Shift | Why It Matters |
| --- | --- | --- | --- |
| **Local Storage** | `@react-native-async-storage/async-storage` (8 files) | `react-native-mmkv` | Synchronous C++ JSI storage; zero async JSON bridge overhead; instant cold-start hydration |
| **Server State** | Manual `syncBackendData` (18 call sites) | `@tanstack/react-query` + MMKV persister | Request deduplication, stale-while-revalidate caching, optimistic UI, cuts Supabase reads/egress |
| **List Virtualization** | `FlatList` / `ScrollView` | `@shopify/flash-list` | Recycles native views instead of unmounting/remounting; zero JS-thread scroll stutters |
| **Image Caching** | React Native `<Image>` | `expo-image` (or FastImage) | Disk + memory image cache; stops re-decoding feed/avatar photos on scroll |
| **Image Upload Size** | Uncompressed picks | `react-native-compressor` (pre-R2 PUT) | Shrinks upload payloads by ~70–85%, saving R2 storage & mobile bandwidth |
| **Phone Parsing** | Full `libphonenumber-js` | `libphonenumber-js/min` | Drops full country metadata from JS bundle |
| **Live Chat** | Cloudflare Worker WS + Realtime fallback + `setInterval` | Worker WS foreground-only + FCM push (`dispatch-push`) | Keeps `chatLiveTransport.ts` off idle background sockets and removes `setInterval` fallback churn |
| **Public Reads** | Direct Supabase RPCs | Cloudflare Worker cache (`30–60s`) + immutable R2 headers | Absorbs read spikes and media traffic at Cloudflare's edge with zero Supabase/R2 egress |

---

## 5. On-Device User Profiling & Behavioral Signal Engine

### Design Principle: Compute On-Device, Sync Compact Deltas
Instead of streaming raw click/scroll firehoses to Postgres (which burns 500 MB storage and 5 GB egress fast), run profiling **on the user's device** in MMKV and sync condensed preference vectors:

- **Signals Captured Locally (MMKV):**
  - **Implicit engagement:** Card dwell time (> 2s), scroll skips, detail-screen opens, photo expansions, search queries, share-sheet opens.
  - **Explicit actions:** Joins/RSVPs, likes, saves, follows, activity selections, time-of-day usage windows, travel radius sensitivity.
- **On-Device Feature & Affinity Scorer:**
  - Maintain an incremental user preference vector in MMKV (weighted category scores, preferred time buckets, distance band, social affinity) updated in O(1) on interaction.
  - Feed local weights straight into `rankOutings.ts` and "For You" ranking for instant personalization before any network sync.
- **Batched, Privacy-Safe Sync:**
  - Flush **summarized delta vectors** (not raw per-tap logs) to Supabase (`set_my_recommendations_v1` / `recommendation_signals`) only on app background or every ~25 interactions.
  - Optional future scale path: batch-flush raw JSONL event logs directly to a Cloudflare Worker → R2 bucket (zero Supabase cost).
  - Strictly enforce `optedInRecommendationOwner()`, `auth.uid()` RLS, and PII redaction.

---

## 6. Bare-Metal Rust Core, On-Device Cache & Web3 Evaluation

### Rust (`outing-core`) — Machine-Code Hot Paths
- **Where Rust delivers real speedups:** Compile a shared Rust crate (`outing-core`) to `arm64-v8a` machine code (`aarch64-linux-android` `.so` via `cargo-ndk`, `aarch64-apple-ios` static lib) with zero GC pauses for:
  - **On-device behavioral profiling & ranking:** Fixed-memory vector scoring and decay over outings/posts.
  - **Local search & indexing:** Microsecond full-text / spatial filtering instead of JS `.filter()` loops.
  - **Crypto & media pre-processing:** Chat encryption, SHA-256 verification, and image resizing/WebP encoding before R2 upload.
- **UI Layer Decision (Two Paths):**
  - **Option A (Recommended ROI):** Keep a thin, zero-animation React Native UI (Fabric + Hermes) and bind `outing-core` via C++ JSI — one UI codebase, bare-metal compute.
  - **Option B (Zero JS):** Replace React Native with native Kotlin (Android) + Swift (iOS) UIs talking to `outing-core` via `UniFFI` — eliminates the Hermes VM (~15 MB APK reduction, zero JS heap), at the cost of maintaining two separate UI layers.

### "Redis-on-Device" — Embedded Key-Value + Structured Cache
- Redis itself is a networked server daemon, not an embedded mobile library. To get **Redis-like sub-millisecond reads on the user's phone** (eliminating repeat server requests):
  - **MMKV (`react-native-mmkv`):** Memory-mapped (`mmap`) C++ key-value store for hot flags, session state, and small objects — O(1) synchronous reads.
  - **Embedded Rust KV / SQLite (`redb` or `rusqlite` with TTL metadata):** Serves as an on-device cache for outing details, user profiles, feed pages, and search results with explicit TTL expiration and LRU eviction — giving Redis semantics in-process with zero network round-trips.

### Web3 Layer — Honest Fit & Tradeoffs
- **When it hurts speed:** On-chain reads/writes, wallet popups, and public RPC nodes add **seconds** of latency and UX friction — do not put feed, chat, or outing discovery on-chain.
- **When it helps (if product-aligned):**
  - **Cryptographic Identity & Signed Actions (Rust Ed25519 / `viem` / `ethers` only if needed):** Passwordless keypair identity or signed attendance/check-in proofs without hitting a central server for verification.
  - **Content-Addressed Media (IPFS / decentralized pinning):** Only useful if you want censorship-resistant media; for pure speed and zero egress cost, **Cloudflare R2 + CDN** is dramatically faster and simpler.

---

## 7. Phased Implementation Roadmap (Pending Approval — No Code Edited Yet)

### Phase 1 — Quick Wins & Zero-Transition Pass
- [ ] Remove unused packages (`@react-native/new-app-screen`, `@fontsource/dm-sans`, `@fontsource/syne`, `react-native-image-crop-picker`), `package-lock.json`, and `eas.json`.
- [ ] Switch `libphonenumber-js` → `libphonenumber-js/min`; enable R8/ProGuard + parallel Gradle + Babel console stripping.
- [ ] Eliminate transitions/effects (`SplashScreen.tsx` JS animation, `FadeInUp.tsx`, `NeoBtn.tsx` spring, `PermissionGate.tsx` scale/fade, `AppNavigator.tsx` `animation: 'none'`, all `Modal` `animationType="none"`).
- [ ] Fix `App.tsx:121` inline `require()`, `DevMenu.tsx` selector, and `__DEV__` gating.

### Phase 2 — Storage, Types, Rendering & State Separation
- [ ] Install `react-native-mmkv` and migrate Zustand + `supabaseClient.ts` + `telemetryService.ts` off `AsyncStorage`.
- [ ] Generate Supabase `Database` types and add typed `ParamList` to `AppNavigator.tsx`.
- [ ] Integrate `@tanstack/react-query` with MMKV persistence; replace `syncBackendData` waterfalls and deduplicate `App.tsx` + `foregroundSync.ts`.
- [ ] Split `appStore.ts` into domain slices and move all 34 Supabase calls into `src/services/`.
- [ ] Migrate lists to `@shopify/flash-list` and convert inline styles to `StyleSheet.create`.

### Phase 3 — Edge Caching, Media Compression & On-Device Profiling
- [ ] Add `expo-image` / FastImage caching and `react-native-compressor` pre-upload compression.
- [ ] Add short-TTL Cloudflare edge caching for public non-personalized reads.
- [ ] Build the MMKV behavioral signal collector, incremental affinity scorer, and batched delta sync into `rankOutings.ts` and `recommendationPreferences.ts`.
