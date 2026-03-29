const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

function parseEnv(filePath) {
  const env = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return env;
}

async function listAllUsers(client) {
  let page = 1;
  const perPage = 200;
  const users = [];
  while (true) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const batch = data?.users || [];
    if (!batch.length) break;
    users.push(...batch);
    if (batch.length < perPage) break;
    page += 1;
  }
  return users;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const env = parseEnv(path.resolve(process.cwd(), '.env'));
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const targetEmail = 'smanasraj107@gmail.com';
  const botEmail = 'outing.agent.bot@outing.test';
  const users = await listAllUsers(client);
  const target = users.find((u) => (u.email || '').toLowerCase() === targetEmail);
  const bot = users.find((u) => (u.email || '').toLowerCase() === botEmail);
  if (!target || !bot) throw new Error('target/bot user missing');

  const [{ data: tMem, error: tErr }, { data: bMem, error: bErr }] = await Promise.all([
    client.from('conversation_participants').select('conversation_id').eq('user_id', target.id),
    client.from('conversation_participants').select('conversation_id').eq('user_id', bot.id),
  ]);
  if (tErr) throw tErr;
  if (bErr) throw bErr;

  const bSet = new Set((bMem || []).map((r) => Number(r.conversation_id)));
  let conversationId = (tMem || []).map((r) => Number(r.conversation_id)).find((id) => bSet.has(id));

  if (!conversationId) {
    const { data: conv, error: convErr } = await client.from('conversations').insert({ type: 'direct' }).select('id').single();
    if (convErr) throw convErr;
    conversationId = Number(conv.id);
    const { error: upErr } = await client.from('conversation_participants').upsert([
      { conversation_id: conversationId, user_id: target.id },
      { conversation_id: conversationId, user_id: bot.id },
    ], { onConflict: 'conversation_id,user_id' });
    if (upErr) throw upErr;
  }

  const startup = await client
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: bot.id,
      text: 'Agent is live now. Send any message and I will reply in this chat.',
    })
    .select('id,created_at')
    .single();
  if (startup.error) throw startup.error;

  const processed = new Set([Number(startup.data.id)]);
  const startedAt = Date.now();
  const runMs = 30 * 60 * 1000;

  const templates = [
    'Got it. Tell me more.',
    'I see that. What do you want to do next?',
    'Makes sense. I am with you.',
    'Done. Want me to test another path?',
    'Nice. Send the next step and I will handle it.',
  ];

  console.log(JSON.stringify({
    ok: true,
    phase: 'started',
    conversationId,
    startupMessageId: startup.data.id,
    startupAt: startup.data.created_at,
    monitoringMinutes: 30,
  }));

  while (Date.now() - startedAt < runMs) {
    const { data: recent, error: recentErr } = await client
      .from('messages')
      .select('id,sender_id,text,created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (!recentErr && recent) {
      const chronological = [...recent].reverse();
      for (const msg of chronological) {
        const id = Number(msg.id);
        if (processed.has(id)) continue;
        processed.add(id);
        if (msg.sender_id === bot.id) continue;

        const reply = templates[Math.floor(Math.random() * templates.length)];
        const sent = await client
          .from('messages')
          .insert({ conversation_id: conversationId, sender_id: bot.id, text: reply })
          .select('id')
          .single();
        if (!sent.error && sent.data?.id) processed.add(Number(sent.data.id));
      }
    }

    await sleep(2200);
  }

  console.log(JSON.stringify({
    ok: true,
    phase: 'completed',
    conversationId,
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error?.message || String(error) }));
  process.exit(1);
});
