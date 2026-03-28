#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const TAG = '[TEST_SEED_2026]';
const TEST_EMAIL_DOMAIN = 'outing.test';
const TEST_PASSWORD = 'SeedPass#2026!';

const USER_COUNT = 100;
const OUTING_COUNT = 50;
const POST_COUNT = 220;

const ACTIVITY_IDS = [
  'running',
  'cycling',
  'football',
  'cricket',
  'yoga',
  'badminton',
  'swimming',
  'tennis',
  'hiking',
  'basketball',
];

const CITIES = [
  'Mumbai',
  'Delhi',
  'Bangalore',
  'Pune',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
];

const FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Arjun', 'Reyansh', 'Aditya', 'Vihaan', 'Kabir', 'Ishaan', 'Rohan', 'Siddharth',
  'Anaya', 'Kiara', 'Aadhya', 'Myra', 'Sara', 'Diya', 'Anika', 'Riya', 'Meera', 'Ira',
  'Rahul', 'Neha', 'Priya', 'Karan', 'Nikhil', 'Sneha', 'Ritika', 'Aman', 'Varun', 'Tanya',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Mehta', 'Kapoor', 'Singh', 'Patel', 'Nair', 'Iyer', 'Reddy', 'Gupta',
  'Bose', 'Malhotra', 'Joshi', 'Kulkarni', 'Chopra', 'Khanna', 'Arora', 'Saxena', 'Pandey', 'Desai',
];

const BIO_LINES = [
  'Weekend runner and weekday planner.',
  'Always up for early morning sports.',
  'Community first. Consistency always.',
  'Building better habits, one outing at a time.',
  'Coffee, cardio, and good company.',
  'Trail lover. Team player. Friendly host.',
  'Finding new grounds in every city.',
  'Fitness with people who show up.',
];

const POST_CAPTIONS = [
  'Great turnout today. The pace was strong and the vibe was even better.',
  'Quick session, solid drills, and a clean finish.',
  'New faces joined today and the energy was excellent.',
  'Recovery day with light movement and long conversations.',
  'This group keeps getting stronger every week.',
  'Wrapped up before sunset. Perfect conditions.',
  'Good rhythm, no injuries, and lots of laughs.',
  'Focused session today. Great discipline from everyone.',
];

// Web-hosted media sources for UI-population testing.
const IMAGE_URLS = Array.from({ length: 40 }, (_, i) => `https://picsum.photos/seed/outing-seed-${i + 1}/1280/960`);
const VIDEO_URLS = [
  'https://samplelib.com/lib/preview/mp4/sample-5s.mp4',
  'https://samplelib.com/lib/preview/mp4/sample-10s.mp4',
  'https://samplelib.com/lib/preview/mp4/sample-15s.mp4',
];

function parseEnvFile(filePath) {
  const env = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    env[key] = value;
  }
  return env;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(list) {
  return list[randomInt(0, list.length - 1)];
}

function pickMany(list, count) {
  const copy = [...list];
  const out = [];
  while (copy.length && out.length < count) {
    const idx = randomInt(0, copy.length - 1);
    out.push(copy[idx]);
    copy.splice(idx, 1);
  }
  return out;
}

async function listAllAuthUsers(admin) {
  const all = [];
  let page = 1;
  const perPage = 200;
  while (true) {
    const { data, error } = await admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    if (users.length === 0) break;
    all.push(...users);
    if (users.length < perPage) break;
    page += 1;
  }
  return all;
}

