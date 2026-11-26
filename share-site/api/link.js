// Public link crawlers receive branded metadata only. Data is loaded after native sign-in.
const titles = { post: 'A post', outing: 'An outing', group: 'A group', profile: 'A profile', invite: 'An invitation' };
module.exports = function link(req, res) {
  const { kind, id } = req.query;
  const host = process.env.SHARE_HOST || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host || !/^[a-z0-9.-]+$/i.test(host)) return res.status(503).end();
  if (typeof kind !== 'string' || !Object.hasOwn(titles, kind)) return res.status(404).end();
  const valid = kind === 'invite' ? id === undefined : typeof id === 'string' && (kind === 'profile'
    ? /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) : /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)));
  if (!valid) return res.status(404).end();
  const path = kind + (id ? '/' + id : '');
  const title = titles[kind] + ' on Outing';
  const description = 'Open Outing and sign in to continue.';
  const origin = 'https://' + host;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title><meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${origin}/s/${path}"><meta property="og:type" content="website">
<meta property="og:image" content="${origin}/outing.png"><meta name="twitter:card" content="summary">
<link rel="icon" href="/outing-icon.png"><link rel="stylesheet" href="/home.css">
</head><body><main class="shared"><img src="/outing-icon.png" width="76" height="76" alt="Outing"><h1>${title}</h1><p>${description}</p><div class="actions"><a class="primary" href="outing://share/${path}">Open Outing</a><a class="text-link" href="/">Get Outing for Android</a></div></main></body></html>`);
};
