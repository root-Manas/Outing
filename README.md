<p align="center">
  <img src="share-site/public/outing-icon.png" alt="Outing app icon" width="84" height="84" />
</p>

<h1 align="center">Outing</h1>

<p align="center"><strong>Find your people. Make a plan nearby.</strong></p>

<p align="center">A React Native community app for discovering local activities, hosting plans, sharing moments, and chatting with people nearby.</p>

<p align="center">
  <a href="https://getouting.vercel.app/download"><img src="https://img.shields.io/badge/Download-Outing_v1.1.7_APK-111111?style=for-the-badge&logo=android&logoColor=white" alt="Download Outing v1.1.7" /></a>
  <a href="https://github.com/root-Manas/Outing/releases/tag/v1.1.7"><img src="https://img.shields.io/badge/Release-v1.1.7-16a34a?style=for-the-badge&logo=github&logoColor=white" alt="GitHub Release v1.1.7" /></a>
  <img src="https://img.shields.io/badge/Android-7.0%2B_(API_24_to_36)-111111?style=for-the-badge&logo=android&logoColor=white" alt="Android 7.0+ (API 24 to 36)" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Source_Available-525252?style=for-the-badge" alt="Source Available License" /></a>
</p>

<p align="center">
  <img src="docs/media/showcase-banner.png" alt="Outing screens: Home, Outing Details, Feed, and Profile" width="100%" />
</p>

---

## Walkthrough

<p align="center">
  <img src="docs/media/outing-walkthrough.gif" alt="Outing app walkthrough" width="290" />
</p>

---

## Features

| | |
| --- | --- |
| **Local outings** | Browse plans by activity, date, or distance. Host outings with a drag-range date and time picker, Mapbox pin selection, join cutoffs, and cover photos. |
| **Verified check-ins and XP** | Tap **I'm Here** when an outing starts to verify attendance, earn XP, level up, unlock badges, and tag posts as pre-outing or verified recap. |
| **Feed and stories** | Share text posts, photos, videos, and 24-hour stories with reactions, threaded comments, saves, and outing links. |
| **Search and discovery** | Filter outings, groups, and members by activity or name, and follow people straight from search results. |
| **Direct and group chat** | Message hosts and outing groups in real time with typing indicators, read receipts, and photo sharing. |
| **Content safety** | Automated text and media moderation checks uploads before publishing, backed by block and report controls. |

---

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

---

## Tech stack

<p>
  <img src="https://img.shields.io/badge/React_Native-0.84-111111?style=flat-square&logo=react&logoColor=white" alt="React Native 0.84" />
  <img src="https://img.shields.io/badge/React-19-111111?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-111111?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Supabase-Postgres_&_PostGIS-111111?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Mapbox-Maps_&_Geocoding-111111?style=flat-square&logo=mapbox&logoColor=white" alt="Mapbox" />
  <img src="https://img.shields.io/badge/Vercel-Share_&_Download_Site-111111?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
</p>

## Repository layout

| Area | Path |
| --- | --- |
| Outing screens and logic | [src/pages/outings](src/pages/outings) · [src/features/outings](src/features/outings) |
| Feed and stories | [src/pages/feed](src/pages/feed) · [src/features/feed](src/features/feed) |
| Search and chat | [src/pages/search](src/pages/search) · [src/pages/chat](src/pages/chat) |
| Profile and settings | [src/pages/profile](src/pages/profile) |
| Backend migrations and functions | [supabase/migrations](supabase/migrations) · [supabase/functions](supabase/functions) |
| Web landing and share links | [share-site](share-site) |

---

## Download Outing

The signed final Android release is **`Outing-1.1.7.apk`** (`v1.1.7`), published on [GitHub Releases](https://github.com/root-Manas/Outing/releases/tag/v1.1.7) and served at [`https://getouting.vercel.app/download`](https://getouting.vercel.app/download).

- **Supported Android versions**: Android 7.0 (Nougat, API 24) and newer, targeting Android 16 (API 36)
- **Architecture**: `arm64-v8a`

1. Download `Outing-1.1.7.apk` from [getouting.vercel.app/download](https://getouting.vercel.app/download) or [GitHub Releases](https://github.com/root-Manas/Outing/releases/tag/v1.1.7).
2. Open the APK on your Android device and allow installation from your browser or file manager if prompted.

---

## Local development

Requires Node.js 22.11+, pnpm 10.25.0, and the Android SDK with a connected device or emulator.

```powershell
pnpm install --frozen-lockfile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Add your Supabase URL, anon key, and Mapbox public token to `.env` ([.env.example](.env.example)), then run:

```powershell
pnpm start
pnpm run android:device
```

Run checks:

```powershell
pnpm run typecheck
pnpm run lint
pnpm exec jest --runInBand
```

---

## License

The compiled Outing Android app is free to download and use for personal, non-commercial use. All rights to the source code and assets are reserved. See [LICENSE](LICENSE) for full terms.
