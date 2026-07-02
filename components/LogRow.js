'use client';

import { useState } from 'react';
import { levelColor } from '../lib/levels';

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString(undefined, { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

export default function LogRow({ log }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('pretty'); // 'pretty' | 'raw'
  const color = levelColor(log.type);
  const desc = log.description || {};

  const copy = (text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
  };

  const rawText = typeof desc.raw === 'object' ? JSON.stringify(desc.raw, null, 2) : String(desc.raw ?? '');

  return (
    <div className="log-row" style={{ '--row-color': color }}>
      <div className="log-row-head" onClick={() => setOpen((v) => !v)}>
        <span className="log-time">{formatTime(log.timestamp)}</span>
        <span className={`log-level${log.type === 'critical' ? ' critical' : ''}`}>
          <span className="swatch" />
          {log.type}
        </span>
        <span className="log-source" title={log.source || ''}>
          {log.source || '—'}
        </span>
        <span className="log-title-line">
          <span className="log-title">{log.title}</span>
          {!open && <div className="log-summary">{desc.summary}</div>}
        </span>
        <span className={`chevron${open ? ' open' : ''}`}>▸</span>
      </div>

      {open && (
        <div className="log-row-body">
          <div className="log-row-body-toolbar">
            <div className="toggle-group">
              <button className={view === 'pretty' ? 'active' : ''} onClick={() => setView('pretty')}>
                Normalized
              </button>
              <button className={view === 'raw' ? 'active' : ''} onClick={() => setView('raw')}>
                Raw
              </button>
            </div>
            <button
              className="icon-btn"
              onClick={() => copy(view === 'pretty' ? desc.pretty : rawText)}
              style={{ padding: '4px 10px', fontSize: 11 }}
            >
              ⧉ Copy
            </button>
            <button
              className="icon-btn"
              onClick={() => copy(JSON.stringify(log, null, 2))}
              style={{ padding: '4px 10px', fontSize: 11 }}
            >
              ⧉ Copy full entry
            </button>
          </div>

          <pre className="log-pretty">{view === 'pretty' ? desc.pretty || '(empty)' : rawText || '(empty)'}</pre>

          {log.meta && (
            <div className="meta-grid">
              {Object.entries(log.meta).map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
