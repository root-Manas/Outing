# Outing

**Find your people. Make a plan nearby.**

Outing is a React Native community app for discovering local activities, hosting plans, sharing moments, and chatting with people nearby.

[![Download for Android](https://img.shields.io/badge/Download-Android_APK-111111?style=for-the-badge)](https://getouting.vercel.app/download)
[![Releases](https://img.shields.io/badge/GitHub-Releases-111111?style=for-the-badge)](https://github.com/root-Manas/Outing/releases)

<p align="center">
  <img src="docs/media/showcase-banner.png" alt="Outing mobile screens: Home, Outing Details, Feed, and Profile" width="100%" />
</p>

## App walkthrough

<p align="center">
  <img src="docs/media/outing-walkthrough.gif" alt="Animated walkthrough of Outing screens from launch to profile" width="300" />
</p>

## Key features

- **Local outings**: Browse nearby plans by category, date, or city. Host outings with a drag-range date and time picker, Mapbox pin selection, join cutoffs, and cover art.
- **Verified check-ins and XP**: Check in with one tap (`I'm Here`) when an outing starts to earn XP, climb levels, unlock badges, and tag posts as pre-outing or verified recap.
- **Feed and stories**: Publish posts, photos, videos, and 24-hour stories with reactions, comments, saves, and outing links.
- **Search and discovery**: Filter outings, groups, and members by activity or name, and follow people directly from results.
- **Direct and group chat**: Message hosts and outing groups in real time with typing indicators, read receipts, and photo sharing.
- **Safety and moderation**: Automated media and text moderation checks uploads before publishing, backed by block and report controls.

## Screen gallery

| Home & Outings | Outing Details | Create Outing |
| :---: | :---: | :---: |
| <img src="docs/media/home.png" alt="Home outings feed" width="220" /> | <img src="docs/media/outing-details.png" alt="Outing details and map preview" width="220" /> | <img src="docs/media/create-outing.png" alt="Create outing calendar and form" width="220" /> |

| Feed & Stories | Feed Composer | Search & Discover |
| :---: | :---: | :---: |
| <img src="docs/media/feed.png" alt="Community feed and stories" width="220" /> | <img src="docs/media/feed-composer.png" alt="Feed post composer" width="220" /> | <img src="docs/media/search.png" alt="Search outings and people" width="220" /> |

| Chat | Profile & XP | Splash |
| :---: | :---: | :---: |
| <img src="docs/media/chat.png" alt="Direct and group chat list" width="220" /> | <img src="docs/media/profile.png" alt="User profile with XP and badges" width="220" /> | <img src="docs/media/splash.png" alt="Outing splash screen" width="220" /> |

## Tech stack

- **Mobile**: React Native 0.84, React 19, TypeScript, Zustand, Mapbox maps and geocoding
- **Backend**: Supabase (Postgres, PostGIS, Row Level Security, RPCs, Edge Functions, Storage, Realtime)
- **Web & Deep Links**: Vercel (`share-site`) serving `/`, `/download`, `/android-version.json`, and `/s/*` share previews
- **Notifications**: Firebase Cloud Messaging (Android)

## Project structure

| Area | Path |
| --- | --- |
| Outing screens and logic | [src/pages/outings](src/pages/outings), [src/features/outings](src/features/outings) |
| Feed and stories | [src/pages/feed](src/pages/feed), [src/features/feed](src/features/feed) |
| Search and chat | [src/pages/search](src/pages/search), [src/pages/chat](src/pages/chat) |
| Profile and settings | [src/pages/profile](src/pages/profile) |
| Backend migrations and functions | [supabase/migrations](supabase/migrations), [supabase/functions](supabase/functions) |
| Web landing and share links | [share-site](share-site) |

## Run locally

Use Node.js 22.11 or later, pnpm 10.25.0, and the Android SDK with a connected device or emulator.

```powershell
pnpm install --frozen-lockfile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set your Supabase URL, anon key, and Mapbox public token in `.env` ([.env.example](.env.example)), then start Metro and run Android:

```powershell
pnpm start
pnpm run android:device
```

## Verify changes

```powershell
pnpm run typecheck
pnpm run lint
pnpm exec jest --runInBand
```

## Android release

Signed Android releases are published directly under [GitHub Releases](https://github.com/root-Manas/Outing/releases) as `Outing-X.Y.Z.apk` and served at `https://getouting.vercel.app/download`.

## License

The compiled Outing app is free to download and use. All rights to the source code and assets are reserved. See [LICENSE](LICENSE) for full terms.
