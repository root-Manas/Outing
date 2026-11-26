# Outing share links

The installed app supports `outing://share/...` directly. For clickable HTTPS previews, deploy this directory as a Vercel project and assign a hostname you control. Set `SHARE_HOST` to the bare hostname, `ANDROID_CERT_SHA256` to the colon-separated signing fingerprint (comma-separate multiple certificates), and `APPLE_APP_ID` to the Apple team or App ID prefix plus the bundle identifier. For Play installs use the Play app signing certificate.

Put that same hostname in the repository root's `share-config.json` as `host`, and set the iOS target build setting `OUTING_SHARE_HOST` to it. Enable Associated Domains on the Apple app identifier. Rebuild the apps. Android reads the hostname from the JSON during its build.

A public crawler receives a branded preview and a link to the authenticated app. The landing page does not query user profiles, posts, outings, or groups. User-authored captions accompany the URL in the sender's share sheet. URLs have the form `/s/post/42`, `/s/outing/42`, `/s/group/42`, `/s/profile/UUID`, or `/s/invite`.
