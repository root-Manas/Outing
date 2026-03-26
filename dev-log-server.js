/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { URL } = require('url');

const PORT = process.env.PORT ? Number(process.env.PORT) : 4444;
const MAX_FILE_BYTES = Math.max(1, Number(process.env.MAX_FILE_MB || 5)) * 1024 * 1024;
const LOG_DIR = path.join(__dirname, 'dev-logs');

const ANSI = {
  reset: '\x1b[0m',
  gray: '\x1b[90m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

function paint(color, text) {
  return `${ANSI[color] || ''}${text}${ANSI.reset}`;
}

function log(type, text, color = 'cyan') {
  const ts = new Date().toISOString().replace('T', ' ').replace('Z', '');
  console.log(`${paint('gray', ts)} ${paint(color, type)} ${text}`);
}

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

function safeSessionId(input) {
  const raw = String(input || 'unknown');
  return raw.replace(/[^\w.-]/g, '_').slice(0, 80) || 'unknown';
}

function sessionFile(session) {
  return path.join(LOG_DIR, `session-${safeSessionId(session)}.jsonl`);
}

function rotateIfLarge(file) {
  if (!fs.existsSync(file)) return;
  const stat = fs.statSync(file);
  if (stat.size < MAX_FILE_BYTES) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const rotated = file.replace(/\.jsonl$/i, `-${stamp}.jsonl`);
  fs.renameSync(file, rotated);
  log('🧹 rotate', `archived ${path.basename(rotated)}`, 'yellow');
}

function writePayload(payload, req) {
  const session = safeSessionId(payload?.session);
  const file = sessionFile(session);
  rotateIfLarge(file);
  const entries = Array.isArray(payload?.entries) ? payload.entries : [payload];
  const ip = req.socket?.remoteAddress || 'unknown-ip';
  const ua = req.headers['user-agent'] || 'unknown-ua';
  const now = new Date().toISOString();
  const lines =
    entries
      .map((entry) =>
        JSON.stringify({
          receivedAt: now,
          session,
          ip,
          ua,
          ...entry,
        }),
      )
      .join('\n') + '\n';
  fs.appendFileSync(file, lines, 'utf8');
  return { file, count: entries.length, session };
}

function sendJson(res, status, value) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value, null, 2));
}

function listSessions() {
  const files = fs
    .readdirSync(LOG_DIR)
    .filter((name) => name.startsWith('session-') && name.endsWith('.jsonl'))
    .map((name) => {
      const full = path.join(LOG_DIR, name);
      const stat = fs.statSync(full);
      return {
        session: name.replace(/^session-/, '').replace(/\.jsonl$/, ''),
        file: name,
        bytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return files;
}

function readTailLines(file, lines = 80) {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  return text.split('\n').filter(Boolean).slice(-Math.max(1, Math.min(500, lines)));
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += String(chunk);
      if (body.length > 5 * 1024 * 1024) {
        req.socket.destroy();
      }
    });
    req.on('end', () => resolve(body));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { ok: true, ts: new Date().toISOString() });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/sessions') {
    sendJson(res, 200, { sessions: listSessions() });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/tail') {
    const session = safeSessionId(url.searchParams.get('session'));
    const lines = Number(url.searchParams.get('lines') || 80);
    const file = sessionFile(session);
    const tail = readTailLines(file, lines);
    sendJson(res, 200, { session, lines: tail.length, entries: tail.map((line) => safeJsonParse(line)).filter(Boolean) });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/') {
    sendJson(res, 200, {
      name: 'outing-dev-log-server',
      version: 2,
      endpoints: ['POST /__devlog', 'POST /', 'GET /health', 'GET /sessions', 'GET /tail?session=<id>&lines=80'],
      logDir: LOG_DIR,
      maxFileMB: MAX_FILE_BYTES / (1024 * 1024),
    });
    return;
  }

  if (req.method === 'POST' && (url.pathname === '/__devlog' || url.pathname === '/')) {
    const body = await readBody(req);
    const payload = safeJsonParse(body);
    if (!payload) {
      sendJson(res, 400, { ok: false, error: 'invalid_json' });
      log('❌ invalid', `bad JSON payload from ${req.socket?.remoteAddress || 'unknown'}`, 'red');
      return;
    }
    const result = writePayload(payload, req);
    sendJson(res, 200, { ok: true, session: result.session, count: result.count });
    log('📝 write', `${result.count} entr${result.count === 1 ? 'y' : 'ies'} -> ${path.basename(result.file)}`, 'green');
    return;
  }

  sendJson(res, 404, { ok: false, error: 'not_found' });
});

server.listen(PORT, () => {
  console.log('');
  log('🚀 start', `Outing Dev Log Server running on ${paint('blue', `http://localhost:${PORT}`)}`, 'cyan');
  log('📁 logs', `writing to ${paint('magenta', LOG_DIR)}`, 'magenta');
  log('🩺 health', `check ${paint('blue', `http://localhost:${PORT}/health`)}`, 'blue');
  console.log('');
});
