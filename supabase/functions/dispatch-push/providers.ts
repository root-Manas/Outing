type Environment = 'fcm' | 'apns' | 'apns-sandbox';
export interface Delivery {
  notification_id: number;
  device_id: number;
  attempt: number;
  token: string;
  environment: Environment;
  kind: string;
}

const enc = new TextEncoder();
const base64url = (value: Uint8Array) =>
  btoa(String.fromCharCode(...value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const segment = (value: object) => base64url(enc.encode(JSON.stringify(value)));
async function signJwt(header: object, claims: object, pem: string, apple: boolean) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const algorithm = apple ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('pkcs8', der, algorithm, false, ['sign']);
  const message = segment(header) + '.' + segment(claims);
  const signature = await crypto.subtle.sign(apple ? { name: 'ECDSA', hash: 'SHA-256' } : algorithm, key, enc.encode(message));
  return message + '.' + base64url(new Uint8Array(signature));
}

type ProviderAuth = { token: string; expiresAt: number };
let googleAuth: Promise<ProviderAuth> | undefined;
let appleAuth: Promise<ProviderAuth> | undefined;
async function accessToken(apple: boolean) {
  const now = Math.floor(Date.now() / 1000);
  const existing = apple ? appleAuth : googleAuth;
  if (existing) {
    const cached = await existing;
    if (cached.expiresAt > now + 60) return cached.token;
  }
  const request = (async () => {
    if (apple) {
      const token = await signJwt({ alg: 'ES256', kid: Deno.env.get('APNS_KEY_ID') },
        { iss: Deno.env.get('APNS_TEAM_ID'), iat: now }, Deno.env.get('APNS_PRIVATE_KEY')!, true);
      return { token, expiresAt: now + 3000 };
    }
    const account = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT_JSON')!);
    const url = 'https://oauth2.googleapis.com/token';
    const assertion = await signJwt({ alg: 'RS256', typ: 'JWT' }, {
      iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: url, iat: now, exp: now + 3600,
    }, account.private_key, false);
    const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
    if (!response.ok) throw new Error('FCM authorization failed');
    const data = await response.json();
    return { token: String(data.access_token), expiresAt: now + Number(data.expires_in) };
  })();
  if (apple) appleAuth = request;
  else googleAuth = request;
  try { return (await request).token; }
  catch (error) { if (apple) appleAuth = undefined; else googleAuth = undefined; throw error; }
}

export function configuredEnvironments(): Environment[] {
  const env: Environment[] = [];
  if (Deno.env.get('FCM_SERVICE_ACCOUNT_JSON')) env.push('fcm');
  if (['APNS_PRIVATE_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_BUNDLE_ID'].every(key => Deno.env.get(key))) {
    env.push('apns','apns-sandbox');
  }
  return env;
}

export async function sendNotification(row: Delivery): Promise<'sent' | 'expired' | 'retry'> {
  const id = String(row.notification_id);
  const title = 'Outing';
  const body = row.kind === 'chat' ? 'You have a new message.' : 'You have new activity.';
  if (row.environment === 'fcm') {
    const project = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT_JSON')!).project_id;
    const response = await fetch('https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(project) + '/messages:send', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + await accessToken(false), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token: row.token, notification: { title, body },
        android: { priority: 'high', ttl: '86400s', notification: { channel_id: 'outing_activity', tag: 'outing-' + id } }, data: { notification_id: id } } }),
    });
    if (response.ok) return 'sent';
    const error = await response.json().catch(() => ({}));
    return error.error?.details?.some((detail: {errorCode?: string}) => detail.errorCode === 'UNREGISTERED') ? 'expired' : 'retry';
  }
  const host = row.environment === 'apns-sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  const response = await fetch('https://' + host + '/3/device/' + encodeURIComponent(row.token), {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { authorization: 'bearer ' + await accessToken(true), 'apns-topic': Deno.env.get('APNS_BUNDLE_ID')!,
      'apns-push-type': 'alert', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 86400), 'apns-collapse-id': 'outing-' + id, 'content-type': 'application/json' },
    body: JSON.stringify({ aps: { alert: { title, body }, sound: 'default' }, notification_id: id }),
  });
  return response.ok ? 'sent' : response.status === 410 ? 'expired' : 'retry';
}
