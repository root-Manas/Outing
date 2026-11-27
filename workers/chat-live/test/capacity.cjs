// Local-only load probe. All HTTP and WebSocket traffic uses loopback.
const assert = require('node:assert/strict');
const {createHmac,randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {Miniflare}=require('miniflare');
const WebSocket=require('ws');

const count=1000;
const secret=randomUUID()+randomUUID();
const users=Array.from({length:count},()=>({id:randomUUID()}));
const tokens=new Map();
for (const user of users) {
  const payload={sub:user.id,exp:Math.floor(Date.now()/1000)+3600};
  user.token='local.'+Buffer.from(JSON.stringify(payload)).toString('base64url')+'.test';
  tokens.set('Bearer '+user.token,user.id);
}

async function parallel(items,limit,task) {
  let index=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(index<items.length) await task(items[index++]);
  }));
}
async function waitUntil(test) {
  const end=Date.now()+30000;
  while(!test() && Date.now()<end) await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(test(),'Timed out waiting for all expected deliveries');
}

async function main(){
  const mf=new Miniflare({
    name:'outing-local-capacity-test',modules:true,compatibilityDate:'2025-11-01',
    script:readFileSync(join(__dirname,'../src/index.mjs'),'utf8'),
    durableObjects:{INBOXES:{className:'InboxShard',useSQLite:true}},
    bindings:{SUPABASE_URL:'https://auth.local.test',SUPABASE_ANON_KEY:'local-only',DELIVERY_SECRET:secret},
    outboundService:async req=>{
      const id=tokens.get(req.headers.get('Authorization'));
      return new Response(JSON.stringify({id}),{status:id&&req.url==='https://auth.local.test/auth/v1/user'?200:401});
    },
  });
  let unexpected=0;
  const received=new Map();
  function record(user,data) {
    const frame=JSON.parse(data.toString());
    for(const id of frame.ids) {
      const event=received.get(id);
      if(!event || !event.expected.has(user.id) || event.seen.has(user.id)){unexpected++;continue;}
      event.seen.add(user.id);
      event.elapsed.push(Math.round(performance.now()-event.start));
    }
  }
  try {
    const origin=await mf.ready;
    const url=new URL('/socket',origin); url.protocol='ws:';
    const connect=async user=>{
      await new Promise((resolve,reject)=>{
        const ws=new WebSocket(url,{headers:{Authorization:'Bearer '+user.token},perMessageDeflate:false,handshakeTimeout:30000});
        user.ws=ws;
        ws.on('message',buf=>record(user,buf));
        ws.once('error',reject);
        ws.once('open',resolve);
      });
    };
    const disconnect=async user=>{
      if(user.ws?.readyState!==WebSocket.OPEN)return;
      await new Promise(resolve=>{user.ws.once('close',resolve);user.ws.close();});
    };
    const deliver=async (targets,id)=>{
      const event={expected:new Set(targets.map(u=>u.id)),seen:new Set(),elapsed:[],start:performance.now()};
      received.set(id,event);
      const batches=[];
      for(let i=0;i<targets.length;i+=256)batches.push(targets.slice(i,i+256));
      await parallel(batches,4,async group=>{
        const body=JSON.stringify(group.map(u=>({user:u.id,id:String(id)})));
        const timestamp=String(Math.floor(Date.now()/1000));
        const sig=createHmac('sha256',secret).update(timestamp+'.'+body).digest('hex');
        const res=await fetch(new URL('/deliver',origin),{method:'POST',headers:{'X-Outing-Time':timestamp,'X-Outing-Signature':sig},body});
        assert.equal(res.status,204);
      });
      await waitUntil(()=>event.seen.size===targets.length);
      event.elapsed.sort((a,b)=>a-b);
      return {delivered:event.seen.size,p50ms:event.elapsed[Math.ceil(targets.length*.5)-1],p95ms:event.elapsed[Math.ceil(targets.length*.95)-1],maxMs:event.elapsed.at(-1)};
    };
    let start=performance.now();
    await parallel(users,32,connect);
    const connectMs=Math.round(performance.now()-start);
    assert.ok(users.every(u=>u.ws.readyState===WebSocket.OPEN));
    const initial=await deliver(users,101);
    const isolated=await deliver(users.slice(0,1),102);
    start=performance.now();
    await parallel(users,64,disconnect);
    await parallel(users,64,connect);
    const reconnectMs=Math.round(performance.now()-start);
    assert.ok(users.every(u=>u.ws.readyState===WebSocket.OPEN));
    const afterReconnect=await deliver(users,103);
    await new Promise(resolve=>setTimeout(resolve,100));
    assert.equal(unexpected,0);
    console.log(JSON.stringify({clients:count,connectConcurrency:32,connectMs,initial,isolated,reconnectConcurrency:64,reconnectMs,afterReconnect,unexpected}));
    await parallel(users,64,disconnect);
  } finally {
    for(const user of users) if(user.ws?.readyState===WebSocket.OPEN) user.ws.terminate();
    await mf.dispose();
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
