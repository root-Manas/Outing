import { createClient } from 'npm:@supabase/supabase-js@2';
import { configuredEnvironments, sendNotification, type Delivery } from './providers.ts';

// Invoked by a private scheduled job. Never accept notification recipients or text from the request.
Deno.serve(async request => {
  const secret = Deno.env.get('PUSH_DISPATCH_SECRET');
  if (request.method !== 'POST' || !secret || request.headers.get('x-dispatch-secret') !== secret)
    return new Response(null, { status: 403 });
  const environments = configuredEnvironments();
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc('claim_push_deliveries_v1', { p_environments: environments });
  if (error) return new Response('Queue unavailable', { status: 503 });
  if (!environments.length) return new Response('No push provider configured', { status: 503 });
  let delivered = 0;
  let retrying = 0;
  const rows: Delivery[] = data ?? [];
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(rows.slice(i, i + 5).map(async row => {
      try {
        const status = await sendNotification(row);
        if (status === 'retry') { retrying++; return; }
        if (status === 'expired') {
          // A rotation may have completed while a provider response was in flight.
          const {error} = await db.from('user_devices').delete().eq('id', row.device_id).eq('push_token', row.token);
          if (error) throw error;
        }
        const result = await db.rpc('finish_push_delivery_v1', {
          p_notification: row.notification_id, p_device: row.device_id, p_attempt: row.attempt,
        });
        if (result.error) throw result.error;
        if (status === 'sent') delivered++;
      } catch { retrying++; }
    }));
  }
  return Response.json({ delivered, retrying });
});
