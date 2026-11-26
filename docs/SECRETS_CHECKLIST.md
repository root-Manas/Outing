# Secrets Checklist (GitHub Environments)

Historical configuration. Current Android distribution uses the [Android release guide](ANDROID_RELEASE.md).


Use GitHub repo settings -> Environments and add secrets per environment.

## Shared Secret (all env jobs)
- `SUPABASE_ACCESS_TOKEN`

## Development Environment (`development`)
- `SUPABASE_PROJECT_REF_DEV`
- `SUPABASE_DB_PASSWORD_DEV`
- `SUPABASE_URL_DEV`
- `SUPABASE_ANON_KEY_DEV`
- `R2_PUBLIC_URL_DEV`

## Staging Environment (`staging`)
- `SUPABASE_PROJECT_REF_STAGING`
- `SUPABASE_DB_PASSWORD_STAGING`
- `SUPABASE_URL_STAGING`
- `SUPABASE_ANON_KEY_STAGING`
- `R2_PUBLIC_URL_STAGING`
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `FIREBASE_APP_ID` (optional)
- `FIREBASE_SERVICE_ACCOUNT` (optional)

## Production Environment (`production`)
- `SUPABASE_PROJECT_REF_PROD`
- `SUPABASE_DB_PASSWORD_PROD`
- `SUPABASE_URL_PROD`
- `SUPABASE_ANON_KEY_PROD`
- `R2_PUBLIC_URL_PROD`
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `GOOGLE_PLAY_SERVICE_ACCOUNT` (optional, for Play upload)
- `IOS_CERTIFICATE_P12`
- `IOS_CERTIFICATE_PASSWORD`
- `APPSTORE_ISSUER_ID`
- `APPSTORE_API_KEY_ID`
- `APPSTORE_API_PRIVATE_KEY`

## Where They Are Used
- Dev deploy workflow: `.github/workflows/deploy-dev.yml`
- Staging deploy workflow: `.github/workflows/deploy-staging.yml`
- Production deploy workflow: `.github/workflows/deploy-production.yml`

## Required GitHub Protection
- `production` environment: required reviewers enabled.
- Branch protections:
  - `main`: PR required + status checks required + no direct push.
  - `staging`: PR required + status checks required.
  - `dev`: status checks required.
