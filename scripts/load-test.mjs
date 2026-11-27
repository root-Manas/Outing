#!/usr/bin/env node
/**
 * Safe, configurable load-test runner for Outing read/search RPCs.
 *
 * Based on docs/LOAD_TEST_PLAN.md and docs/API_REFERENCE.md.
 * Uses native Node 22+ fetch() and performance.now() with zero npm dependencies.
 *
 * Default mode is --dry-run (prints plan, targets, and concurrency matrix).
 * Pass --execute with required environment variables to run against a target.
 */

import { performance } from 'node:perf_hooks';

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_ITERATIONS_PER_USER = 3;
const DEFAULT_COORDINATES = {
  lat: 18.5204,
  lng: 73.8567,
  radius_m: 10000,
};

/**
 * RPC definitions aligned with docs/LOAD_TEST_PLAN.md and supabase/migrations/.
 */
const RPC_SPECS = [
  {
    name: 'get_bootstrap_state_v1',
    scenario: '1. Cold app start',
    loadShape: '20 concurrent users, 1 request each on start, 3 minute burst',
    concurrency: 20,
    targetP95Ms: 500,
    errorBudgetPct: 1,
    buildPayload: () => ({}),
  },
  {
    name: 'get_feed_v1',
    fallbackName: 'get_feed',
    scenario: '2. Feed and discovery',
    loadShape: '30 concurrent users, repeated refreshes, 3 minute burst',
    concurrency: 30,
    targetP95Ms: 400,
    errorBudgetPct: 1,
    buildPayload: (ctx) => ({
      p_user_id: ctx.userId,
      p_lat: ctx.lat,
      p_lng: ctx.lng,
      p_radius_m: 20000,
    }),
  },
  {
    name: 'get_nearby_outings_v1',
    scenario: '2. Feed and discovery',
    loadShape: '20 concurrent users, location-based refreshes',
    concurrency: 20,
    targetP95Ms: 400,
    errorBudgetPct: 1,
    buildPayload: (ctx) => ({
      lat: ctx.lat,
      lng: ctx.lng,
      radius_m: ctx.radiusM,
    }),
  },
  {
    name: 'get_public_outings_v1',
    scenario: '2. Feed and discovery',
    loadShape: '20 concurrent users, discovery refreshes',
    concurrency: 20,
    targetP95Ms: 400,
    errorBudgetPct: 1,
    buildPayload: () => ({
      p_limit: 200,
    }),
  },
  {
    name: 'search_users_v1',
    scenario: '3. Search and profile lookup',
    loadShape: '25 concurrent users, debounced search bursts',
    concurrency: 25,
    targetP95Ms: 300,
    errorBudgetPct: 1,
    buildPayload: (ctx, iter) => {
      const queries = ['a', 'ma', 'ro', 'sa', 'dev'];
      return {
        p_query: queries[iter % queries.length],
        p_limit: 25,
      };
    },
  },
  {
    name: 'get_user_profile_public_v1',
    scenario: '3. Search and profile lookup',
    loadShape: '30 concurrent users, profile opens',
    concurrency: 30,
    targetP95Ms: 300,
    errorBudgetPct: 1,
    buildPayload: (ctx) => ({
      p_user_id: ctx.userId,
    }),
  },
  {
    name: 'get_post_comments_v1',
    scenario: '5. Comment path',
    loadShape: '20 concurrent users, comment thread opens',
    concurrency: 20,
    targetP95Ms: 400,
    errorBudgetPct: 1,
    buildPayload: (ctx) => ({
      p_post_id: ctx.postId,
      p_limit: 200,
      p_offset: 0,
    }),
  },
];

