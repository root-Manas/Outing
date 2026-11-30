# Outing website and downloads

The home page at `/` serves the Android download and installation instructions. `/download` redirects to the latest stable release in the public `root-Manas/cinder-4821` binary distribution repository. Publish a stable `vX.Y.Z` release with its matching `cinder-4821-X.Y.Z.apk` asset. The site refreshes the redirect automatically and falls back to the public release list if GitHub metadata is unavailable.

The landing page uses the app's bundled Syne and DM Sans typefaces. Their open font licenses are included in `public`. The café image is hosted locally from [Unsplash](https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb).

The production Vercel project is `root-manas-projects/outing`. It serves the HTTPS share page at https://getouting.vercel.app/s/invite. Deploy the contents of this directory as the project root.

The landing page exposes branded preview metadata and an **Open Outing** link. The native app handles `outing://share/...` and requires sign-in to load content. Supported HTTPS paths are `/s/post/42`, `/s/outing/42`, `/s/group/42`, `/s/profile/UUID`, and `/s/invite`.

## Native association

- Set the Vercel production variable `ANDROID_CERT_SHA256` to the colon-separated SHA-256 fingerprint of the private distribution signing certificate. For Play installs, use the Play app signing certificate. Multiple fingerprints may be comma-separated. The current locally installed build uses the repository's debug certificate, which is excluded from the production association.
- Set `APPLE_APP_ID` to the verified Apple App ID prefix and bundle ID. Enable Associated Domains on the Apple App ID.
- Redeploy this directory after changing Vercel environment variables. Each association endpoint returns 503 until its signing identity is configured. The landing page supports opening the app with its custom scheme in the meantime.

The Android build and JavaScript client read the host from the repository root's `share-config.json`. The iOS project sets `OUTING_SHARE_HOST` for the associated-domains entitlement. Update both and rebuild the apps if the hostname changes. The Vercel function uses `SHARE_HOST` or Vercel's production hostname to generate the canonical preview URL.

## Staff report queue

The private workspace is available at `/ops`. Deploy the reports migration before enabling this route. Set `SUPABASE_URL` and the project's public `SUPABASE_ANON_KEY` in the site's environment. Sign in with the staff member's existing Outing email and password.

A database administrator can grant access to a verified Auth user with a parameterized SQL statement. Bind the intended user's UUID to `$1`. Removing the row revokes staff access on the next request.

```sql
insert into outing_ops_private.staff(user_id) values ($1::uuid) on conflict do nothing;
```

Report decisions record the staff UUID, timestamp, status and note. Closing a report records the outcome. It does not remove content or suspend an account.
