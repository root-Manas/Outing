import { inspectStoryMedia } from './media.ts';

// Construct ISO BMFF boxes with an mdat before or after the movie header.
function box(name: string, payload: Uint8Array) {
  const bytes = new Uint8Array(payload.length + 8);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(name), 4);
  bytes.set(payload, 8);
  return bytes;
}
function join(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum,p) => sum+p.length,0));
  let pos=0;
  for (const p of parts) {out.set(p,pos);pos+=p.length;}
  return out;
}
function video(seconds: number, version: number, fastStart: boolean) {
  const header = new Uint8Array(32);
  const view=new DataView(header.buffer);
  header[0]=version;
  view.setUint32(version===1?20:12,1000);
  if(version===1) view.setBigUint64(24,BigInt(seconds*1000));
  else view.setUint32(16,seconds*1000);
  const ftyp=box('ftyp',new TextEncoder().encode('isom0000'));
  const moov=box('moov',box('mvhd',header));
  const mdat=box('mdat',new Uint8Array(120000));
  return fastStart ? join(ftyp,moov,mdat) : join(ftyp,mdat,moov);
}
Deno.test('MP4/MOV duration is validated using bounded reads at either end of the object', async () => {
  for(const version of [0,1]) for(const fastStart of [true,false]) {
    const data=video(120,version,fastStart);
    let transferred=0;
    const info=await inspectStoryMedia(data.length,(start,len)=>{
      transferred+=len;return Promise.resolve(data.slice(start,start+len));
    });
    if(info.kind!=='video' || info.duration!==120 || transferred>256) throw Error('Incorrect media inspection');
  }
});
Deno.test('server rejects a clip just over the limit', async () => {
  const data=video(120.001,0,false);
  let refused=false;
  try {await inspectStoryMedia(data.length,(i,n)=>Promise.resolve(data.slice(i,i+n)));}
  catch(error){refused=String(error).includes('2 minutes');}
  if(!refused) throw Error('Video length was accepted');
});
