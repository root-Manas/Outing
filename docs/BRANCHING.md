# Branching Strategy & Deployment Guide

## Branch Structure

```
main (production)
  └── staging
        └── develop
              └── feature/* 
              └── bugfix/*
              └── hotfix/*
```

## Branches

| Branch | Purpose | Deploys To | Protection |
|--------|---------|------------|------------|
| `main` | Production-ready code | Production (Play Store/App Store) | Required reviews, CI must pass |
| `staging` | Pre-production testing | Staging environment (Firebase/TestFlight) | Required reviews |
| `develop` | Integration branch | Development builds | CI must pass |
| `feature/*` | New features | - | - |
| `bugfix/*` | Bug fixes | - | - |
| `hotfix/*` | Urgent production fixes | - | - |

## Workflow

### Feature Development
```bash
# Create feature branch from develop
git checkout develop
git pull origin develop
git checkout -b feature/my-feature

# Work on feature, then push
git push -u origin feature/my-feature

# Create PR to develop
```

### Release to Staging
```bash
# Merge develop into staging
git checkout staging
git pull origin staging
git merge develop
git push origin staging

# This triggers deploy-staging.yml workflow
```

### Release to Production
```bash
# Merge staging into main and tag
git checkout main
git pull origin main
git merge staging
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin main --tags

# This triggers deploy-production.yml workflow
```

### Hotfix
```bash
# Create hotfix from main
git checkout main
git checkout -b hotfix/critical-fix

# After fix, merge to main AND develop
git checkout main
git merge hotfix/critical-fix
git tag -a v1.0.1 -m "Hotfix v1.0.1"
git push origin main --tags

git checkout develop
git merge hotfix/critical-fix
git push origin develop
```

## GitHub Setup Required

### 1. Create Environments
Go to **Settings → Environments** and create:
- `staging`
- `production` (with required reviewers)

### 2. Configure Secrets
Add these secrets to each environment:

**All Environments:**
- `CODECOV_TOKEN` - For code coverage

**Staging & Production (Android):**
- `ANDROID_KEYSTORE_BASE64` - Base64-encoded keystore
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

**Production Only (Android):**
- `GOOGLE_PLAY_SERVICE_ACCOUNT` - JSON key for Play Console

**Staging & Production (iOS):**
- `IOS_CERTIFICATE_P12` - Base64-encoded certificate
- `IOS_CERTIFICATE_PASSWORD`
- `APPSTORE_ISSUER_ID`
- `APPSTORE_API_KEY_ID`
- `APPSTORE_API_PRIVATE_KEY`

**Optional:**
- `FIREBASE_APP_ID` - For Firebase App Distribution
- `FIREBASE_SERVICE_ACCOUNT` - For Firebase

### 3. Branch Protection Rules
Go to **Settings → Branches** and add rules for:

**`main`:**
- ✅ Require pull request reviews (2 reviewers)
- ✅ Require status checks (CI)
- ✅ Require branches to be up to date
- ✅ Include administrators

**`staging`:**
- ✅ Require pull request reviews (1 reviewer)
- ✅ Require status checks (CI)

**`develop`:**
- ✅ Require status checks (CI)

## CI/CD Pipelines

| Workflow | Trigger | Actions |
|----------|---------|---------|
| `ci.yml` | Push/PR to main, develop, staging | Lint, TypeScript, Tests, Debug Build |
| `deploy-staging.yml` | Push to staging | Build signed APK/IPA, Deploy to testers |
| `deploy-production.yml` | Push tag `v*` | Build AAB/IPA, Upload to stores, GitHub Release |

## Version Bumping

Before releasing, update version in:
1. `android/app/build.gradle` - `versionCode` and `versionName`
2. `ios/Outing/Info.plist` - `CFBundleShortVersionString` and `CFBundleVersion`
3. `package.json` - `version`
