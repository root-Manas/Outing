# Comprehensive Backend Architecture & Data Flow Plan

This document outlines the end-to-end backend architecture for the **Outing** application. It maps every interaction, data flow, and database schema utilizing Supabase, Cloudflare (R2 & Workers), Trigger.dev, and Vercel.

---

## 1. System Architecture Overview

### Component Roles
*   **React Native App:** The primary client. Communicates directly with Supabase for data/auth and Cloudflare R2 for media uploads.
*   **Supabase (PostgreSQL & Auth):** 
    *   **Auth:** Manages user sessions, JWTs, and OAuth.
    *   **Database:** Central source of truth. Handles complex geospatial queries via PostGIS.
    *   **Realtime:** Pushes live updates (chat messages, feed likes) to connected clients.
    *   **Edge Functions:** Lightweight serverless functions for secure tasks (e.g., generating R2 upload URLs, processing webhooks).
*   **Cloudflare R2 & Workers:**
    *   **R2:** Object storage for avatars, post media, and chat attachments. (Zero egress fees).
    *   **Workers:** CDN edge layer for image resizing, caching, and serving media.
*   **Trigger.dev:**
    *   Listens to Supabase Database Webhooks to execute long-running background tasks (Push Notifications, scheduled reminders, gamification points calculation).
*   **Vercel (Next.js):**
    *   Hosts the marketing landing page, deep-link routing (e.g., `outing.app/p/123`), and an internal Admin/Moderation Dashboard.

---

## 2. Authentication Flow

**Tech:** Supabase Auth (GoTrue)

1.  **Sign Up / Login Request:** User signs up/logs in with email+password or OAuth (Google/Apple) in the React Native app.
2.  **Supabase Auth Processing:** Supabase verifies credentials.
3.  **JWT Issuance:** Supabase returns a JWT (session token) to the app.
4.  **Database Trigger (Auth Hook):** On initial signup, a Supabase PostgreSQL trigger automatically creates a corresponding row in the `public.users` table using the Auth ID.
5.  **Subsequent Requests:** The app attaches the JWT in the `Authorization: Bearer <token>` header for all database and Edge Function requests. Row Level Security (RLS) policies evaluate the JWT to ensure data privacy.

---

## 3. Database Schema (Supabase PostgreSQL)

Leveraging PostGIS for location-aware features.

### Core Tables

*   **`users`**
    *   `id` (UUID, primary key, references `auth.users`)
    *   `name` (Text), `avatar_url` (Text), `bio` (Text)
    *   `skill_level` (Text), `points` (Integer)
    *   `location` (Geography(Point, 4326)) - *PostGIS point for "nearby" queries*
    *   `created_at` (Timestamp)
*   **`activities`** (Static taxonomy)
    *   `id` (Text, primary key, e.g., 'running')
    *   `label` (Text), `category` (Text), `emoji` (Text)
*   **`user_activities`** (Many-to-Many)
    *   `user_id` (UUID), `activity_id` (Text)
*   **`groups`** (Clubs / Crews)
    *   `id` (BigInt, PK), `name` (Text), `description` (Text)
    *   `activity_id` (Text), `host_id` (UUID)
    *   `is_private` (Boolean), `location` (Geography)
*   **`group_members`**
    *   `group_id` (BigInt), `user_id` (UUID), `role` (Enum: member, admin)
*   **`outings`** (Events / Meetups)
    *   `id` (BigInt, PK), `title` (Text), `description` (Text)
    *   `activity_id` (Text), `group_id` (BigInt, optional), `host_id` (UUID)
    *   `start_time` (Timestamp), `max_attendees` (Integer)
    *   `location` (Geography) - *PostGIS point for mapping*
    *   `status` (Enum: upcoming, completed, cancelled)
*   **`outing_attendees`**
    *   `outing_id` (BigInt), `user_id` (UUID), `status` (Enum: going, pending)
*   **`posts`** (Social Feed)
    *   `id` (BigInt, PK), `user_id` (UUID), `text` (Text)
    *   `activity_id` (Text), `outing_id` (BigInt, optional)
    *   `media_url` (Text), `media_kind` (Enum: image, video)
    *   `location_name` (Text), `location` (Geography)
*   **`post_likes`** & **`post_comments`**
    *   Standard relational tracking for engagement.
*   **`conversations`** & **`messages`**
    *   `conversations`: `id`, `type` (direct, group), `group_id` (optional).
    *   `conversation_participants`: `conversation_id`, `user_id`.
    *   `messages`: `id`, `conversation_id`, `sender_id`, `text`, `created_at`.

---

## 4. Media Upload Flow (Cloudflare R2)

