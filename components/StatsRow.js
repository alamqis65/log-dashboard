'use client';

import { LEVELS } from '../lib/levels';

export default function StatsRow({ counts, total }) {
  return (
    <div className="stats-row" aria-label="Log counts by level">
      <div className="stat-pill">
        <span>total</span>
        <b>{total}</b>
      </div>
      {LEVELS.map((l) => (
        <div className="stat-pill" key={l.key}>
          <span className="swatch" style={{ background: l.color }} />
          <span>{l.label.toLowerCase()}</span>
          <b>{counts?.[l.key] || 0}</b>
        </div>
      ))}
    </div>
  );
}