function printHelp() {
  console.log(`
Outing RPC Load-Test Runner (docs/LOAD_TEST_PLAN.md)

Usage:
  node scripts/load-test.mjs [options]

Options:
  --dry-run                 Print test plan, targets, and concurrency matrix without
                            making any network requests (default if --execute is omitted)
  --execute                 Run the load test against the configured Supabase URL
  --target=<env>            Target environment label: local | staging | prod
  --iterations=<n>          Measured requests per virtual user (default: ${DEFAULT_ITERATIONS_PER_USER})
  --duration=<seconds>      Optional time-boxed duration per RPC instead of fixed iterations
  --concurrency-scale=<f>   Scale concurrency matrix (e.g. 0.5 or 1.0, default: 1.0)
  --timeout-ms=<ms>         Per-request abort timeout in ms (default: ${DEFAULT_TIMEOUT_MS})
  --rpcs=<list>             Comma-separated subset of RPC names to run
  --allow-feed-fallback     Allow PGRST202 fallback from get_feed_v1 to get_feed
  --json                    Print machine-readable JSON summary at the end
  -h, --help                Show this help message

Required Environment Variables for --execute:
  LOAD_TEST_SUPABASE_URL        Target Supabase project URL
  LOAD_TEST_SUPABASE_ANON_KEY   Supabase anon/publishable key
  LOAD_TEST_JWT                 Pre-issued user JWT, OR:
  LOAD_TEST_EMAIL               Test user email (with LOAD_TEST_PASSWORD)
  LOAD_TEST_PASSWORD            Test user password (with LOAD_TEST_EMAIL)

Safety Guardrails:
  - Non-local URLs are refused unless --target=staging OR LOAD_TEST_ALLOW_PROD=true.
  - --target=prod always requires LOAD_TEST_ALLOW_PROD=true.

Optional Environment Variables:
  LOAD_TEST_USER_ID             Override UUID for p_user_id payloads
  LOAD_TEST_POST_ID             Override numeric post ID for get_post_comments_v1 (default: 1)
  LOAD_TEST_LAT / LOAD_TEST_LNG Override coordinates (default: ${DEFAULT_COORDINATES.lat}, ${DEFAULT_COORDINATES.lng})
`.trim());
}

function parseArgs(argv) {
  const opts = {
    execute: false,
    dryRun: true,
    target: '',
    iterations: DEFAULT_ITERATIONS_PER_USER,
    durationSec: 0,
    concurrencyScale: 1,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    rpcs: null,
    allowFeedFallback: false,
    json: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--execute') {
      opts.execute = true;
      opts.dryRun = false;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
      opts.execute = false;
    } else if (arg === '--allow-feed-fallback') {
      opts.allowFeedFallback = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg.startsWith('--target=')) {
      opts.target = arg.slice('--target='.length).trim().toLowerCase();
    } else if (arg.startsWith('--iterations=')) {
      const val = Number(arg.slice('--iterations='.length));
      if (!Number.isFinite(val) || val < 1) {
        throw new Error(`Invalid --iterations value: ${arg}`);
      }
      opts.iterations = Math.floor(val);
    } else if (arg.startsWith('--duration=')) {
      const val = Number(arg.slice('--duration='.length));
      if (!Number.isFinite(val) || val < 1) {
        throw new Error(`Invalid --duration value: ${arg}`);
      }
      opts.durationSec = val;
    } else if (arg.startsWith('--concurrency-scale=')) {
      const val = Number(arg.slice('--concurrency-scale='.length));
      if (!Number.isFinite(val) || val <= 0) {
        throw new Error(`Invalid --concurrency-scale value: ${arg}`);
      }
      opts.concurrencyScale = val;
    } else if (arg.startsWith('--timeout-ms=')) {
      const val = Number(arg.slice('--timeout-ms='.length));
      if (!Number.isFinite(val) || val < 100) {
        throw new Error(`Invalid --timeout-ms value: ${arg}`);
      }
      opts.timeoutMs = Math.floor(val);
    } else if (arg.startsWith('--rpcs=')) {
      opts.rpcs = arg
        .slice('--rpcs='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return opts;
}

function isLocalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host === 'host.docker.internal' ||
    host.endsWith('.local')
  );
}

