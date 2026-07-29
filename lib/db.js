const { Pool } = require('pg');

/**
 * db.js
 * ---------------------------------------------------------------------------
 * Postgres is used only for AI request logs (tokens, cost, latency, model,
 * files). Generic logs still go through lib/storage.js (JSONL) - keeping the
 * two separate means the simple/free-text log stream never depends on a
 * database being reachable.
 *
 * All connection settings come from environment variables (see .env), with
 * the values you provided as defaults so it works out of the box.
 */

const globalForDb = globalThis;

function getPool() {
  if (!globalForDb.__aiLogsPool) {
    globalForDb.__aiLogsPool = new Pool({
      host: process.env.PGHOST || '192.168.90.10',
      port: Number(process.env.PGPORT) || 5432,
      user: process.env.PGUSER || 'maia',
      password: process.env.PGPASSWORD || 'maiaP455w0rd.',
      database: process.env.PGDATABASE || 'maiaDB',
      max: 10,
      idleTimeoutMillis: 30000
    });

    globalForDb.__aiLogsPool.on('error', (err) => {
      // A dropped idle connection shouldn't crash the server.
      console.error('Unexpected Postgres pool error:', err.message);
    });
  }
  return globalForDb.__aiLogsPool;
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS ai_logs (
    id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    type TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    description JSONB,
    source TEXT,
    request_id TEXT,
    model TEXT,
    status TEXT NOT NULL DEFAULT 'success',
    prompt_tokens INTEGER,
    completion_tokens INTEGER,
    total_tokens INTEGER,
    cost_usd NUMERIC(12,6),
    latency_ms INTEGER,
    file_path TEXT,
    file_type TEXT,
    meta JSONB
  );
  CREATE INDEX IF NOT EXISTS ai_logs_created_at_idx ON ai_logs (created_at DESC);
  CREATE INDEX IF NOT EXISTS ai_logs_model_idx ON ai_logs (model);
  CREATE INDEX IF NOT EXISTS ai_logs_status_idx ON ai_logs (status);
  CREATE INDEX IF NOT EXISTS ai_logs_request_id_idx ON ai_logs (request_id);
`;

// Cache the init promise so concurrent requests don't race to CREATE TABLE,
// but clear it on failure so the next request retries instead of being
// stuck with a permanently-rejected promise (e.g. DB was briefly down).
let initPromise = null;

async function ensureSchema() {
  if (!initPromise) {
    initPromise = getPool()
      .query(SCHEMA_SQL)
      .catch((err) => {
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}

async function query(text, params) {
  await ensureSchema();
  return getPool().query(text, params);
}

module.exports = { getPool, ensureSchema, query };
