'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NavTabs from '../../components/NavTabs';
import AiFilterBar from '../../components/ai/AiFilterBar';
import AiLogRow from '../../components/ai/AiLogRow';
import StatCards from '../../components/ai/StatCards';
import { RequestsTokensChart, CostLatencyChart, ModelBreakdownChart, StatusBreakdownChart } from '../../components/ai/Charts';
import PulseBar from '../../components/PulseBar';

export default function AiDashboard() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState(null);
  const [query, setQuery] = useState('');
  const [activeStatuses, setActiveStatuses] = useState(new Set());
  const [model, setModel] = useState('');
  const [chartRange, setChartRange] = useState('24h');
  const [isPaused, setPaused] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [connected, setConnected] = useState(false);
  const [tick, setTick] = useState(0);

  const pendingBuffer = useRef([]);
  const debounceRef = useRef(null);

  const filters = useMemo(() => ({ query, activeStatuses, model }), [query, activeStatuses, model]);

  const fetchLogs = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.query) params.set('q', filters.query);
    if (filters.activeStatuses.size) params.set('status', [...filters.activeStatuses].join(','));
    if (filters.model) params.set('model', filters.model);
    params.set('limit', '300');

    fetch(`/api/ai-logs?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        setLogs(data.items || []);
        setTotal(data.total || 0);
      })
      .catch(() => {});
  }, [filters]);

  const fetchStats = useCallback(() => {
    fetch(`/api/ai-logs/stats?range=${chartRange}`)
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {});
  }, [chartRange]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(fetchLogs, 250);
    return () => clearTimeout(debounceRef.current);
  }, [fetchLogs]);

  useEffect(() => {
    fetchStats();
    const id = setInterval(fetchStats, 30000); // keep charts fresh even if live stream is quiet
    return () => clearInterval(id);
  }, [fetchStats]);

  useEffect(() => {
    const es = new EventSource('/api/ai-logs/stream');

    es.addEventListener('ready', () => setConnected(true));
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.addEventListener('ai_log', (e) => {
      const entry = JSON.parse(e.data);
      setTick((t) => t + 1);
      setTotal((t) => t + 1);
      fetchStats();

      const matches =
        (!filters.activeStatuses.size || filters.activeStatuses.has(entry.status)) &&
        (!filters.model || entry.model === filters.model) &&
        (!filters.query ||
          `${entry.title} ${entry.model || ''} ${entry.source || ''} ${entry.request_id || ''}`
            .toLowerCase()
            .includes(filters.query.toLowerCase()));

      if (!matches) return;

      if (isPaused) {
        pendingBuffer.current.push(entry);
        setPendingCount(pendingBuffer.current.length);
        return;
      }
      setLogs((prev) => [entry, ...prev].slice(0, 500));
    });

    es.addEventListener('ai_cleared', () => {
      setLogs([]);
      setTotal(0);
      pendingBuffer.current = [];
      setPendingCount(0);
      fetchStats();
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

  const toggleStatus = (key) => {
    setActiveStatuses((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const clearAll = () => {
    if (!confirm('Clear all stored AI request logs? This cannot be undone.')) return;
    fetch('/api/ai-logs', { method: 'DELETE' }).then(() => {
      fetchLogs();
      fetchStats();
    });
  };

  const exportLogs = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-logs-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const modelOptions = useMemo(() => {
    const set = new Set(logs.map((l) => l.model).filter(Boolean));
    (stats?.models || []).forEach((m) => m.model !== 'unknown' && set.add(m.model));
    return [...set].sort();
  }, [logs, stats]);

  return (
    <div className="shell">
      <header className="header">
        <div className="brand">
          <span className="brand-dot" />
          SIGNAL
        </div>
        <NavTabs active="ai" />
        <div className="conn-status">
          <span className={`conn-dot ${connected ? 'live' : 'down'}`} />
          {connected ? 'live' : 'reconnecting…'}
        </div>
        <div className="pulse-wrap">
          <PulseBar tick={tick} />
        </div>
      </header>

      <AiFilterBar
        query={query}
        onQueryChange={setQuery}
        activeStatuses={activeStatuses}
        onToggleStatus={toggleStatus}
        model={model}
        onModelChange={setModel}
        modelOptions={modelOptions}
        chartRange={chartRange}
        onChartRangeChange={setChartRange}
        isPaused={isPaused}
        onTogglePause={togglePause}
        onClear={clearAll}
        onExport={exportLogs}
      />

      <div className="ai-body">
        {stats && <StatCards totals={stats.totals} />}

        {stats && (
          <div className="chart-grid">
            <RequestsTokensChart series={stats.series} range={chartRange} />
            <CostLatencyChart series={stats.series} range={chartRange} />
            <ModelBreakdownChart models={stats.models} />
            <StatusBreakdownChart statuses={stats.statuses} />
          </div>
        )}

        <div className="ai-list-header">
          <span>Recent requests</span>
          <span className="ai-list-columns">time · status · model · tokens (p/c/t) · cost · latency</span>
        </div>

        <div className="stream" style={{ padding: '0 0 40px' }}>
          {pendingCount > 0 && (
            <button className="new-banner" onClick={flushPending}>
              ↑ {pendingCount} new request{pendingCount > 1 ? 's' : ''} — click to show
            </button>
          )}

          {logs.length === 0 ? (
            <div className="empty-state">
              <div>No AI requests match the current filters yet.</div>
              <div>
                POST to <code>/api/ai-logs</code> with <code>{'{ title, model, status, prompt_tokens, ... }'}</code> to see entries here.
              </div>
            </div>
          ) : (
            logs.map((log) => <AiLogRow key={log.id} log={log} />)
          )}
        </div>
      </div>

      <div className="footer-note">
        <span>
          Ingest: <code>POST /api/ai-logs</code> · Stats: <code>GET /api/ai-logs/stats</code> · Live: <code>GET /api/ai-logs/stream</code>
        </span>
        <span>{total} total stored</span>
      </div>
    </div>
  );
}
