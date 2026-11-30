module.exports = function opsConfig(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).end();
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_ANON_KEY || '';
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!publicKey && key.split('.').length === 3) {
    try {
      publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon';
    } catch {
      publicKey = false;
    }
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !publicKey) {
    return res.status(503).json({ error: 'Staff access is not configured.' });
  }
  return res.status(200).json({ url, key });
};

