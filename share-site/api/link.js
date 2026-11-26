// Public link crawlers receive branded metadata only. Data is loaded after native sign-in.
const previews = {
  post: ['A post on Outing', 'Sign in to read the shared post and join the conversation.', 'A post for you.'],
  outing: ['An outing to explore', 'Sign in to see the shared outing and its details.', 'See the plan.'],
  group: ['A group on Outing', 'Sign in to view the shared group on Outing.', 'Meet the group.'],
  profile: ['An Outing member', 'Sign in to view the shared member profile.', 'Meet an Outing member.'],
  invite: ['An invitation to Outing', 'Open Outing to find local plans and meet people nearby.', 'You’re invited.'],
};
module.exports = function link(req, res) {
  const { kind, id } = req.query;
  const host = process.env.SHARE_HOST || 'getouting.vercel.app';
  if (!host || !/^[a-z0-9.-]+$/i.test(host)) return res.status(503).end();
  if (typeof kind !== 'string' || !Object.hasOwn(previews, kind)) return res.status(404).end();
  const valid = kind === 'invite' ? id === undefined : typeof id === 'string' && (kind === 'profile'
    ? /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) : /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)));
  if (!valid) return res.status(404).end();
  const path = kind + (id ? '/' + id : '');
  const [title, description, imageAlt] = previews[kind];
  const origin = 'https://' + host;
  const canonical = origin + '/s/' + path;
  const image = origin + '/previews/' + kind + '.png';
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${canonical}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}"><meta property="og:type" content="website"><meta property="og:site_name" content="Outing">
<meta property="og:image" content="${image}"><meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Outing. ${imageAlt}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="Outing. ${imageAlt}">
<link rel="icon" href="/outing-icon.png"><link rel="stylesheet" href="/home.css">
</head><body><main class="shared"><img src="/outing-icon.png" width="76" height="76" alt="Outing"><h1>${title}</h1><p>${description}</p><div class="actions"><a class="primary" href="outing://share/${path}">Open Outing</a><a class="text-link" href="/">Get Outing for Android</a></div></main></body></html>`);
};
