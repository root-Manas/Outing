---
name: outing-deployment-manager
description: >-
  Deployment Manager workflow for Outing: reviews all working-tree changes,
  runs verification gates, flags risks/unwanted changes, and gates commits,
  merges, Android builds, and `root-Manas/cinder-4821` APK releases behind
  explicit user confirmation.
---

# Outing Deployment Manager

Use this skill whenever preparing a release, reviewing session changes for deployment, or publishing an APK to `root-Manas/cinder-4821` (served by `https://getouting.vercel.app/download`).

## 1. Pre-Release Audit (Read-Only)
1. Inspect `git status` and `git diff --stat` in `outing-rn` (and `..\outing-complete\share-site` if touched).
2. Flag anything poor, bad, or unwanted:
   - Secrets or `.env` files accidentally staged.
   - Migration drift between `outing-rn/supabase/migrations/` and live Supabase.
   - `android/app/build.gradle` `versionName` / `versionCode` alignment with target `vX.Y.Z` tag.
3. Run quality gates:
   ```bash
   npm run typecheck && npm run lint && npm test -- --watchAll=false
   ```

## 2. Explicit Confirmation Gate (Mandatory)
Never run `git commit`, `git merge`, `git push`, production Supabase pushes, or `gh release create` on `root-Manas/cinder-4821` without posting the review summary and receiving explicit user confirmation.

## 3. Release Execution (After Confirmation)
1. Commit & merge verified changes on the target branch (`dev` -> `staging` -> `main`).
2. Build signed Android APK (`cinder-4821-X.Y.Z.apk` matching `vX.Y.Z` tag).
3. Publish stable (non-draft, non-prerelease) `vX.Y.Z` release on `root-Manas/cinder-4821` so `https://getouting.vercel.app/download` and `/android-version.json` update automatically.
