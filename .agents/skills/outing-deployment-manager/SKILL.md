---
name: outing-deployment-manager
description: >-
  Deployment Manager workflow for Outing: reviews all working-tree changes,
  runs verification gates, and ships signed Android APK releases on
  `root-Manas/Outing` behind `https://getouting.vercel.app/download`.
---

# Outing Deployment Manager

Use this skill whenever preparing a release, reviewing changes for deployment, or publishing a signed APK to `root-Manas/Outing`.

## 1. Pre-Release Audit
1. Inspect `git status` and `git diff --stat` in `outing-rn`.
2. Verify no secrets or `.env` files are staged, migrations match live Supabase, and `package.json` version matches the target `vX.Y.Z` tag.
3. Run quality gates:
   ```powershell
   pnpm run typecheck
   pnpm run lint
   pnpm exec jest --runInBand
   ```

## 2. Release Execution
1. Merge verified changes into `main`.
2. Build the unsigned production APK (`APP_ENV=production`, `OUTING_UNSIGNED_APK=1`).
3. Create candidate prerelease `candidate-vX.Y.Z` with `candidate.apk` and run `.github/workflows/sign-android.yml` with its SHA-256.
4. Publish the signed `Outing-X.Y.Z.apk` under stable tag `vX.Y.Z` on `root-Manas/Outing`.