function isTruthyEnv(value) {
  const v = (value || '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function validateExecuteConfig(opts) {
  const url = (process.env.LOAD_TEST_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.LOAD_TEST_SUPABASE_ANON_KEY || '').trim();
  const jwt = (process.env.LOAD_TEST_JWT || '').trim();
  const email = (process.env.LOAD_TEST_EMAIL || '').trim();
  const password = process.env.LOAD_TEST_PASSWORD || '';
  const allowProd = isTruthyEnv(process.env.LOAD_TEST_ALLOW_PROD);

  const missing = [];
  if (!url) missing.push('LOAD_TEST_SUPABASE_URL');
  if (!anonKey) missing.push('LOAD_TEST_SUPABASE_ANON_KEY');
  if (!jwt && (!email || !password)) {
    missing.push('LOAD_TEST_JWT or (LOAD_TEST_EMAIL and LOAD_TEST_PASSWORD)');
  }
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s) for --execute: ${missing.join(', ')}`);
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(`Invalid LOAD_TEST_SUPABASE_URL: ${url}`);
  }

  const local = isLocalUrl(url);
  if (opts.target === 'prod' && !allowProd) {
    throw new Error('Refusing to run against --target=prod without LOAD_TEST_ALLOW_PROD=true.');
  }
  if (!local && !allowProd && opts.target !== 'staging') {
    throw new Error(
      `Refusing to run against non-local URL (${parsedUrl.host}). ` +
        'Pass --target=staging to confirm a staging target, or set LOAD_TEST_ALLOW_PROD=true.'
    );
  }

  return {
    url,
    anonKey,
    jwt,
    email,
    password,
    isLocal: local,
    host: parsedUrl.host,
  };
}

function decodeJwtSub(token) {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return '';
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    return typeof payload?.sub === 'string' ? payload.sub : '';
  } catch {
    return '';
  }
}

async function authenticate(config, timeoutMs) {
  if (config.jwt) {
    return {
      jwt: config.jwt,
      userId: (process.env.LOAD_TEST_USER_ID || '').trim() || decodeJwtSub(config.jwt),
    };
  }

  const response = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: config.email,
      password: config.password,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Auth failed with HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  const data = await response.json();
  const accessToken = data?.access_token;
  if (!accessToken) {
    throw new Error('Auth response did not contain access_token.');
  }

  const userId =
    (process.env.LOAD_TEST_USER_ID || '').trim() ||
    data?.user?.id ||
    decodeJwtSub(accessToken);

  return { jwt: accessToken, userId };
}

function selectSpecs(opts) {
  let specs = RPC_SPECS;
  if (opts.rpcs && opts.rpcs.length > 0) {
    const wanted = new Set(opts.rpcs);
    specs = RPC_SPECS.filter(
      (s) => wanted.has(s.name) || (s.fallbackName && wanted.has(s.fallbackName))
    );
    if (specs.length === 0) {
      throw new Error(`No matching RPCs found for --rpcs=${opts.rpcs.join(',')}`);
    }
  }
  return specs.map((spec) => ({
    ...spec,
    effectiveConcurrency: Math.max(1, Math.round(spec.concurrency * opts.concurrencyScale)),
  }));
}

function printDryRunPlan(opts, specs) {
  const modeLabel = opts.durationSec > 0
    ? `${opts.durationSec}s duration per RPC`
    : `${opts.iterations} measured iteration(s) per virtual user (+ 1 warm-up pass)`;

  console.log('=== Outing RPC Load Test Plan (DRY RUN — no remote requests will be sent) ===');
  console.log(`Source Plan : docs/LOAD_TEST_PLAN.md`);
  console.log(`Target      : ${opts.target || 'unspecified (dry-run)'}`);
  console.log(`Workload    : ${modeLabel}`);
  console.log(`Scale       : ${opts.concurrencyScale}x`);
  console.log(`Timeout     : ${opts.timeoutMs} ms`);
  console.log('');
  console.log('Concurrency Matrix & Targets:');
  console.log(
    [
      'RPC'.padEnd(28),
      'Conc'.padStart(5),
      'Target p95'.padStart(12),
      'Error Budget'.padStart(14),
      '  Scenario',
    ].join(' ')
  );
  console.log('-'.repeat(92));
  for (const spec of specs) {
    console.log(
      [
        spec.name.padEnd(28),
        String(spec.effectiveConcurrency).padStart(5),
        `<= ${spec.targetP95Ms} ms`.padStart(12),
        `< ${spec.errorBudgetPct}%`.padStart(14),
        `  ${spec.scenario} (${spec.loadShape})`,
      ].join(' ')
    );
  }
  console.log('');
  console.log('Stop Conditions (docs/LOAD_TEST_PLAN.md):');
  console.log('  - p95 above target on any critical RPC');
  console.log('  - Error rate >= 1% (HTTP 5xx, PGRST202, auth failures, or timeouts)');
  console.log('  - Timeouts or connection resets');
  console.log('');
  console.log('To execute against a target environment, pass --execute with required env vars.');
}

async function callRpc(config, jwt, rpcName, payload, timeoutMs) {
  const start = performance.now();
  try {
    const response = await fetch(`${config.url}/rest/v1/rpc/${rpcName}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = performance.now() - start;

    let bodyText = '';
    if (!response.ok) {
      bodyText = await response.text().catch(() => '');
      return {
        ok: false,
        timedOut: false,
        status: response.status,
        elapsedMs,
        errorDetail: `HTTP ${response.status}: ${bodyText.slice(0, 120)}`,
        isPgrst202: bodyText.includes('PGRST202'),
      };
    }

    // Consume response body so socket reuse and timing include payload transfer
    await response.arrayBuffer();
    return {
      ok: true,
      timedOut: false,
      status: response.status,
      elapsedMs,
      errorDetail: null,
      isPgrst202: false,
    };
  } catch (err) {
    const elapsedMs = performance.now() - start;
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      ok: false,
      timedOut: isTimeout,
      status: 0,
      elapsedMs,
      errorDetail: isTimeout ? `Timeout after ${timeoutMs} ms` : String(err?.message || err),
      isPgrst202: false,
    };
  }
}

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(idx, sortedValues.length - 1))];
}

