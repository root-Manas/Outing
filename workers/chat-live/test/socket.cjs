const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHmac,randomUUID } = require('node:crypto');
const { Miniflare } = require('miniflare');

test('a real hibernatable socket receives only inbox-scoped signed hints', async () => {
  const viewer=randomUUID(), other=randomUUID(), secret='test-only-key-repeated-over-32-characters';
  const token='test.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+120})).toString('base64url')+'.test';
  let authRequests = 0;
  const mf = new Miniflare({
    name:'outing-chat-live-test',modules:true,compatibilityDate:'2025-11-01',
    script:readFileSync(join(__dirname,'../src/index.mjs'),'utf8'),
    durableObjects:{INBOXES:{className:'InboxShard',useSQLite:true}},
    bindings:{SUPABASE_URL:'https://auth.example',SUPABASE_ANON_KEY:'test-anon',DELIVERY_SECRET:secret},
    outboundService:async request=>{
      authRequests++;
      return new Response(JSON.stringify({id:viewer}),{
      status:request.url==='https://auth.example/auth/v1/user' && request.headers.get('Authorization')==='Bearer '+token ? 200 : 401
      });
    },
  });
  const request=async (path,init)=>init?.method==='POST'
    ? fetch(new URL(path,await mf.ready),init)
    : mf.dispatchFetch('https://worker.example'+path,init);
  async function deliver(events,key=secret) {
    const body=JSON.stringify(events), timestamp=String(Math.floor(Date.now()/1000));
    return request('/deliver',{method:'POST',body,headers:{'X-Outing-Time':timestamp,
      'X-Outing-Signature':createHmac('sha256',key).update(timestamp+'.'+body).digest('hex')}});
  }
  async function rejected(headers) {
    const target = new URL('/socket', await mf.ready);
    return new Promise((resolve,reject) => {
      const req = require('node:http').request(target,{headers:{Upgrade:'websocket',Connection:'Upgrade',...headers}},res=>{
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error',reject);
      req.end();
    });
  }
  try {
    assert.equal(await rejected({}),401);
    assert.equal(await rejected({Authorization:'Bearer invalid'}),401);
    const expired='test.'+Buffer.from(JSON.stringify({exp:1})).toString('base64url')+'.test';
    assert.equal(await rejected({Authorization:'Bearer '+expired}),401);
    assert.equal(authRequests,0);
    assert.equal(await rejected({Authorization:'Bearer '+token+'badsignature'}),401);
    assert.equal(authRequests,1);
    const handshake=await request('/socket',{headers:{Upgrade:'websocket',Authorization:'Bearer '+token}});
    assert.equal(handshake.status,101);
    assert.equal(authRequests,2);
    const ws=handshake.webSocket; ws.accept();
    const closed=new Promise(resolve=>ws.addEventListener('close',resolve,{once:true}));
    const frames=[];
    ws.addEventListener('message',event=>frames.push(JSON.parse(event.data)));
    assert.equal((await deliver([{user:viewer,id:'14'}],'wrong')).status,401);
    assert.equal((await deliver([{user:other,id:'22'},{user:viewer,id:'25'},{user:viewer,id:'25'}])).status,204);
    for(let i=0;i<20&&!frames.length;i++) await new Promise(resolve=>setTimeout(resolve,25));
    assert.deepEqual(frames,[{ids:[25]}]);
    ws.close();
    await closed;
  } finally { await mf.dispose(); }
});
