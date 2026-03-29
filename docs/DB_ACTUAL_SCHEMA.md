# Live DB Schema Reference

Generated from the actual remote database on 2026-03-29T18:37:08.023Z.

## Snapshot Summary
- Public tables: 15
- Public columns: 100
- Public RLS policies: 44
- Public indexes: 32
- App enums: 5

## Extensions
- pg_graphql (1.5.11)
- pg_stat_statements (1.11)
- pgcrypto (1.3)
- plpgsql (1.0)
- postgis (3.3.7)
- supabase_vault (0.3.1)
- uuid-ossp (1.1)

## Enums (public)
- attendance_status: going, pending, attended, missed, cancelled
- conversation_type: direct, group
- group_role: member, admin
- media_kind: image, video
- outing_status: upcoming, completed, cancelled

## Tables
### activities
- Primary key: id
- Columns:
  - id: text NOT NULL
  - label: text NOT NULL
  - category: text NULL
  - emoji: text NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - activities_category_idx
  - activities_pkey
- RLS policies:
  - [SELECT] Activities are viewable by authenticated users.

### blocks
- Primary key: blocker_id, blocked_id
- Foreign keys:
  - blocked_id -> profiles.id
  - blocker_id -> profiles.id
- Columns:
  - blocker_id: uuid NOT NULL
  - blocked_id: uuid NOT NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - blocks_pkey
- RLS policies:
  - [INSERT] Users can block others.
  - [SELECT] Users can see who they blocked.
  - [DELETE] Users can unblock.

### conversation_participants
- Primary key: conversation_id, user_id
- Foreign keys:
  - conversation_id -> conversations.id
  - user_id -> profiles.id
- Columns:
  - conversation_id: int8 NOT NULL
  - user_id: uuid NOT NULL
- Indexes:
  - conversation_participants_pkey
  - conversation_participants_user_conversation_idx
- RLS policies:
  - [INSERT] Users can add themselves to conversations.
  - [DELETE] Users can remove themselves from conversations.
  - [SELECT] Users can view own conversation participation.

### conversations
- Primary key: id
- Foreign keys:
  - group_id -> groups.id
- Columns:
  - id: int8 NOT NULL
  - type: conversation_type NULL default='direct'::conversation_type
  - group_id: int8 NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - conversations_pkey
- RLS policies:
  - [INSERT] Authenticated users can create conversations.
  - [SELECT] Participants can view conversations.

### follows
- Primary key: follower_id, following_id
- Foreign keys:
  - follower_id -> profiles.id
  - following_id -> profiles.id
- Columns:
  - follower_id: uuid NOT NULL
  - following_id: uuid NOT NULL
  - status: text NULL default='accepted'::text
  - created_at: timestamptz NULL default=now()
- Indexes:
  - follows_follower_status_following_idx
  - follows_pkey
- RLS policies:
  - [INSERT] Users can follow others.
  - [SELECT] Users can see who they follow and who follows them.
  - [DELETE] Users can unfollow.

### group_members
- Primary key: group_id, user_id
- Foreign keys:
  - group_id -> groups.id
  - user_id -> profiles.id
- Columns:
  - group_id: int8 NOT NULL
  - user_id: uuid NOT NULL
  - role: group_role NULL default='member'::group_role
- Indexes:
  - group_members_pkey
  - group_members_user_group_idx
- RLS policies:
  - [INSERT] Users can add own group membership.
  - [DELETE] Users can remove own group membership.
  - [SELECT] Users can view own group memberships.

### groups
- Primary key: id
- Foreign keys:
  - activity_id -> activities.id
  - host_id -> profiles.id
- Columns:
  - id: int8 NOT NULL
  - name: text NOT NULL
  - description: text NULL
  - activity_id: text NULL
  - host_id: uuid NULL
  - is_private: bool NULL default=false
  - location: geography NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - groups_pkey
- RLS policies:
  - [DELETE] Hosts can delete own groups.
  - [UPDATE] Hosts can update own groups.
  - [INSERT] Users can create own groups.
  - [SELECT] Users can view groups they host or joined.

### messages
- Primary key: id
- Foreign keys:
  - conversation_id -> conversations.id
  - sender_id -> profiles.id
- Columns:
  - id: int8 NOT NULL
  - conversation_id: int8 NULL
  - sender_id: uuid NULL
  - text: text NOT NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - messages_conversation_created_at_idx
  - messages_pkey
- RLS policies:
  - [SELECT] Messages are viewable by participants.
  - [INSERT] Users can send messages to conversations they are in.

### outing_attendees
- Primary key: outing_id, user_id
- Foreign keys:
  - outing_id -> outings.id
  - user_id -> profiles.id
- Columns:
  - outing_id: int8 NOT NULL
  - user_id: uuid NOT NULL
  - status: attendance_status NULL default='going'::attendance_status
- Indexes:
  - outing_attendees_pkey
  - outing_attendees_user_status_outing_idx
- RLS policies:
  - [INSERT] Users can RSVP for themselves.
  - [DELETE] Users can leave own attendance.
  - [UPDATE] Users can update own attendance.
  - [SELECT] Users can view own outing attendance.