async function flushSeedData(client) {
  const authUsers = await listAllAuthUsers(client.auth.admin);
  const seedUsers = authUsers.filter((u) => (u.email || '').endsWith(`@${TEST_EMAIL_DOMAIN}`));
  const userIds = seedUsers.map((u) => u.id);

  if (userIds.length === 0) {
    console.log('No existing seed users to flush.');
    return;
  }

  console.log(`Flushing seed data for ${userIds.length} users...`);

  const { data: seedGroups } = await client
    .from('groups')
    .select('id')
    .ilike('name', `${TAG}%`);
  const groupIds = (seedGroups || []).map((g) => g.id);

  const { data: seedOutings } = await client
    .from('outings')
    .select('id')
    .ilike('title', `${TAG}%`);
  const outingIds = (seedOutings || []).map((o) => o.id);

  if (outingIds.length > 0) {
    await client.from('outing_attendees').delete().in('outing_id', outingIds);
    await client.from('outings').delete().in('id', outingIds);
  }

  if (groupIds.length > 0) {
    await client.from('group_members').delete().in('group_id', groupIds);
    await client.from('groups').delete().in('id', groupIds);
  }

  await client.from('post_comments').delete().in('user_id', userIds);
  await client.from('post_likes').delete().in('user_id', userIds);

  const { data: seedPosts } = await client.from('posts').select('id').ilike('text', `${TAG}%`);
  const seedPostIds = (seedPosts || []).map((p) => p.id);
  if (seedPostIds.length > 0) {
    await client.from('post_comments').delete().in('post_id', seedPostIds);
    await client.from('post_likes').delete().in('post_id', seedPostIds);
    await client.from('posts').delete().in('id', seedPostIds);
  }

  await client.from('user_activities').delete().in('user_id', userIds);
  await client.from('profiles').delete().in('id', userIds);

  for (const user of seedUsers) {
    const { error } = await client.auth.admin.deleteUser(user.id);
    if (error) {
      console.warn(`Failed deleting auth user ${user.email}: ${error.message}`);
    }
  }
  console.log('Seed data flushed.');
}

async function getAnchorProfileIds(client, seedUserIds) {
  const authUsers = await listAllAuthUsers(client.auth.admin);
  const nonSeedAuthUserIds = authUsers
    .filter((u) => !(u.email || '').endsWith(`@${TEST_EMAIL_DOMAIN}`))
    .map((u) => u.id);

  if (nonSeedAuthUserIds.length === 0) return [];

  const { data: profiles, error } = await client
    .from('profiles')
    .select('id')
    .in('id', nonSeedAuthUserIds);
  if (error) throw error;

  const seedSet = new Set(seedUserIds);
  return (profiles || []).map((p) => p.id).filter((id) => !seedSet.has(id));
}

