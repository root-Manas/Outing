# Codebase Audit — Outing (React Native)

**Date**: 2026-03-28  
**Scope**: Current working tree audit of app health across lint, typecheck, and Android native build.

---

## Executive Summary

Current status is mixed:

- Android native build is **healthy** (`gradlew app:assembleDebug` passes).
- JavaScript/TypeScript quality gates are **not healthy**:
  - `eslint` reports **39 errors**.
  - `tsc --noEmit` fails due to runtime-boundary config issues (`supabase/`, `trigger/`).

Most critical app-side risk remains a React Hooks ordering violation in `UserDetailsScreen`.

---

## Validation Performed

- `npx eslint . --quiet` → **failed** (39 errors)
- `npx tsc --noEmit` → **failed**
- `android/gradlew.bat app:assembleDebug` → **passed**
- Manual review of key files:
  - `src/screens/details/UserDetailsScreen.tsx`
  - `src/screens/chat/ChatThreadScreen.tsx`
  - `src/store/appStore.ts`
  - `tsconfig.json`
  - `android/build.gradle`

---

## Findings (Severity Ordered)

### 1) React Hooks ordering violation in `UserDetailsScreen` (High)

`UserDetailsScreen` has an early `if (!user) return ...` branch before multiple hooks are declared.

- File: `src/screens/details/UserDetailsScreen.tsx`
- Lint signal: `react-hooks/rules-of-hooks`
- Impact: Hook call order can diverge between renders and create runtime instability.

Recommendation:
- Move all `useAppStore`/`useState`/`useMemo` calls above conditional return branches.

---

### 2) TypeScript project scope crosses runtime boundaries (High)

`tsconfig.json` currently includes all `**/*.ts`/`**/*.tsx`, so app typecheck also pulls in:

- `supabase/functions/generate-upload-url/index.ts` (Deno runtime imports/globals)
- `trigger/jobs.ts` (Trigger.dev SDK not present in app TS environment)

- File: `tsconfig.json`
- `tsc` errors include missing Deno globals, remote-module imports, and missing trigger package types.

Recommendation:
- Split TS configs by runtime:
  - RN app tsconfig for `App.tsx` + `src/**/*`
  - Deno/Supabase-specific tsconfig
  - Trigger-specific tsconfig

---

### 3) Chat thread memo dependency instability (Medium)

`messages` in `ChatThreadScreen` is built from a conditional expression and then used as `useMemo` dependency downstream.

- File: `src/screens/chat/ChatThreadScreen.tsx` (around line 209)
- Lint signal: `react-hooks/exhaustive-deps`

Recommendation:
- Wrap `messages` in its own `useMemo` first, then consume that stable reference in `reversed` and `messageMap` memos.

---

### 4) Lint hygiene debt is significant (Low)

There are broad unused import/variable issues across active modules.

Representative examples:
- `src/components/ActivityBubblePicker.tsx` (`useCallback`, `FlatList` unused)
- `src/components/Header.tsx` (`Text` unused)
- `src/screens/FeedScreen.tsx` (`PickerAsset`, `groups`, `reportPost`, `index` unused)
- `src/screens/MyOutingsScreen.tsx` (`sp` unused)
- `src/store/appStore.ts` (`currentUserId`, `_removed` unused vars)

Recommendation:
- Run a dedicated cleanup pass for `@typescript-eslint/no-unused-vars` in `src/` and `trigger/`.

---

## Resolved Since Previous Audit

- Android dependency failure for AsyncStorage (`org.asyncstorage.shared_storage:storage-android:1.0.0`) is resolved.
- Root cause was missing local Maven repo declaration for AsyncStorage shared storage artifact.
- Fix is present in `android/build.gradle` and compile is now green.

---

## Recommended Next Actions

1. Fix `UserDetailsScreen` hook ordering first (highest app runtime risk).
2. Split tsconfig by runtime boundaries to restore meaningful `tsc` signal.
3. Stabilize `ChatThreadScreen` memo dependencies.
4. Clear unused vars/imports to bring `eslint` back to signal-rich output.
5. Keep Android repo fix in place and add a CI Android assemble job to prevent regression.
