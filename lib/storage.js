const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(process.cwd(), 'data');
const LOG_FILE = path.join(DATA_DIR, 'logs.jsonl');
const MAX_IN_MEMORY = 5000;

const globalStore = globalThis;

function ensureReady() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(LOG_FILE)) fs.writeFileSync(LOG_FILE, '');

  if (!globalStore.__logDashboardStore) {
    // Load the most recent MAX_IN_MEMORY lines from disk so a restart of the
    // Node process doesn't wipe the dashboard's history.
    const lines = fs
      .readFileSync(LOG_FILE, 'utf8')
      .split('\n')
      .filter(Boolean);

    const recent = lines.slice(-MAX_IN_MEMORY);
    const entries = [];
    for (const line of recent) {
      try {
        entries.push(JSON.parse(line));
      } catch (_) {
        /* skip corrupt line */
      }
    }
    // newest first in memory
    entries.reverse();
    globalStore.__logDashboardStore = entries;
  }
  return globalStore.__logDashboardStore;
}

function addLog(entry) {
  const store = ensureReady();
  store.unshift(entry);
  if (store.length > MAX_IN_MEMORY) store.length = MAX_IN_MEMORY;

  // Persist for durability; fire-and-forget append is fine for a log firehose.
  fs.appendFile(LOG_FILE, JSON.stringify(entry) + '\n', (err) => {
    if (err) console.error('Failed to persist log entry:', err);
  });

  return entry;
}

function getLogs({ types, q, from, to, source, limit = 200, offset = 0 } = {}) {
  const store = ensureReady();
  let results = store;

  if (types && types.length) {
    const set = new Set(types.map((t) => t.toLowerCase()));
    results = results.filter((l) => set.has(l.type));
  }

  if (source) {
    const s = source.toLowerCase();
    results = results.filter((l) => (l.source || '').toLowerCase().includes(s));
  }

  if (from) {
    const fromTs = new Date(from).getTime();
    if (!Number.isNaN(fromTs)) results = results.filter((l) => l.timestamp >= fromTs);
  }

  if (to) {
    const toTs = new Date(to).getTime();
    if (!Number.isNaN(toTs)) results = results.filter((l) => l.timestamp <= toTs);
  }

  if (q) {
    const needle = q.toLowerCase();
    results = results.filter((l) => {
      return (
        (l.title || '').toLowerCase().includes(needle) ||
        (l.description?.summary || '').toLowerCase().includes(needle) ||
        (l.description?.pretty || '').toLowerCase().includes(needle) ||
        (l.source || '').toLowerCase().includes(needle)
      );
    });
  }

  const total = results.length;
  const page = results.slice(offset, offset + limit);

  return { total, items: page };
}

function clearLogs() {
  const store = ensureReady();
  store.length = 0;
  fs.writeFileSync(LOG_FILE, '');
}

function getStats() {
  const store = ensureReady();
  const counts = {};
  for (const l of store) {
    counts[l.type] = (counts[l.type] || 0) + 1;
  }
  return { total: store.length, counts };
}

module.exports = { addLog, getLogs, clearLogs, getStats };
