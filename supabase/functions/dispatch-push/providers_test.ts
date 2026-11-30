import { configuredEnvironments, sendNotification, type Delivery } from './providers.ts';

Deno.test('Google and Apple accept separate credentials, payloads omit private content, and expired tokens are distinguished from retries', async () => {
  const fixture: Delivery = {notification_id: 91, device_id: 1, attempt: 1, token: 'fixture', environment: 'fcm', kind: 'chat'};
  const env = ['FCM_SERVICE_ACCOUNT_JSON','APNS_KEY_ID','APNS_TEAM_ID','APNS_PRIVATE_KEY','APNS_BUNDLE_ID'];
  const original = env.map(key => Deno.env.get(key));
  const realFetch = globalThis.fetch;
  const sent: {url: string, body: Record<string, unknown>}[] = [];
  let googleStatus = 200;
  let appleStatus = 200;
  const assert = (value: unknown, label: string) => { if (!value) throw new Error(label); };
  async function pem(key: CryptoKey) {
    const bytes = new Uint8Array(await crypto.subtle.exportKey('pkcs8',key));
    return '-----BEGIN PRIVATE KEY-----\n' + btoa(String.fromCharCode(...bytes)) + '\n-----END PRIVATE KEY-----';
  }
  try {
    for (const key of env) Deno.env.delete(key);
    assert(configuredEnvironments().length === 0, 'Unconfigured providers must be skipped');
    const rsa = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
    const ec = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    Deno.env.set(env[0], JSON.stringify({private_key:await pem(rsa.privateKey),client_email:'fixture@example.invalid',project_id:'project'}));
    Deno.env.set(env[1],'kid'); Deno.env.set(env[2],'team'); Deno.env.set(env[3],await pem(ec.privateKey)); Deno.env.set(env[4],'com.fixture');
    assert(configuredEnvironments().length === 3, 'Configured Google and both APNs environments');
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') return Response.json({access_token:'test',expires_in:3600});
      sent.push({url,body:JSON.parse(String(init?.body))});
      if (url.includes('googleapis.com')) return Response.json({error:{details:[{errorCode:'UNREGISTERED'}]}},{status:googleStatus});
      return new Response(null,{status:appleStatus});
    };
    assert(await sendNotification(fixture) === 'sent','FCM success');
    assert(JSON.stringify(sent[0].body).includes('You have a new message.'),'Generic lock-screen content');
    const android = (sent[0].body.message as {android:{notification:{channel_id:string}},data:{notification_id:string}});
    assert(android.android.notification.channel_id === 'outing_activity' && android.data.notification_id === '91','Android channel and tap payload');
    googleStatus=404;
    assert(await sendNotification(fixture) === 'expired','Revoked FCM token');
    appleStatus=503;
    assert(await sendNotification({...fixture,environment:'apns-sandbox'}) === 'retry','Transient APNs outage');
    assert(sent[2].url.startsWith('https://api.sandbox.push.apple.com/'),'APNs sandbox routing');
    appleStatus=410;
    assert(await sendNotification({...fixture,environment:'apns'}) === 'expired','Expired production APNs token');
    assert(sent[3].url.startsWith('https://api.push.apple.com/'),'Production APNs routing');
  } finally {
    globalThis.fetch = realFetch;
    env.forEach((name,i) => { if (original[i] === undefined) Deno.env.delete(name); else Deno.env.set(name, original[i]!); });
  }
});
