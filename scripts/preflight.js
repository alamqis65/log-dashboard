#!/usr/bin/env node
/**
 * preflight.js
 * ---------------------------------------------------------------------------
 * Runs automatically before `npm run dev` and `npm run start` (wired up via
 * the "predev"/"prestart" npm lifecycle hooks in package.json - npm runs any
 * "pre<script>" automatically before "<script>", no extra setup needed).
 *
 * This is a status report, not a gate: it never exits non-zero and never
 * blocks dev/start, even if Postgres is unreachable. The Logs tab (JSONL)
 * works fine with the DB down; only the AI Requests tab needs it.
 * ---------------------------------------------------------------------------
 */

const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

const ok = (msg) => console.log(`${GREEN}✓${RESET} ${msg}`);
const fail = (msg) => console.log(`${RED}✗${RESET} ${msg}`);
const warn = (msg) => console.log(`${YELLOW}!${RESET} ${msg}`);
const info = (msg) => console.log(`${DIM}  ${msg}${RESET}`);

// ---------------------------------------------------------------------------
// Minimal .env loader (mirrors Next's precedence: .env.local wins over .env).
// Written by hand rather than relying on Next internals, since those aren't
// part of Next's public API and can move between versions.
// ---------------------------------------------------------------------------
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value; // real env vars always win
  }
}
loadEnvFile(path.join(ROOT, '.env.local')); // higher priority, loaded first
loadEnvFile(path.join(ROOT, '.env'));

console.log(`\n${DIM}— Signal preflight check —${RESET}\n`);

// ---------------------------------------------------------------------------
// 1. Node version
// ---------------------------------------------------------------------------
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor >= 18) {
  ok(`Node.js ${process.versions.node}`);
} else {
  warn(`Node.js ${process.versions.node} — 18+ is recommended`);
}

// ---------------------------------------------------------------------------
// 2. Required npm dependencies actually installed
// ---------------------------------------------------------------------------
const pkg = require(path.join(ROOT, 'package.json'));
const deps = Object.keys(pkg.dependencies || {});
let missingDeps = [];

for (const dep of deps) {
  try {
    require.resolve(dep, { paths: [ROOT] });
    ok(`dependency "${dep}" installed`);
  } catch (_) {
    fail(`dependency "${dep}" NOT installed`);
    missingDeps.push(dep);
  }
}

// ---------------------------------------------------------------------------
// 3. data/ directory writable (Logs tab / JSONL storage)
// ---------------------------------------------------------------------------
const dataDir = path.join(ROOT, 'data');
try {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.accessSync(dataDir, fs.constants.W_OK);
  ok('data/ directory writable (Logs tab storage)');
} catch (err) {
  fail(`data/ directory not writable: ${err.message}`);
}

// ---------------------------------------------------------------------------
// 4. Postgres connectivity (AI Requests tab) - informational only
// ---------------------------------------------------------------------------
async function checkDatabase() {
  const host = process.env.PGHOST || '192.168.90.10';
  const port = Number(process.env.PGPORT) || 5432;
  const database = process.env.PGDATABASE || 'maiaDB';
  const user = process.env.PGUSER || 'maia';

  info(`connecting to postgres://${user}@${host}:${port}/${database} ...`);

  let Pool;
  try {
    ({ Pool } = require('pg'));
  } catch (_) {
    fail('pg package not installed — AI Requests tab will not work until "npm install" is run');
    return;
  }

  const pool = new Pool({
    host,
    port,
    user,
    password: process.env.PGPASSWORD,
    database,
    connectionTimeoutMillis: 3000
  });

  try {
    await pool.query('SELECT 1');
    ok('Postgres connected — AI Requests tab ready');

    // Purely informational: the table auto-creates on first request either
    // way, so a missing table here is a heads-up, not a failure.
    const tableCheck = await pool.query(`SELECT to_regclass('public.ai_logs') AS exists`);
    if (tableCheck.rows[0].exists) {
      ok('ai_logs table exists');
    } else {
      warn('ai_logs table not created yet — auto-creates on first request to /api/ai-logs');
    }
  } catch (err) {
    fail(`Postgres connection failed: ${err.message}`);
    warn('AI Requests tab will error until the database is reachable — Logs tab is unaffected.');
  } finally {
    await pool.end().catch(() => {});
  }
}

checkDatabase().then(() => {
  console.log('');
  if (missingDeps.length) {
    console.log(`${RED}Missing dependencies: ${missingDeps.join(', ')} — run "npm install" first.${RESET}\n`);
  }
});
