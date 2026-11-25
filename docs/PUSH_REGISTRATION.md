# Native push registration

In Profile → Device notifications, enable registration for the signed-in account and current installation. Android requests the notification permission on Android 13 and newer. iOS requests alert, sound and badge permissions. Enrolled devices refresh their tokens when the app becomes active and during its foreground refresh cycle. The registration records distinguish FCM, APNs sandbox and APNs production.

Android builds read the Firebase client configuration from `android/app/google-services.json`. CI uses the optional environment secret `ANDROID_GOOGLE_SERVICES_JSON` containing the complete JSON for the Firebase Android app registered as `com.outing`. Without this file the app remains usable and the registration action reports that Firebase is unconfigured. A Play Services device or emulator is needed for a real FCM token.

For iOS, enable Push Notifications on the Apple Developer App ID used to sign the app, and use a provisioning profile carrying that entitlement. The Debug configuration selects APNs development. Release selects APNs production. The sender must use the matching APNs environment and signed app bundle ID.

Apply migration 41 to register devices through the authenticated RPC. Disabling notifications removes the current installation registration. Deleting or revoking the associated Supabase session removes its registration through the database foreign key. Configure notification delivery credentials only on the sending backend.

References: [Firebase Android setup](https://firebase.google.com/docs/android/setup), [FCM Android client](https://firebase.google.com/docs/cloud-messaging/android/get-started), [Apple APNs registration](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns).
