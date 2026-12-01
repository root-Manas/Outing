# Outing

Outing is a React Native app for finding nearby activities and organizing them with other people. Members can host or join outings, share posts and stories, and keep in touch through direct and group chat. [Download the Android app](https://getouting.vercel.app/download).

## Run on Android

Use Node.js 22.11 or later, pnpm 10.25.0, and an Android development environment with a connected device or emulator. From the repository root, install the dependencies and start Metro.

```powershell
pnpm install --frozen-lockfile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

For a new checkout, set the mobile Supabase URL and anonymous key in the local environment file. Keep signing credentials and server keys outside the mobile configuration. [.env.example](.env.example)

```powershell
pnpm start
```

In a second terminal, run `pnpm run android:device` to build and launch the debug app for the connected device. The signed release includes its JavaScript bundle and runs independently of Metro.

## Find the code

| Area | Entry points |
| --- | --- |
| Outings | Discover by activity or date, create an outing, manage access and view the roster. [Outing screens](src/pages/outings) |
| Feed | Browse the ranked feed, open comments, edit saved posts, and publish posts or stories. [Feed screens](src/pages/feed) · [Feed data](src/features/feed) |
| Discovery and chat | Find people and activities, invite contacts, and exchange direct or group messages. [Search](src/pages/search) · [Chat](src/pages/chat) |
| Profile | View posts and edit a profile. Account settings contain credential and privacy controls. Device preferences contain appearance and notification settings. [Profile screens](src/pages/profile) |
| Backend and web | Supabase handles authentication, database functions and access policies. Edge Functions handle media access and push delivery. The Vercel site serves share links and the Android download. [Database migrations](supabase/migrations) · [Edge Functions](supabase/functions) · [Share site](share-site) |

## Verify changes

Run these from the repository root. Jest exercises the mobile code with mocked platform services. SQL regression tests run separately against a local Supabase database.

```powershell
pnpm run typecheck
pnpm run lint
pnpm exec jest --runInBand
```

With Docker running and the local Supabase stack configured, run `pnpm exec supabase start`, then `pnpm exec supabase test db --local`. [SQL tests](supabase/tests)

### PostGIS status

Production uses PostGIS geography columns for profiles, groups, outings and posts. The compatibility migration prepares feed, nearby-outing and venue-pin functions to work after moving PostGIS to the `extensions` schema. As of December 1, 2026, the extension remains in `public` and the `spatial_ref_sys` advisor finding is open. [Compatibility migration](supabase/migrations/20261201000006_postgis_move_compatibility.sql)

## Publish an Android update

1. Set the three-part version in `package.json`, verify the changes, and merge the reviewed release commit into `main`.
2. Build the unsigned production APK from that commit with `APP_ENV=production` and `OUTING_UNSIGNED_APK=1`. Attach it as `candidate.apk` to the private `candidate-vX.Y.Z` prerelease at that exact commit.
3. Run the manual signing workflow on `main` with the candidate's lowercase SHA-256. The workflow checks the commit, version, application ID and candidate digest before signing. [Signing workflow](.github/workflows/sign-android.yml)
4. Download the `signed-apk` artifact, verify its signing certificate against the previous trusted release, and publish the signed bytes as `cinder-4821-X.Y.Z.apk` under the stable `vX.Y.Z` tag in the Cinder distribution repository. [Cinder releases](https://github.com/root-Manas/cinder-4821/releases)
5. Download the APK through the landing site and compare its SHA-256 with the signed artifact. The site resolves the latest stable release by tag and asset name. [Download handler](share-site/api/download.js)