To keep costs low and bypass the database for heavy payloads, we use a Direct-to-R2 pattern.

1.  **Request Upload Intent:** React Native app calls a Supabase Edge Function (`/generate-upload-url`), passing the file type and intended usage (e.g., `avatar`, `post_image`).
2.  **Generate Pre-signed URL:** The Edge Function verifies the user's JWT, communicates with the Cloudflare R2 API (via AWS S3 SDK), and generates a time-limited pre-signed PUT URL.
3.  **Direct Upload:** The React Native app performs a `PUT` request directly to the Cloudflare R2 pre-signed URL with the binary payload.
4.  **Record URL:** Upon a `200 OK` from R2, the React Native app saves the resulting public CDN URL (e.g., `https://cdn.outing.app/posts/uuid.jpg`) to the relevant Supabase table (e.g., `posts.media_url`).
5.  **Delivery:** Cloudflare Workers intercepts image requests, applying dynamic resizing parameters (e.g., `?width=400&quality=80`) before serving to the app.

---

## 5. Interaction Mapped Data Flows

### A. The Social Feed (Read & Discover)
**Goal:** Show a mix of following, groups, and nearby posts.
1.  **Client Request:** React Native requests feed data.
2.  **Database Query (RPC):** Supabase executes a Postgres Stored Procedure (`get_feed(user_id, radius_km, lat, lng, page)`).
3.  **PostGIS Logic:** The procedure merges posts from `user_ids` the user follows, posts from the user's `group_ids`, and strictly public posts where `ST_DWithin(posts.location, user_location, radius)` is true.
4.  **Response:** JSON returned to the app.

### B. Creating a Post
1.  **Media Upload:** (See Media Upload Flow above).
2.  **Database Insert:** App performs a standard Supabase SDK `insert()` into the `posts` table.
3.  **Background Job (Trigger.dev):** 
    *   A Postgres Database Webhook detects the new row in `posts`.
    *   Webhook sends a payload to Trigger.dev.
    *   Trigger.dev evaluates who should be notified (e.g., tags, group members if linked to an outing) and pushes to Firebase Cloud Messaging (FCM) / Apple Push Notification service (APNs).

### C. Chat & Messaging (Realtime)
1.  **Send Message:** User A sends a message in a Direct Chat.
2.  **Database Insert:** App `insert()` into `messages` table.
3.  **Realtime Broadcast:** Supabase Realtime, listening to the `messages` table, instantly pushes the new row via WebSocket to User B (if online and subscribed to the `conversation_id` channel).
4.  **Offline Notification (Trigger.dev):**
    *   Database Webhook fires on `messages` insert to Trigger.dev.
    *   Trigger.dev job checks User B's last active timestamp or online status.
    *   If User B is offline, Trigger.dev formats and sends a Push Notification.

### D. Outing Creation & Discovery
1.  **Create:** Host creates an Outing. App inserts into `outings` table, converting the selected map coordinates into a PostGIS `Geography` point.
2.  **Discover:** User opens the "Map" or "Discover" tab. 
3.  **Query:** App queries `outings` where `ST_DWithin(location, user_current_location, search_radius)`.
4.  **RSVP:** User clicks "Join". App inserts into `outing_attendees`. If `consentRequired` is true, status is `pending`.
5.  **Notification:** Trigger.dev alerts the Host via Push Notification that someone requested to join.

### E. Gamification & Points (Asynchronous)
1.  **Event Occurs:** User attends an outing (host marks them as present, updating `outing_attendees` status to `attended`).
2.  **Webhook to Trigger.dev:** Database webhook detects the update.
3.  **Logic Execution:** Trigger.dev runs a job: "Calculate Points for User". It checks rules (e.g., +10 for attendance, +30 for streak).
4.  **Database Update:** Trigger.dev securely updates the `users.points` column via a service role key.
5.  **Realtime Update:** The app, subscribed to changes on the user's profile row via Supabase Realtime, instantly animates the point increase in the UI.

---

## 6. Edge & Web Integration (Vercel)

*   **Deep Linking:** When User A shares a post to WhatsApp, the link is `outing.app/post/123`.
*   **Vercel Next.js Handling:** 
    *   The Next.js app on Vercel receives the request.
    *   It uses `getServerSideProps` to quickly fetch the post metadata from Supabase.
    *   It renders Open Graph (OG) tags (title, optimized R2 image URL) for link previews.
    *   It includes App Links/Universal Links logic to automatically open the React Native app on mobile devices, falling back to a web preview or App Store link if the app is not installed.
*   **Admin Dashboard:** A secured `/admin` route on Vercel allows platform administrators to view reported posts and ban users, interfacing directly with the Supabase database via the Supabase JS client.
