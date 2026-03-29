# DB Overhaul Status (2026-03-30)

Implemented on live DB:
- Feed persistence aggregates in `get_feed/get_feed_v1`:
  - `likes_count`, `comments_count`, `liked_by_me`
- Nearby outings aggregate in `get_nearby_outings_v1`:
  - `attendance_count`
- Chat support columns in `messages`:
  - `parent_id`, `reactions`, `attachments`, `is_edited`, `is_deleted`
- Spatial GiST indexes:
  - `outings.location`, `groups.location`, `posts.location`, `profiles.location`
- Outing contract:
  - `outings.is_private` added
- Group moderation enum:
  - `group_role` includes `pending`
- Integrity hardening:
  - `groups.host_id`, `outings.host_id`, `messages.conversation_id` set `NOT NULL`
- Notifications foundation:
  - `user_notifications` table + trigger-based inserts for likes/follows/outing attendance updates
- Private settings foundation:
  - `user_settings` table (`phone`, `email`, `dob`, `profile_private`, `last_seen`)
- Push token foundation:
  - `user_devices` table + `upsert_my_device_v1`
- Presence helper:
  - `touch_my_last_seen_v1`

Already confirmed in live DB before this migration:
- `messages.sender_id` uses `ON DELETE SET NULL` (graceful chat history retention)
- `post_likes`, `post_comments`, `outing_attendees` already use `ON DELETE CASCADE`

Still pending for full app parity:
- Frontend wiring for `user_notifications` screen (currently store-only UI)
- Frontend wiring for push token registration via `upsert_my_device_v1`
- Optional phase-2 privacy split: gradually move client reads from `profiles.phone` to `user_settings` and remove duplicated PII from `profiles`
