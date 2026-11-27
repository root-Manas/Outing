# Environment Strategy (Dev / Staging / Production)

Historical configuration. Current Android distribution uses the [Android release guide](ANDROID_RELEASE.md).


## Goal
Prevent accidental production data loss and make promotion predictable with isolated environments for:
- app runtime config
- Supabase database + edge functions
- deployment workflows

## Environment Topology
- `development`
  - branch: `dev`
  - Supabase project: `SUPABASE_PROJECT_REF_DEV`
  - app env: `APP_ENV=development`
- `staging` (test/UAT)
  - branch: `staging`
  - Supabase project: `SUPABASE_PROJECT_REF_STAGING`
  - app env: `APP_ENV=staging`
- `production`
  - branch: `main` (and optional release tags `v*`)
  - Supabase project: `SUPABASE_PROJECT_REF_PROD`
  - app env: `APP_ENV=production`

Each environment must use separate:
- Supabase URL + anon key
- DB password + project ref
- R2 public domain/bucket binding
- app signing/deploy credentials

## Promotion Flow
1. feature branch -> PR to `dev`
2. merge to `dev` triggers:
   - lint/type/tests
   - Supabase migration dry-run then apply on DEV
   - edge function deploy on DEV
   - DEV Android build artifact
3. PR `dev -> staging`
4. merge to `staging` triggers same flow against STAGING infra
5. PR `staging -> main` with required review
6. merge to `main` triggers production flow with `production` environment approvals

## Rollback Strategy
- Never edit production schema manually in dashboard.
- Keep all schema changes in `supabase/migrations`.
- If dev breaks badly:
  - recreate dev project from latest stable schema snapshot/migrations
  - repoint `*_DEV` secrets to the recreated project
- If staging breaks:
  - re-apply migrations from git history to a clean staging project
- For production:
  - use Supabase backup/PITR policies and restore to a new project when needed
  - validate restored project before traffic cutover

## Required GitHub Environment Secrets

### Shared
- `SUPABASE_ACCESS_TOKEN`

### Development environment
- `SUPABASE_PROJECT_REF_DEV`
- `SUPABASE_DB_PASSWORD_DEV`
- `SUPABASE_URL_DEV`
- `SUPABASE_ANON_KEY_DEV`
- `R2_PUBLIC_URL_DEV`

### Staging environment
- `SUPABASE_PROJECT_REF_STAGING`
- `SUPABASE_DB_PASSWORD_STAGING`
- `SUPABASE_URL_STAGING`
- `SUPABASE_ANON_KEY_STAGING`
- `R2_PUBLIC_URL_STAGING`
- Android/iOS distribution secrets for staging

### Production environment
- `SUPABASE_PROJECT_REF_PROD`
- `SUPABASE_DB_PASSWORD_PROD`
- `SUPABASE_URL_PROD`
- `SUPABASE_ANON_KEY_PROD`
- `R2_PUBLIC_URL_PROD`
- Android/iOS production signing + store upload secrets

## Workflow Files
- `.github/workflows/deploy-dev.yml`
- `.github/workflows/deploy-staging.yml`
- `.github/workflows/deploy-production.yml`
- `.github/workflows/ci.yml`

## Guardrails to Enable in GitHub Settings
- branch protection:
  - `main`: required PR reviews, required status checks, no direct pushes
  - `staging`: required PR + status checks
  - `dev`: required status checks
- environment protection:
  - `production`: required reviewers
  - `staging`: optional reviewers
  - `development`: no reviewers (fast iteration)
