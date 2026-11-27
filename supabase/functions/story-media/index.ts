import { createClient } from 'npm:@supabase/supabase-js@2';
import { inspectStoryMedia } from './media.ts';
declare const EdgeRuntime: {waitUntil(task: Promise<unknown>): void};

const url = Deno.env.get('SUPABASE_URL')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth:{persistSession:false}});
const bucket = admin.storage.from('story-media');
const reply = (body: object, status = 200) => Response.json(body, {status,headers:{'Cache-Control':'no-store'}});

async function cleanup() {
  const {data: rows} = await admin.rpc('expired_stories_v1');
  if (!rows?.length) return;
  const {error} = await bucket.remove(rows.map((row: {author:string;id:string}) => row.author + '/' + row.id));
  if (!error) await admin.rpc('forget_expired_stories_v1',{p_ids:rows.map((row: {id:string}) => row.id)});
}

Deno.serve(async req => {
  if (req.method !== 'POST') return reply({},405);
  const auth = req.headers.get('Authorization');
  if (!auth) return reply({},401);
  const user = createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
  const {data:{user: viewer},error: authError} = await user.auth.getUser(auth.replace(/^Bearer\s+/i,''));
  if (authError || !viewer) return reply({},401);
  try {
    const {action,id,area} = await req.json();
    if (action === 'list') {
      const {data,error} = await user.rpc('get_stories_v1');
      if (error) throw error;
      EdgeRuntime.waitUntil(cleanup());
      return reply({stories:data});
    }
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return reply({},400);
    const path = viewer.id + '/' + id;
    if (action === 'delete' || action === 'discard') {
      const {data: allowed,error} = await user.rpc('retire_story_v1',{p_id:id,p_draft_only:action==='discard'});
      if (error) throw error;
      if (!allowed) return reply({},404);
      const result = await bucket.remove([path]);
      if (!result.error) await admin.rpc('forget_expired_stories_v1',{p_ids:[id]});
      return reply({deleted:true});
    }
    if (action === 'publish') {
      const {data: signed,error} = await bucket.createSignedUrl(path,60);
      if (error || !signed) return reply({error:'Upload the file first.'},400);
      const probe = await fetch(signed.signedUrl,{headers:{Range:'bytes=0-31'}});
      if (probe.status !== 206) {await probe.body?.cancel(); return reply({error:'Could not verify this upload.'},422);}
      const size = Number(probe.headers.get('Content-Range')?.split('/')[1]);
      const prefix = new Uint8Array(await probe.arrayBuffer());
      if (!Number.isSafeInteger(size) || prefix.length !== Math.min(32,size)) return reply({error:'Incomplete file.'},422);
      let media;
      try {
        media = await inspectStoryMedia(size,async (start,length) => {
          if (start===0 && length===prefix.length) return prefix;
          const r = await fetch(signed.signedUrl,{headers:{Range:`bytes=${start}-${start+length-1}`}});
          if (r.status !== 206) {await r.body?.cancel(); throw new Error('Could not verify this file.');}
          const bytes = new Uint8Array(await r.arrayBuffer());
          if (bytes.length !== length) throw new Error('Incomplete file.');
          return bytes;
        });
      } catch (e) { return reply({error:e instanceof Error ? e.message : 'Invalid file.'},422); }
      const result = await admin.rpc('publish_story_v1',{p_id:id,p_author:viewer.id,p_kind:media.kind,
        p_duration:media.duration,p_area:typeof area==='string'?area:null});
      if (result.error) throw result.error;
      return reply({published:true});
    }
    if (action !== 'view') return reply({},400);
    const {data: rows,error} = await user.rpc('get_stories_v1',{p_id:id});
    if (error) throw error;
    const row = rows?.[0];
    if (!row) return reply({},404);
    const seconds = Math.min(row.kind === 'video' ? 125 : 60, Math.floor((Date.parse(row.expires_at)-Date.now())/1000)-1);
    if (seconds < 1) return reply({},410);
    const signed = await bucket.createSignedUrl(row.author_id+'/'+row.id,seconds);
    if (signed.error) throw signed.error;
    return reply({url:signed.data.signedUrl});
  } catch { return reply({error:'The story is unavailable. Try again.'},503); }
});
