#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

function parseEnvFile(filePath) {
  const env = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    env[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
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
    if (!users.length) break;
    all.push(...users);
    if (users.length < perPage) break;
    page += 1;
  }
  return all;
}

async function main() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) throw new Error('.env file not found');
  const env = parseEnvFile(envPath);
  const url = env.SUPABASE_URL;
  const serviceRole = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing');

  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) throw new Error('Usage: node scripts/smoke-backend-persistence.mjs <email>');

  const client = createClient(url, serviceRole, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const users = await listAllAuthUsers(client.auth.admin);
  const authUser = users.find((u) => (u.email || '').toLowerCase() === email);
  if (!authUser) throw new Error(`Auth user not found for ${email}`);

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id,name,username,avatar_url,updated_at')
    .eq('id', authUser.id)
    .maybeSingle();
  if (profileError) throw profileError;

  const { data: posts, error: postsError } = await client
    .from('posts')
    .select('id,text,media_url,created_at')
    .eq('user_id', authUser.id)
    .order('created_at', { ascending: false })
    .limit(5);
  if (postsError) throw postsError;

  console.log(JSON.stringify({
    email,
    userId: authUser.id,
    profile,
    posts: posts || [],
  }, null, 2));
}

main().catch((error) => {
  console.error('Smoke check failed:', error?.message || error);
  process.exit(1);
});
