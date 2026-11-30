# Native push registration

In Profile → Device notifications, enable registration for the signed-in account and current installation. Android requests the notification permission on Android 13 and newer. iOS requests alert, sound and badge permissions. Enrolled devices refresh their tokens when the app becomes active and during its foreground refresh cycle. The registration records distinguish FCM, APNs sandbox and APNs production.

Android builds read the Firebase client configuration from `android/app/google-services.json`. Local and CI builds can alternatively use the environment variable `ANDROID_GOOGLE_SERVICES_JSON` containing the complete JSON for the Firebase Android app registered as `com.outing`. A distribution candidate requires one of these inputs. A debug build without either can still run, and registration reports that Firebase is unconfigured. A Play Services device or emulator is needed for a real FCM token.

For iOS, enable Push Notifications on the Apple Developer App ID used to sign the app, and use a provisioning profile carrying that entitlement. The Debug configuration selects APNs development. Release selects APNs production. The sender must use the matching APNs environment and signed app bundle ID.

Apply migration 41 to register devices through the authenticated RPC. Disabling notifications removes the current installation registration. Deleting or revoking the associated Supabase session removes its registration through the database foreign key. Configure notification delivery credentials only on the sending backend.

References: [Firebase Android setup](https://firebase.google.com/docs/android/setup), [FCM Android client](https://firebase.google.com/docs/cloud-messaging/android/get-started), [Apple APNs registration](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns).
## Delivery

Migration 45 queues each new inbox notification for the recipient's currently enrolled devices. Delivery rechecks the recipient, session and account push preference. Migration `20261130000004_social_notifications.sql` adds social copy and notifications for post comments and replies. Apply it before deploying the matching `dispatch-push` function.

Chat alerts omit message text. Outing alerts omit the venue and private outing title. A tap passes the notification ID to the app, which looks up the signed-in recipient's inbox entry and checks access to its destination. Older clients open the inbox. Android uses the monochrome Outing mark in the system notification and the existing activity channel so the user's sound and visibility choices carry over.

Deploy the `dispatch-push` Edge Function with `PUSH_DISPATCH_SECRET` set to a private random value. Apply migration `20261130000002_push_dispatch_schedule.sql`. In Vault, set `outing_push_dispatch_url` to the project's HTTPS Edge Function endpoint ending in `/functions/v1/dispatch-push` and `outing_push_dispatch_secret` to the same random value (at least 32 characters). The scheduled job checks for due work once per minute and skips HTTP calls while the queue is idle. Use the project's Secrets and Vault interfaces for credentials. The function claims 25 deliveries per invocation, processes five at a time, and retries transient failures with backoff for up to 24 hours or eight attempts.

Android delivery also needs the server-side `FCM_SERVICE_ACCOUNT_JSON` secret for an account allowed to send FCM messages in the same project as the APK's client configuration. Apple delivery uses `APNS_PRIVATE_KEY` (PKCS#8 PEM), `APNS_KEY_ID`, `APNS_TEAM_ID`, and `APNS_BUNDLE_ID`. Only configured providers are claimed. When testing, enroll a recipient's phone, background the app and send a message from a different signed-in account.
