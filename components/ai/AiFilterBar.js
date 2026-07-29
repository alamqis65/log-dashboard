'use client';

import { STATUSES } from '../../lib/statuses';

const CHART_RANGES = [
  { key: '1h', label: '1h' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
  { key: '30d', label: '30d' }
];

export default function AiFilterBar({
  query,
  onQueryChange,
  activeStatuses,
  onToggleStatus,
  model,
  onModelChange,
  modelOptions,
  chartRange,
  onChartRangeChange,
  isPaused,
  onTogglePause,
  onClear,
  onExport
}) {
  return (
    <div className="filter-bar">
      <input
        className="search-input"
        type="text"
        placeholder="Search title, model, source, request id…"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        aria-label="Search AI requests"
      />

      {STATUSES.map((s) => {
        const active = activeStatuses.has(s.key);
        return (
          <button
            key={s.key}
            className={`level-chip${active ? ' active' : ''}`}
            style={{ '--chip-color': s.color }}
            onClick={() => onToggleStatus(s.key)}
            aria-pressed={active}
          >
            <span className="swatch" style={{ background: s.color }} />
            {s.label}
          </button>
        );
      })}

      <select className="date-input" value={model} onChange={(e) => onModelChange(e.target.value)} aria-label="Filter by model">
        <option value="">All models</option>
        {modelOptions.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>

      <div className="spacer" />

      <div className="toggle-group" role="group" aria-label="Chart range">
        {CHART_RANGES.map((r) => (
          <button key={r.key} className={chartRange === r.key ? 'active' : ''} onClick={() => onChartRangeChange(r.key)}>
            {r.label}
          </button>
        ))}
      </div>

      <button className="icon-btn" onClick={onTogglePause}>
        {isPaused ? '▶ Resume live' : '⏸ Pause live'}
      </button>
      <button className="icon-btn" onClick={onExport}>
        ⭳ Export
      </button>
      <button className="icon-btn danger" onClick={onClear}>
        ✕ Clear all
      </button>
    </div>
  );
}
