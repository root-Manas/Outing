/* global AbortSignal */
const repository = 'https://github.com/root-Manas/cinder-4821';
const endpoint = 'https://api.github.com/repos/root-Manas/cinder-4821/releases/latest';

module.exports = async function download(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }

  let destination = repository + '/releases';
  let version;
  try {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'cinder-4821-downloads' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    const response = await fetch(endpoint, {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      const release = await response.json();
      const match = /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(release.tag_name);
      if (match && !release.draft && !release.prerelease) {
        const name = match[1] === '1.0.3' ? 'cinder-1.0.3.apk' : 'cinder-4821-' + match[1] + '.apk';
        if (release.assets?.some(asset => asset.name === name && asset.state === 'uploaded' && asset.size > 0)) {
          version = match[1];
          destination = repository + '/releases/download/' + match[0] + '/' + name;
        }
      }
    }
  } catch {
    // Visitors can still choose a release when GitHub's metadata API is unavailable.
  }
  const cache = destination.endsWith('.apk') ? 's-maxage=60, stale-while-revalidate=300' : 's-maxage=10';
  res.setHeader('Vercel-CDN-Cache-Control', cache);
  res.setHeader('Cache-Control', 'no-store');
  if (req.query?.format === 'version') {
    return res.status(200).json({ version: version || null });
  }
  return res.redirect(302, destination);
};