async function runSpec(spec, config, authCtx, opts) {
  const ctx = {
    userId: authCtx.userId,
    postId: Number(process.env.LOAD_TEST_POST_ID || '1'),
    lat: Number(process.env.LOAD_TEST_LAT || String(DEFAULT_COORDINATES.lat)),
    lng: Number(process.env.LOAD_TEST_LNG || String(DEFAULT_COORDINATES.lng)),
    radiusM: DEFAULT_COORDINATES.radius_m,
  };

  // Warm-up pass (1 request, not included in measured stats per LOAD_TEST_PLAN.md)
  let activeRpcName = spec.name;
  const warmupPayload = spec.buildPayload(ctx, 0);
  const warmupRes = await callRpc(config, authCtx.jwt, activeRpcName, warmupPayload, opts.timeoutMs);
  if (!warmupRes.ok && warmupRes.isPgrst202 && opts.allowFeedFallback && spec.fallbackName) {
    activeRpcName = spec.fallbackName;
    await callRpc(config, authCtx.jwt, activeRpcName, warmupPayload, opts.timeoutMs);
  }

  const latencies = [];
  let total = 0;
  let errors = 0;
  let timeouts = 0;
  const sampleErrors = [];

  const deadline = opts.durationSec > 0 ? performance.now() + opts.durationSec * 1000 : 0;

  async function runWorker() {
    let iter = 0;
    while (true) {
      if (opts.durationSec > 0) {
        if (performance.now() >= deadline) break;
      } else if (iter >= opts.iterations) {
        break;
      }

      const payload = spec.buildPayload(ctx, iter);
      const res = await callRpc(config, authCtx.jwt, activeRpcName, payload, opts.timeoutMs);
      total += 1;
      latencies.push(res.elapsedMs);
      if (!res.ok) {
        errors += 1;
        if (res.timedOut) timeouts += 1;
        if (sampleErrors.length < 3) sampleErrors.push(res.errorDetail);
      }
      iter += 1;
    }
  }

  const workers = Array.from({ length: spec.effectiveConcurrency }, () => runWorker());
  await Promise.all(workers);

  const sorted = [...latencies].sort((a, b) => a - b);
  const p50Ms = percentile(sorted, 50);
  const p95Ms = percentile(sorted, 95);
  const maxMs = sorted.length > 0 ? sorted[sorted.length - 1] : 0;
  const errorRatePct = total > 0 ? (errors / total) * 100 : 0;
  const timeoutRatePct = total > 0 ? (timeouts / total) * 100 : 0;

  const passed =
    total > 0 &&
    p95Ms <= spec.targetP95Ms &&
    errorRatePct < spec.errorBudgetPct &&
    timeouts === 0;

  return {
    rpc: activeRpcName,
    concurrency: spec.effectiveConcurrency,
    total,
    errors,
    timeouts,
    p50Ms: Number(p50Ms.toFixed(1)),
    p95Ms: Number(p95Ms.toFixed(1)),
    maxMs: Number(maxMs.toFixed(1)),
    targetP95Ms: spec.targetP95Ms,
    errorRatePct: Number(errorRatePct.toFixed(2)),
    timeoutRatePct: Number(timeoutRatePct.toFixed(2)),
    passed,
    sampleErrors,
  };
}

