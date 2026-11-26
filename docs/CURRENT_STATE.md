# Active app and release status

## What runs today

The maintained app lives in `outing-rn`. The sibling `Home/Outing` directory holds product plans, screenshots and an older JSX prototype. The store-feature ZIP is an archive. Some March design notes describe a client-only prototype. The current mobile client uses Supabase Auth, Postgres, RPCs, edge functions and storage.

| Area | Start reading here | Runtime behavior |
| --- | --- | --- |
| Startup and authentication | [App.tsx](../App.tsx), [appSession.ts](../src/services/appSession.ts) | Waits for Zustand hydration and checks the Supabase session before opening the app. A transient failure offers retry. |
| Navigation | [AppNavigator.tsx](../src/navigation/AppNavigator.tsx) | The tab navigator hosts outings, feed, chat and the member profile. Stack routes handle search, creation, details and notifications. |
| Shared state | [appStore.ts](../src/store/appStore.ts) | Zustand owns the profile, groups, outings, feed and conversation state. AsyncStorage persists a subset. Remote user IDs are UUIDs, while several older UI collections use derived numeric IDs. |
| Onboarding and profile | [OnboardingScreen.tsx](../src/screens/onboarding/OnboardingScreen.tsx), [profileService.ts](../src/services/profileService.ts) | E-mail authentication leads into identity, location and activity selection. Profile and activity changes commit together. GPS and public media uploads use separate services. |
| Outings and discovery | [CreateOutingScreen.tsx](../src/screens/CreateOutingScreen.tsx), [OutingDetailsScreen.tsx](../src/screens/details/OutingDetailsScreen.tsx), [outing migration](../supabase/migrations/20261125000033_create_outing.sql) | Creating an outing sets up its crew, conversation and invitations. Joining, leaving and host review use database attendance rules. People search and public profile lookups respect discovery settings. |
| Feed | [FeedScreen.tsx](../src/screens/FeedScreen.tsx), [PostDetailsScreen.tsx](../src/screens/details/PostDetailsScreen.tsx) | Feed and detail screens share the post collection. The composer uploads public media through the edge signer before creating a post. The detail view loads comments for the selected post. |
| Chat | [ChatThreadScreen.tsx](../src/screens/chat/ChatThreadScreen.tsx), [chat media policies](../supabase/migrations/20261126000052_checked_chat_media.sql) | Direct and group threads use message RPCs and refresh through Realtime. Photos appear inline. The private chat-media function verifies membership and rebuilds JPEGs before delivery. Document uploads and downloads are disabled. Thread preferences persist on the device per account. |
| Relationships and inbox | [socialService.ts](../src/services/socialService.ts), [notificationService.ts](../src/services/notificationService.ts) | Follow and block actions persist to Postgres. The inbox merges database activity with device notifications. The database scopes reads and read receipts to the recipient. Signed-in members can opt in to [push token registration](PUSH_REGISTRATION.md) on each device. |
| Native and backend delivery | [CI](../.github/workflows/ci.yml), [environment strategy](ENVIRONMENT_STRATEGY.md) | Android uses Gradle, iOS uses Xcode and CocoaPods. Versioned SQL migrations and edge functions live in `supabase/`. Environment-specific workflows deploy builds and backend changes. |

## Release evidence

The local verification covers TypeScript, Jest, application lint and Metro production bundles. Jest exercises mocked backend responses. The database tests in [supabase/tests](../supabase/tests) exercise the migrated SQL against a disposable Supabase database. The CI configuration runs those tests before a manually dispatched APK build.

The new mobile flows depend on their corresponding migrations. Apply and validate them in staging before promoting a binary. Run the [multi-account QA matrix](FRIDAY_GO_NO_GO_QA_MATRIX.md) there for session restore, private outing visibility, follow and block behavior, private photo access, post/comment persistence and notification receipts. A successful Metro bundle establishes that JavaScript and assets package successfully. Native compilation, signing, device permissions and backend behavior each require separate evidence.

The integrated store fixes keep outing schedules in local time, preserve attendance counts on withdrawal, hydrate invitations, and discard responses from a previous account. They are applied in the `complete-mobile-app` worktree. The original checkout is preserved.

The [native smoke workflow](../.github/workflows/native-smoke.yml) builds both platforms, launches the release builds, and checks for the Android welcome screen. The staging workflow replays the migrations and runs the database assertions on a disposable database before deploying. Neither workflow has been observed running for this revision. Push delivery requires provider credentials and enrolled devices. See the [push registration guide](PUSH_REGISTRATION.md).

New chat writes use a per-installation key after [migration 39](../supabase/migrations/20261125000039_chat_encryption_key.sql). Backups must include its private schema and key. Historical messages retain their original encryption until a separately planned rekey.
