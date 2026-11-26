import { createClient } from 'npm:@supabase/supabase-js@2';
import { boundedBytes, sanitizePhoto } from './photo.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const server = createClient(url,serviceKey,{auth:{persistSession:false}});
const bucket = 'chat-photos';
const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply = (status: number) => new Response(null,{status,headers});
const jpg = (body: BodyInit) => new Response(body,{headers:{...headers,'Content-Type':'image/jpeg'}});

Deno.serve(async req => {
  if (req.method !== 'GET' && req.method !== 'POST') return reply(405);
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return reply(401);
  const params = new URL(req.url).searchParams;
  const conversation = params.get('conversation') || '';
  const id = params.get('id') || '';
  if (params.get('kind') !== 'photo' || ![conversation,id].every(v => /^[1-9][0-9]{0,15}$/.test(v) && Number.isSafeInteger(Number(v)))) return reply(400);
  const user = createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
  const path = conversation + '/' + id;
  try {
    const {data:{user: sender},error} = await user.auth.getUser(auth.slice(7));
    if (error || !sender) return reply(401);
    if (req.method === 'POST') {
      if (req.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg') return reply(415);
      const member = await user.rpc('is_my_chat_conversation',{p_conversation:Number(conversation)});
      if (member.error || member.data !== true) return reply(403);
      let clean;
      try { clean = sanitizePhoto(await boundedBytes(req)); } catch { return reply(422); }
      const {error: uploadError} = await server.storage.from(bucket).upload(path,clean,{
        contentType:'image/jpeg',cacheControl:'0',upsert:false,metadata:{outing_sender:sender.id,outing_format:'jpeg-v1'},
      });
      return reply(uploadError ? 409 : 201);
    }
    // Storage RLS allows only rebuilt photos, including group avatars the viewer can see.
    const storageUrl = url + '/storage/v1/object/authenticated/' + bucket + '/' + path;
    const result = await fetch(storageUrl,{headers:{apikey:anon,Authorization:auth}});
    if (result.ok && result.body) return jpg(result.body);
    await result.body?.cancel();
    const legacy = await user.rpc('can_rebuild_legacy_chat_photo_v1',{p_conversation:Number(conversation),p_id:Number(id)});
    if (legacy.error || legacy.data !== true) return reply(404);
    const source = await fetch(storageUrl,{headers:{apikey:serviceKey,Authorization:'Bearer ' + serviceKey}});
    if (!source.ok) { await source.body?.cancel(); return reply(404); }
    try { return jpg(sanitizePhoto(await boundedBytes(source))); } catch { return reply(422); }
  } catch { return reply(503); }
});