function printResultsTable(results) {
  console.log('');
  console.log(
    [
      'RPC'.padEnd(28),
      'Reqs'.padStart(6),
      'p50'.padStart(9),
      'p95'.padStart(9),
      'Max'.padStart(9),
      'Target'.padStart(9),
      'Err%'.padStart(7),
      'TO%'.padStart(7),
      '  Status',
    ].join(' ')
  );
  console.log('-'.repeat(104));
  for (const r of results) {
    console.log(
      [
        r.rpc.padEnd(28),
        String(r.total).padStart(6),
        `${r.p50Ms}ms`.padStart(9),
        `${r.p95Ms}ms`.padStart(9),
        `${r.maxMs}ms`.padStart(9),
        `<=${r.targetP95Ms}ms`.padStart(9),
        `${r.errorRatePct}%`.padStart(7),
        `${r.timeoutRatePct}%`.padStart(7),
        `  ${r.passed ? 'PASS' : 'FAIL'}`,
      ].join(' ')
    );
    if (r.sampleErrors.length > 0) {
      for (const err of r.sampleErrors) {
        console.log(`    error sample: ${err}`);
      }
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const specs = selectSpecs(opts);
  if (opts.dryRun) {
    printDryRunPlan(opts, specs);
    return;
  }

  const config = validateExecuteConfig(opts);
  console.log(`Authenticating against ${config.host} (target=${opts.target || (config.isLocal ? 'local' : 'custom')})...`);
  const authCtx = await authenticate(config, opts.timeoutMs);
  if (!authCtx.userId) {
    throw new Error('Could not determine user UUID from auth response or JWT. Set LOAD_TEST_USER_ID.');
  }

  const startedAt = new Date().toISOString();
  const results = [];
  for (const spec of specs) {
    console.log(`Running ${spec.name} (concurrency=${spec.effectiveConcurrency})...`);
    const summary = await runSpec(spec, config, authCtx, opts);
    results.push(summary);
  }

  printResultsTable(results);
  const allPassed = results.every((r) => r.passed);
  console.log('');
  console.log(`Overall: ${allPassed ? 'PASS' : 'FAIL'} (${results.filter((r) => r.passed).length}/${results.length} RPCs passed)`);

  if (opts.json) {
    console.log(JSON.stringify({ startedAt, target: config.host, allPassed, results }, null, 2));
  }

  if (!allPassed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`Load test failed: ${err?.message || err}`);
  process.exit(1);
});
