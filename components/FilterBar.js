'use client';

import { LEVELS } from '../lib/levels';

export default function FilterBar({
  query,
  onQueryChange,
  activeLevels,
  onToggleLevel,
  from,
  to,
  onFromChange,
  onToChange,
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
        placeholder="Search title, source, description…"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        aria-label="Search logs"
      />

      {LEVELS.map((l) => {
        const active = activeLevels.has(l.key);
        return (
          <button
            key={l.key}
            className={`level-chip${active ? ' active' : ''}`}
            style={{ '--chip-color': l.color }}
            onClick={() => onToggleLevel(l.key)}
            aria-pressed={active}
          >
            <span className="swatch" style={{ background: l.color }} />
            {l.label}
          </button>
        );
      })}

      <input
        type="datetime-local"
        className="date-input"
        value={from}
        onChange={(e) => onFromChange(e.target.value)}
        aria-label="From date"
      />
      <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>→</span>
      <input
        type="datetime-local"
        className="date-input"
        value={to}
        onChange={(e) => onToChange(e.target.value)}
        aria-label="To date"
      />

      <div className="spacer" />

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
