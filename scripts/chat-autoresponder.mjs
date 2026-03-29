#!/usr/bin/env node
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

function parseEnvFile(filePath) {
  const env = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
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

async function getOrCreateDirectConversationId(client, userAId, userBId) {
  const [{ data: aRows, error: aError }, { data: bRows, error: bError }] = await Promise.all([
    client.from('conversation_participants').select('conversation_id').eq('user_id', userAId),
    client.from('conversation_participants').select('conversation_id').eq('user_id', userBId),
  ]);
  if (aError) throw aError;
  if (bError) throw bError;

  const aSet = new Set((aRows || []).map((r) => Number(r.conversation_id)));
  const bSet = new Set((bRows || []).map((r) => Number(r.conversation_id)));
  const common = [...aSet].filter((id) => bSet.has(id));

  if (common.length > 0) {
    const { data: direct, error: directError } = await client
      .from('conversations')
      .select('id')
      .eq('type', 'direct')
      .in('id', common)
      .order('id', { ascending: true })
      .limit(1);
    if (directError) throw directError;
    if (direct && direct.length > 0) return Number(direct[0].id);
  }

  const { data: created, error: createError } = await client
    .from('conversations')
    .insert({ type: 'direct' })
    .select('id')
    .single();
  if (createError) throw createError;
  const conversationId = Number(created.id);

  const { error: participantError } = await client
    .from('conversation_participants')
    .upsert(
      [
        { conversation_id: conversationId, user_id: userAId },
        { conversation_id: conversationId, user_id: userBId },
      ],
      { onConflict: 'conversation_id,user_id' }
    );
  if (participantError) throw participantError;

  return conversationId;
}

function pickReply() {
  const options = [
    'Got it.',
    'Sounds good.',
    'Thanks for the message.',
    'Understood.',
    'I hear you.',
    'Okay, noted.',
  ];
  return options[Math.floor(Math.random() * options.length)];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const env = parseEnvFile('.env');
  const url = env.SUPABASE_URL;
  const serviceRole = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing in .env');
  }

  const client = createClient(url, serviceRole, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const botEmail = 'outing.agent.bot@outing.test';
  const targetEmail = 'smanasraj107@gmail.com';

  const users = await listAllAuthUsers(client.auth.admin);
  const byEmail = new Map(users.map((u) => [String(u.email || '').toLowerCase(), u]));
  const bot = byEmail.get(botEmail.toLowerCase());
  const target = byEmail.get(targetEmail.toLowerCase());
  if (!bot) throw new Error(`Bot user not found: ${botEmail}`);
  if (!target) throw new Error(`Target user not found: ${targetEmail}`);

  const botId = bot.id;
  const targetId = target.id;
  const conversationId = await getOrCreateDirectConversationId(client, botId, targetId);

  const startupText = 'Agent is live. Send me anything here and I\u2019ll reply.';
  const { data: startupMessage, error: startupError } = await client
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: botId,
      text: startupText,
    })
    .select('id,created_at')
    .single();
  if (startupError) throw startupError;

  const startupMessageId = Number(startupMessage.id);
  const startedAt = Date.now();
  const monitorMs = 30 * 60 * 1000;
  const pollMs = 4000;
  const processedIncomingIds = new Set();
  let lastCheckedId = startupMessageId;
  let replyCount = 0;

  while (Date.now() - startedAt < monitorMs) {
    const { data: incomingRows, error: incomingError } = await client
      .from('messages')
      .select('id,sender_id')
      .eq('conversation_id', conversationId)
      .eq('sender_id', targetId)
      .gt('id', lastCheckedId)
      .order('id', { ascending: true })
      .limit(50);
    if (incomingError) throw incomingError;

    for (const row of incomingRows || []) {
      const incomingId = Number(row.id);
      if (processedIncomingIds.has(incomingId)) continue;
      processedIncomingIds.add(incomingId);
      lastCheckedId = Math.max(lastCheckedId, incomingId);

      const { error: replyError } = await client.from('messages').insert({
        conversation_id: conversationId,
        sender_id: botId,
        text: pickReply(),
      });
      if (replyError) throw replyError;
      replyCount += 1;
    }

    await sleep(pollMs);
  }

  const monitoringDurationMs = Date.now() - startedAt;
  console.log(
    JSON.stringify(
      {
        conversation_id: conversationId,
        startup_message_id: startupMessageId,
        startup_timestamp: startupMessage.created_at,
        monitoring_duration_ms: monitoringDurationMs,
        monitoring_duration_minutes: Number((monitoringDurationMs / 60000).toFixed(2)),
        replies_sent: replyCount,
        processed_incoming_count: processedIncomingIds.size,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error('[chat-autoresponder] failed:', error?.message || error);
  process.exit(1);
});
