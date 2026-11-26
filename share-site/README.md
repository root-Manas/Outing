# Outing share links

The production Vercel project is `root-manas-projects/outing`. It serves the HTTPS share page at https://outing-woad.vercel.app/s/invite. Deploy the contents of this directory as the project root.

The landing page exposes branded preview metadata and an **Open Outing** link. The native app handles `outing://share/...` and requires sign-in to load content. Supported HTTPS paths are `/s/post/42`, `/s/outing/42`, `/s/group/42`, `/s/profile/UUID`, and `/s/invite`.

## Native association

- Set the Vercel production variable `ANDROID_CERT_SHA256` to the colon-separated SHA-256 fingerprint of the private distribution signing certificate. For Play installs, use the Play app signing certificate. Multiple fingerprints may be comma-separated. The current locally installed build uses the repository's debug certificate, which is excluded from the production association.
- Set `APPLE_APP_ID` to the verified Apple App ID prefix and bundle ID. Enable Associated Domains on the Apple App ID.
- Redeploy this directory after changing Vercel environment variables. Each association endpoint returns 503 until its signing identity is configured. The landing page supports opening the app with its custom scheme in the meantime.

The Android build and JavaScript client read the host from the repository root's `share-config.json`. The iOS project sets `OUTING_SHARE_HOST` for the associated-domains entitlement. Update both and rebuild the apps if the hostname changes. The Vercel function uses `SHARE_HOST` or Vercel's production hostname to generate the canonical preview URL.