async function seed(client) {
  await flushSeedData(client);

  const createdUsers = [];
  for (let i = 1; i <= USER_COUNT; i += 1) {
    const firstName = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
    const lastName = LAST_NAMES[Math.floor((i - 1) / FIRST_NAMES.length) % LAST_NAMES.length];
    const slugFirst = firstName.toLowerCase();
    const slugLast = lastName.toLowerCase();
    const suffix = String(i).padStart(3, '0');
    const email = `${slugFirst}.${slugLast}.${suffix}@${TEST_EMAIL_DOMAIN}`;
    const username = `${slugFirst}_${slugLast}_${suffix}`;

    const { data, error } = await client.auth.admin.createUser({
      email,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`,
      },
    });
    if (error) throw error;
    createdUsers.push({
      id: data.user.id,
      firstName,
      lastName,
      email,
      username,
      city: pickRandom(CITIES),
      age: randomInt(19, 42),
      gender: Math.random() > 0.5 ? 'male' : 'female',
      phone: `+91${randomInt(7000000000, 9999999999)}`,
    });
  }
  console.log(`Created ${createdUsers.length} auth users.`);

  const profileRows = createdUsers.map((u) => ({
    id: u.id,
    name: `${u.firstName} ${u.lastName}`,
    first_name: u.firstName,
    last_name: u.lastName,
    username: u.username,
    city: u.city,
    bio: `${TAG} ${pickRandom(BIO_LINES)}`,
    age: u.age,
    gender: u.gender,
    phone: u.phone,
    avatar_url: IMAGE_URLS[randomInt(0, IMAGE_URLS.length - 1)],
  }));
  const { error: profilesErr } = await client.from('profiles').upsert(profileRows, { onConflict: 'id' });
  if (profilesErr) throw profilesErr;

  const anchorProfileIds = await getAnchorProfileIds(client, createdUsers.map((u) => u.id));
  console.log(`Found ${anchorProfileIds.length} existing real profile(s) to link with seeded content.`);

  const activityRows = [];
  for (const user of createdUsers) {
    const chosen = pickMany(ACTIVITY_IDS, randomInt(1, 3));
    for (const activityId of chosen) {
      activityRows.push({ user_id: user.id, activity_id: activityId });
    }
  }
  const { error: uaErr } = await client.from('user_activities').insert(activityRows);
  if (uaErr) throw uaErr;
  console.log(`Inserted ${activityRows.length} user activity rows.`);

  const createdGroups = [];
  const createdOutings = [];
  for (let i = 1; i <= OUTING_COUNT; i += 1) {
    const host = createdUsers[(i - 1) % createdUsers.length];
    const activity = pickRandom(ACTIVITY_IDS);
    const isPrivate = Math.random() < 0.35;
    const dayOffset = randomInt(1, 60);
    const date = new Date(Date.now() + dayOffset * 86400000);
    const hour = randomInt(6, 20);
    const minute = pickRandom([0, 15, 30, 45]);
    date.setHours(hour, minute, 0, 0);

    const { data: groupData, error: groupErr } = await client
      .from('groups')
      .insert({
        name: `${TAG} ${activity.toUpperCase()} Collective ${i}`,
        description: `${TAG} ${pickRandom(BIO_LINES)}`,
        activity_id: activity,
        host_id: host.id,
        is_private: isPrivate,
      })
      .select('id')
      .single();
    if (groupErr) throw groupErr;
    const groupId = groupData.id;
    createdGroups.push(groupId);

    const groupMemberIds = pickMany(createdUsers.map((u) => u.id).filter((id) => id !== host.id), randomInt(4, 14));
    const groupMembers = [
      { group_id: groupId, user_id: host.id, role: 'admin' },
      ...groupMemberIds.map((userId) => ({ group_id: groupId, user_id: userId, role: 'member' })),
    ];
    const { error: gmErr } = await client.from('group_members').insert(groupMembers);
    if (gmErr) throw gmErr;

    const city = pickRandom(CITIES);
    const { data: outingData, error: outingErr } = await client
      .from('outings')
      .insert({
        title: `${TAG} ${activity[0].toUpperCase()}${activity.slice(1)} Meetup ${i}`,
        description: `${TAG} ${pickRandom(POST_CAPTIONS)}`,
        activity_id: activity,
        group_id: groupId,
        host_id: host.id,
        start_time: date.toISOString(),
        max_attendees: randomInt(10, 50),
        join_mode: isPrivate ? 'host_review' : 'instant',
        location_name: `${city} Activity Hub`,
        status: 'upcoming',
      })
      .select('id')
      .single();
    if (outingErr) throw outingErr;
    const outingId = outingData.id;
    createdOutings.push({ id: outingId, activity, city });

    const attendeeIds = pickMany(groupMemberIds, randomInt(3, Math.min(10, groupMemberIds.length)));
    const attendeeRows = [
      { outing_id: outingId, user_id: host.id, status: 'going' },
      ...attendeeIds.map((userId) => ({
        outing_id: outingId,
        user_id: userId,
        status: Math.random() < 0.15 ? 'pending' : 'going',
      })),
    ];
    const { error: attendeeErr } = await client.from('outing_attendees').insert(attendeeRows);
    if (attendeeErr) throw attendeeErr;
  }
  console.log(`Created ${createdGroups.length} groups and ${createdOutings.length} outings.`);

  if (anchorProfileIds.length > 0) {
    const followRows = [];
    for (const anchorId of anchorProfileIds) {
      for (const seedUser of createdUsers) {
        followRows.push({
          follower_id: anchorId,
          following_id: seedUser.id,
          status: 'accepted',
        });
      }
    }
    if (followRows.length > 0) {
      const { error: followsErr } = await client
        .from('follows')
        .upsert(followRows, { onConflict: 'follower_id,following_id' });
      if (followsErr) throw followsErr;
    }

    const membershipRows = [];
    for (const anchorId of anchorProfileIds) {
      for (const groupId of createdGroups) {
        membershipRows.push({
          group_id: groupId,
          user_id: anchorId,
          role: 'member',
        });
      }
    }
    if (membershipRows.length > 0) {
      const { error: membershipErr } = await client
        .from('group_members')
        .upsert(membershipRows, { onConflict: 'group_id,user_id' });
      if (membershipErr) throw membershipErr;
    }

    const attendanceRows = [];
    for (const anchorId of anchorProfileIds) {
      for (const outing of createdOutings) {
        attendanceRows.push({
          outing_id: outing.id,
          user_id: anchorId,
          status: 'going',
        });
      }
    }
    if (attendanceRows.length > 0) {
      const { error: attendanceErr } = await client
        .from('outing_attendees')
        .upsert(attendanceRows, { onConflict: 'outing_id,user_id' });
      if (attendanceErr) throw attendanceErr;
    }
    console.log(
      `Linked real profiles: ${followRows.length} follows, ${membershipRows.length} memberships, ${attendanceRows.length} outing attendances.`,
    );
  }

  const postRows = [];
  for (let i = 1; i <= POST_COUNT; i += 1) {
    const author = pickRandom(createdUsers);
    const maybeOuting = Math.random() < 0.55 ? pickRandom(createdOutings) : null;
    const useVideo = Math.random() < 0.18;
    const mediaKind = Math.random() < 0.72 ? (useVideo ? 'video' : 'image') : null;
    const mediaUrl = mediaKind
      ? (mediaKind === 'video' ? pickRandom(VIDEO_URLS) : pickRandom(IMAGE_URLS))
      : null;
    postRows.push({
      user_id: author.id,
      text: `${TAG} ${pickRandom(POST_CAPTIONS)}`,
      activity_id: maybeOuting?.activity || pickRandom(ACTIVITY_IDS),
      outing_id: maybeOuting?.id || null,
      media_url: mediaUrl,
      media_kind: mediaKind,
      location_name: maybeOuting?.city || pickRandom(CITIES),
    });
  }
  const { data: createdPosts, error: postsErr } = await client
    .from('posts')
    .insert(postRows)
    .select('id,user_id');
  if (postsErr) throw postsErr;
  console.log(`Created ${createdPosts.length} posts.`);

  const likeRows = [];
  const commentRows = [];
  for (const post of createdPosts) {
    const likesCount = randomInt(1, 8);
    const likers = pickMany(createdUsers.map((u) => u.id).filter((id) => id !== post.user_id), likesCount);
    for (const userId of likers) {
      likeRows.push({ post_id: post.id, user_id: userId });
    }
    const commentsCount = randomInt(0, 4);
    const commenters = pickMany(createdUsers.map((u) => u.id), commentsCount);
    for (let i = 0; i < commenters.length; i += 1) {
      commentRows.push({
        post_id: post.id,
        user_id: commenters[i],
        parent_id: null,
        text: `${TAG} Comment ${i + 1} on post ${post.id}`,
      });
    }
  }

  if (likeRows.length > 0) {
    const { error: likesErr } = await client.from('post_likes').insert(likeRows);
    if (likesErr) throw likesErr;
  }
  if (commentRows.length > 0) {
    const { error: commentsErr } = await client.from('post_comments').insert(commentRows);
    if (commentsErr) throw commentsErr;
  }
  console.log(`Created ${likeRows.length} likes and ${commentRows.length} comments.`);

  console.log('Seed complete.');
  console.log(JSON.stringify({
    tag: TAG,
    users: createdUsers.length,
    outings: createdOutings.length,
    posts: createdPosts.length,
    likes: likeRows.length,
    comments: commentRows.length,
    note: 'Run `node scripts/seed-test-data.mjs flush` to remove all tagged test data.',
  }, null, 2));
}

async function main() {
  const mode = (process.argv[2] || 'seed').toLowerCase();
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env file not found.');
  }
  const env = parseEnvFile(envPath);
  const url = env.SUPABASE_URL;
  const serviceRole = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing in .env');
  }

  const client = createClient(url, serviceRole, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  if (mode === 'flush') {
    await flushSeedData(client);
    return;
  }
  await seed(client);
}

main().catch((error) => {
  console.error('Seed script failed:', error?.message || error);
  process.exit(1);
});
