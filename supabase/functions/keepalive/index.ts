import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const KEEPALIVE_TOKEN = Deno.env.get('KEEPALIVE_TOKEN') ?? ''

Deno.serve(async (request) => {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
    })
  }

  const requestToken = new URL(request.url).searchParams.get('token') ?? ''
  if (!KEEPALIVE_TOKEN || requestToken !== KEEPALIVE_TOKEN) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[keepalive] Supabase server configuration is missing')
    return Response.json({ status: 'error' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Run a minimal database read so this checks the database, not just the Edge Function.
    const { error } = await supabase.from('profiles').select('id').limit(1)

    if (error) {
      console.error('[keepalive] Database health query failed', error.message)
      return Response.json({ status: 'error' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }

    return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[keepalive] Health check failed', error instanceof Error ? error.message : 'unknown error')
    return Response.json({ status: 'error' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
})
