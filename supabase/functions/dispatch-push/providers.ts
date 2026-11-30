type Environment = 'fcm' | 'apns' | 'apns-sandbox';
export interface Delivery {
  notification_id: string | number;
  device_id: number;
  attempt: number;
  token: string;
  environment: Environment;
  kind: string;
  event?: string | null;
  actor_label?: string | null;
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

export function pushContent(row: Pick<Delivery, 'notification_id' | 'kind' | 'event' | 'actor_label'>) {
  const id = String(row.notification_id);
  if (!/^[1-9]\d{0,18}$/.test(id)) throw new Error('Invalid notification id');
  const actor = row.actor_label?.trim() || 'Someone';
  let kind = row.kind;
  let title: string;
  let body: string;
  switch (kind) {
    case 'like':
      title = 'Your post got a like';
      body = actor + ' liked your post.';
      break;
    case 'comment':
      title = row.event === 'comment_reply' ? 'A reply to your comment' : 'A new comment';
      body = actor + (row.event === 'comment_reply' ? ' replied to your comment.' : ' commented on your post.');
      break;
    case 'follow':
      title = 'A new follower';
      body = actor + ' started following you.';
      break;
    case 'follow_request':
      title = 'A follow request';
      body = 'Open Outing to review the request.';
      break;
    case 'chat':
      title = 'New message';
      body = 'Open your chat on Outing to reply.';
      break;
    case 'outing_request':
      if (row.event === 'outing_joined') {
        title = 'Someone joined your outing';
        body = 'See who’s going on Outing.';
      } else if (row.event === 'outing_left') {
        title = 'Someone left your outing';
        body = 'Your guest list has been updated.';
      } else if (row.event === 'outing_join_request') {
        title = 'Someone wants to join';
        body = 'Review the request in your outing.';
      } else {
        title = 'Your outing has an update';
        body = 'Open Outing to see the guest list.';
      }
      break;
    case 'outing_approved':
      title = 'You’re on the guest list';
      body = 'Your host approved your request. See the plan on Outing.';
      break;
    case 'outing_declined':
      title = 'An update on your request';
      body = 'Open Outing to see the host’s decision.';
      break;
    default:
      kind = 'system';
      if (row.kind === 'system' && row.event === 'outing_invite') {
        title = 'An outing invitation';
        body = 'Take a look at the plan and decide if you’re in.';
      } else {
        title = 'Outing';
        body = 'You have an update in your inbox.';
      }
  }
  return { notification: { title, body }, data: { notification_id: id, kind } };
}

export async function sendNotification(row: Delivery): Promise<'sent' | 'expired' | 'retry'> {
  const { notification, data } = pushContent(row);
  const id = data.notification_id;
  if (row.environment === 'fcm') {
    const project = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT_JSON')!).project_id;
    const response = await fetch('https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(project) + '/messages:send', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + await accessToken(false), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token: row.token, notification,
        android: { priority: 'high', ttl: '86400s', notification: { channel_id: 'outing_activity', tag: 'outing-' + id } }, data } }),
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
    body: JSON.stringify({ aps: { alert: notification, sound: 'default' }, ...data }),
  });
  return response.ok ? 'sent' : response.status === 410 ? 'expired' : 'retry';
}
