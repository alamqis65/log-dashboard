'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NavTabs from '../components/NavTabs';
import FilterBar from '../components/FilterBar';
import StatsRow from '../components/StatsRow';
import LogRow from '../components/LogRow';
import PulseBar from '../components/PulseBar';
import { LEVELS } from '../lib/levels';

const ALL_LEVEL_KEYS = LEVELS.map((l) => l.key);

function toISO(localDatetimeValue) {
  if (!localDatetimeValue) return '';
  const d = new Date(localDatetimeValue);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function matchesClientFilter(log, { query, activeLevels, from, to }) {
  if (activeLevels.size && !activeLevels.has(log.type)) return false;
  if (from) {
    const fromTs = new Date(from).getTime();
    if (!Number.isNaN(fromTs) && log.timestamp < fromTs) return false;
  }
  if (to) {
    const toTs = new Date(to).getTime();
    if (!Number.isNaN(toTs) && log.timestamp > toTs) return false;
  }
  if (query) {
    const needle = query.toLowerCase();
    const haystack = `${log.title} ${log.source || ''} ${log.description?.summary || ''} ${
      log.description?.pretty || ''
    }`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

export default function Dashboard() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [query, setQuery] = useState('');
  const [activeLevels, setActiveLevels] = useState(new Set());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [isPaused, setPaused] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [connected, setConnected] = useState(false);
  const [tick, setTick] = useState(0);

  const pendingBuffer = useRef([]);
  const debounceRef = useRef(null);

  const filters = useMemo(
    () => ({ query, activeLevels, from: toISO(from), to: toISO(to) }),
    [query, activeLevels, from, to]
  );

  const fetchLogs = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.query) params.set('q', filters.query);
    if (filters.activeLevels.size) params.set('type', [...filters.activeLevels].join(','));
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    params.set('limit', '300');

    fetch(`/api/logs?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        setLogs(data.items || []);
        setTotal(data.total || 0);
      })
      .catch(() => {});
  }, [filters]);

  // Debounced refetch whenever filters change.
  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(fetchLogs, 250);
    return () => clearTimeout(debounceRef.current);
  }, [fetchLogs]);

  // Recompute level counts from the currently loaded window whenever it changes.
  useEffect(() => {
    const c = {};
    for (const l of logs) c[l.type] = (c[l.type] || 0) + 1;
    setCounts(c);
  }, [logs]);

  // Live stream.
  useEffect(() => {
    const es = new EventSource('/api/logs/stream');

    es.addEventListener('ready', () => setConnected(true));
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.addEventListener('log', (e) => {
      const entry = JSON.parse(e.data);
      setTick((t) => t + 1);
      setTotal((t) => t + 1);

      if (!matchesClientFilter(entry, filters)) return;

      if (isPaused) {
        pendingBuffer.current.push(entry);
        setPendingCount(pendingBuffer.current.length);
        return;
      }
      setLogs((prev) => [entry, ...prev].slice(0, 500));
    });

    es.addEventListener('cleared', () => {
      setLogs([]);
      setTotal(0);
      pendingBuffer.current = [];
      setPendingCount(0);
    });

    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, isPaused]);

  const flushPending = () => {
    setLogs((prev) => [...pendingBuffer.current, ...prev].slice(0, 500));
    pendingBuffer.current = [];
    setPendingCount(0);
  };

  const togglePause = () => {
    setPaused((p) => {
      if (p) flushPending();
      return !p;
    });
  };

  const toggleLevel = (key) => {
    setActiveLevels((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const clearAll = () => {
    if (!confirm('Clear all stored logs? This cannot be undone.')) return;
    fetch('/api/logs', { method: 'DELETE' }).then(fetchLogs);
  };

  const exportLogs = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="shell">
      <header className="header">
        <div className="brand">
          <span className="brand-dot" />
          SIGNAL
        </div>
        <NavTabs active="logs" />
        <div className="conn-status">
          <span className={`conn-dot ${connected ? 'live' : 'down'}`} />
          {connected ? 'live' : 'reconnecting…'}
        </div>
        <div className="pulse-wrap">
          <PulseBar tick={tick} />
        </div>
        <StatsRow counts={counts} total={total} />
      </header>

      <FilterBar
        query={query}
        onQueryChange={setQuery}
        activeLevels={activeLevels}
        onToggleLevel={toggleLevel}
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
        isPaused={isPaused}
        onTogglePause={togglePause}
        onClear={clearAll}
        onExport={exportLogs}
      />

      <div className="stream">
        {pendingCount > 0 && (
          <button className="new-banner" onClick={flushPending}>
            ↑ {pendingCount} new log{pendingCount > 1 ? 's' : ''} — click to show
          </button>
        )}

        {logs.length === 0 ? (
          <div className="empty-state">
            <div>No logs match the current filters yet.</div>
            <div>
              POST to <code>/api/logs</code> with <code>{'{ type, title, description }'}</code> to see entries here.
            </div>
          </div>
        ) : (
          logs.map((log) => <LogRow key={log.id} log={log} />)
        )}
      </div>

      <div className="footer-note">
        <span>
          Ingest: <code>POST /api/logs</code> · Query: <code>GET /api/logs</code> · Live: <code>GET /api/logs/stream</code>
        </span>
        <span>{total} total stored</span>
      </div>
    </div>
  );
}
