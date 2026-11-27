import { DurableObject } from 'cloudflare:workers';

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const positiveId = /^[1-9]\d{0,15}$/;
const deny = status => new Response(null, {status, headers: {'Cache-Control':'no-store'}});
const shard = (env, user) => env.INBOXES.get(env.INBOXES.idFromName(user.slice(0,1).toLowerCase()));

async function readSmall(request) {
  if (!request.body || Number(request.headers.get('Content-Length')) > 32768) return;
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 32768) { await reader.cancel(); return; }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function deliver(request,env) {
  const timestamp = request.headers.get('X-Outing-Time') || '';
  const sig = request.headers.get('X-Outing-Signature') || '';
  if (!env.DELIVERY_SECRET || !/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(sig)
    || Math.abs(Date.now()/1000-Number(timestamp))>90) return deny(401);
  const raw = await readSmall(request);
  if (!raw) return deny(413);
  const text = new TextDecoder().decode(raw);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',encoder.encode(env.DELIVERY_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const signature = Uint8Array.from(sig.match(/../g), byte=>parseInt(byte,16));
  if (!await crypto.subtle.verify('HMAC',key,signature,encoder.encode(timestamp+'.'+text))) return deny(401);
  let events;
  try { events=JSON.parse(text); } catch { return deny(400); }
  if (!Array.isArray(events) || events.length===0 || events.length>256) return deny(400);
  const batches = new Map();
  for (const row of events) {
    if (!row || typeof row.user!=='string' || !uuid.test(row.user) || typeof row.id!=='string'
      || !positiveId.test(row.id) || !Number.isSafeInteger(Number(row.id))) return deny(400);
    const prefix = row.user[0].toLowerCase();
    if (!batches.has(prefix)) batches.set(prefix,[]);
    batches.get(prefix).push({user:row.user.toLowerCase(),id:Number(row.id)});
  }
  await Promise.all([...batches].map(([prefix,rows])=>shard(env,prefix).deliver(rows)));
  return deny(204);
}

export default {
  async fetch(request,env) {
    const {pathname}=new URL(request.url);
    if (pathname==='/deliver' && request.method==='POST') return deliver(request,env);
    if (pathname!=='/socket' || request.method!=='GET') return deny(404);
    if (request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return deny(426);
    const auth = request.headers.get('Authorization') || '';
    if (!/^Bearer [^\s]+$/.test(auth) || auth.length>16384) return deny(401);
    let expires;
    try {
      const payload=JSON.parse(atob(auth.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
      expires=Number(payload.exp)*1000;
    } catch { return deny(401); }
    if (!Number.isSafeInteger(expires) || expires<=Date.now()) return deny(401);
    // Supabase verifies the session, including this project's issuer and user.
    const response=await fetch(env.SUPABASE_URL+'/auth/v1/user',{
      headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:auth}, redirect:'manual'
    });
    if (!response.ok) return deny(response.status>=500?503:401);
    const user=await response.json();
    if (!uuid.test(user.id)) return deny(401);
    // Never forward bearer credentials to the DO or expose its internal RPCs over HTTP.
    return shard(env,user.id).fetch(new Request('https://inbox/socket',{
      headers:{Upgrade:'websocket','X-Account':user.id.toLowerCase(),'X-Expires':String(expires)}
    }));
  },
};

export class InboxShard extends DurableObject {
  async fetch(request) {
    const user=request.headers.get('X-Account');
    const expires=Number(request.headers.get('X-Expires'));
    if (!uuid.test(user) || !Number.isSafeInteger(expires) || expires<=Date.now()) return deny(403);
    const sockets=this.ctx.getWebSockets(user);
    // Reap expired sessions even when their phone never sent a closing frame.
    for (const socket of sockets) {
      if (socket.deserializeAttachment()?.expires<=Date.now()) socket.close(1008,'Session expired');
    }
    if (sockets.filter(s=>s.readyState===1).length>=8) return deny(429);
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server,[user]);
    server.serializeAttachment({expires});
    return new Response(null,{status:101,webSocket:client});
  }
  async deliver(rows) {
    const byUser=new Map();
    for (const {user,id} of rows) {
      if (!byUser.has(user)) byUser.set(user,new Set());
      byUser.get(user).add(id);
    }
    for (const [user,ids] of byUser) {
      const frame=JSON.stringify({ids:[...ids]});
      for (const socket of this.ctx.getWebSockets(user)) {
        try {
          if (socket.deserializeAttachment()?.expires>Date.now()) socket.send(frame);
          else socket.close(1008,'Session expired');
        } catch { /* Closed phones recover from Postgres on reconnect. */ }
      }
    }
  }
  webSocketMessage(socket) { socket.close(1008,'Receive only'); }
  webSocketClose(socket) { socket.close(1000); }
}
