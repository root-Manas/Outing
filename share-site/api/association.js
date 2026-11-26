module.exports = function association(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=300');
  if (req.query.platform === 'android') {
    const fingerprints = (process.env.ANDROID_CERT_SHA256 || '').split(',').map(value => value.trim()).filter(Boolean);
    if (!fingerprints.length || fingerprints.some(value => !/^([a-f0-9]{2}:){31}[a-f0-9]{2}$/i.test(value))) return res.status(503).end();
    return res.json([{ relation: ['delegate_permission/common.handle_all_urls'], target: {
      namespace: 'android_app', package_name: 'com.outing', sha256_cert_fingerprints: fingerprints,
    } }]);
  }
  if (req.query.platform === 'ios' && process.env.APPLE_APP_ID) {
    return res.json({ applinks: { apps: [], details: [{ appID: process.env.APPLE_APP_ID, paths: ['/s/*'] }] } });
  }
  return res.status(503).end();
};