### outings
- Primary key: id
- Foreign keys:
  - activity_id -> activities.id
  - group_id -> groups.id
  - host_id -> profiles.id
- Columns:
  - id: int8 NOT NULL
  - title: text NOT NULL
  - description: text NULL
  - activity_id: text NULL
  - group_id: int8 NULL
  - host_id: uuid NULL
  - start_time: timestamptz NOT NULL
  - max_attendees: int4 NULL
  - location: geography NULL
  - status: outing_status NULL default='upcoming'::outing_status
  - created_at: timestamptz NULL default=now()
  - join_mode: text NOT NULL default='instant'::text
  - location_name: text NULL
- Indexes:
  - outings_group_start_time_idx
  - outings_host_start_time_idx
  - outings_pkey
  - outings_status_start_time_idx
- RLS policies:
  - [INSERT] Hosts can create own outings.
  - [DELETE] Hosts can delete own outings.
  - [UPDATE] Hosts can update own outings.
  - [SELECT] Users can view own outings or joined outings.

### post_comments
- Primary key: id
- Foreign keys:
  - parent_id -> post_comments.id
  - post_id -> posts.id
  - user_id -> profiles.id
- Columns:
  - id: int8 NOT NULL
  - post_id: int8 NULL
  - user_id: uuid NULL
  - parent_id: int8 NULL
  - text: text NOT NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - post_comments_pkey
  - post_comments_post_created_at_idx
- RLS policies:
  - [INSERT] Users can comment as self.
  - [SELECT] Users can view own comments.

### post_likes
- Primary key: post_id, user_id
- Foreign keys:
  - post_id -> posts.id
  - user_id -> profiles.id
- Columns:
  - post_id: int8 NOT NULL
  - user_id: uuid NOT NULL
- Indexes:
  - post_likes_pkey
  - post_likes_post_id_idx
- RLS policies:
  - [INSERT] Users can like posts as self.
  - [DELETE] Users can unlike posts as self.
  - [SELECT] Users can view own likes.

### posts
- Primary key: id
- Foreign keys:
  - activity_id -> activities.id
  - outing_id -> outings.id
  - user_id -> profiles.id
- Columns:
  - id: int8 NOT NULL
  - user_id: uuid NULL
  - text: text NULL
  - activity_id: text NULL
  - outing_id: int8 NULL
  - media_url: text NULL
  - media_kind: media_kind NULL
  - location_name: text NULL
  - location: geography NULL
  - created_at: timestamptz NULL default=now()
- Indexes:
  - posts_activity_created_at_desc_idx
  - posts_created_at_desc_idx
  - posts_pkey
  - posts_user_created_at_desc_idx
- RLS policies:
  - [INSERT] Users can create posts.
  - [DELETE] Users can delete own posts.
  - [UPDATE] Users can update own posts.
  - [SELECT] Users can view own posts only.

### profiles
- Primary key: id
- Columns:
  - id: uuid NOT NULL
  - name: text NULL
  - avatar_url: text NULL
  - bio: text NULL
  - skill_level: text NULL default='newcomer'::text
  - points: int4 NULL default=0
  - location: geography NULL
  - created_at: timestamptz NULL default=now()
  - updated_at: timestamptz NULL default=now()
  - phone: text NULL
  - age: int4 NULL
  - gender: text NULL
  - city: text NULL
  - first_name: text NULL
  - last_name: text NULL
  - username: text NULL
- Indexes:
  - profiles_city_idx
  - profiles_phone_key
  - profiles_pkey
  - profiles_username_unique_idx
- RLS policies:
  - [INSERT] Users can insert own profile.
  - [UPDATE] Users can update own profile.
  - [SELECT] Users can view own profile.

### user_activities
- Primary key: user_id, activity_id
- Foreign keys:
  - activity_id -> activities.id
  - user_id -> profiles.id
- Columns:
  - user_id: uuid NOT NULL
  - activity_id: text NOT NULL
- Indexes:
  - user_activities_pkey
- RLS policies:
  - [INSERT] Users can add own activities.
  - [DELETE] Users can delete own activities.
  - [SELECT] Users can view own user_activities.

## App RPC / Functions Present
- calculate_content_score(double precision)
- get_bootstrap_state_v1(jsonb)
- get_feed(record)
- get_feed_v1(record)
- get_my_app_snapshot(jsonb)
- get_my_private_profile_v1(jsonb)
- get_nearby_outings(USER-DEFINED)
- get_nearby_outings_v1(USER-DEFINED)
- get_user_profile_public_v1(record)
- handle_new_user(trigger)
- increment_user_points(void)
- search_users_v1(record)
- set_my_location(void)
- set_my_location_v1(void)
- try_parse_jsonb(jsonb)

## App Functions Missing (Expected by current app code)
- chat_decrypt_text_v1
- chat_encrypt_text_v1
- encrypt_message_text_v1
- get_messages_for_conversations_v1
- get_or_create_direct_conversation_v1

## Triggers Detected
- auth.users -> on_auth_user_created (handle_new_user)

## Notes
- This file is generated from the live database metadata, not from migration files.
- `spatial_ref_sys` is a PostGIS system table and excluded from app table counts.
