'use client';

import { useState } from 'react';
import { statusColor } from '../../lib/statuses';

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString(undefined, { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

function fmtMs(n) {
  if (n == null) return '—';
  return n >= 1000 ? `${(n / 1000).toFixed(2)}s` : `${Math.round(n)}ms`;
}

function fmtCost(n) {
  if (n == null) return '—';
  return `$${Number(n).toFixed(Number(n) < 1 ? 4 : 2)}`;
}

const FILE_ICON = { audio: '🎙️', pdf: '📄', image: '🖼️', text: '📝', other: '📎' };

export default function AiLogRow({ log }) {
  const [open, setOpen] = useState(false);
  const color = statusColor(log.status);
  const desc = typeof log.description === 'string' ? JSON.parse(log.description) : log.description || {};

  const copy = (text) => navigator.clipboard?.writeText(text).catch(() => {});

  return (
    <div className="log-row" style={{ '--row-color': color }}>
      <div className="ai-row-head" onClick={() => setOpen((v) => !v)}>
        <span className="log-time">{formatTime(log.timestamp)}</span>
        <span className="log-level" style={{ color }}>
          <span className="swatch" style={{ background: color }} />
          {log.status}
        </span>
        <span className="log-source" title={log.model || ''}>
          {log.model || '—'}
        </span>
        <span className="ai-tokens" title="prompt / completion / total tokens">
          {log.prompt_tokens ?? '–'}/{log.completion_tokens ?? '–'}/<b>{log.total_tokens ?? '–'}</b>
        </span>
        <span className="ai-cost">{fmtCost(log.cost_usd)}</span>
        <span className="ai-latency">{fmtMs(log.latency_ms)}</span>
        <span className="log-title-line">
          <span className="log-title">
            {log.file_path && <span title={log.file_type || 'file'}>{FILE_ICON[log.file_type] || '📎'} </span>}
            {log.title}
          </span>
          {!open && <div className="log-summary">{desc.summary}</div>}
        </span>
        <span className={`chevron${open ? ' open' : ''}`}>▸</span>
      </div>

      {open && (
        <div className="log-row-body">
          <div className="meta-grid">
            <div>
              <span>request_id</span>
              {log.request_id || '—'}
            </div>
            <div>
              <span>source</span>
              {log.source || '—'}
            </div>
            {log.file_path && (
              <div>
                <span>file_path</span>
                {log.file_path}
              </div>
            )}
            <div>
              <span>prompt tokens</span>
              {log.prompt_tokens ?? '—'}
            </div>
            <div>
              <span>completion tokens</span>
              {log.completion_tokens ?? '—'}
            </div>
            <div>
              <span>cost</span>
              {fmtCost(log.cost_usd)}
            </div>
            <div>
              <span>latency</span>
              {fmtMs(log.latency_ms)}
            </div>
          </div>

          <div className="log-row-body-toolbar" style={{ marginTop: 10 }}>
            <button className="icon-btn" onClick={() => copy(desc.pretty || '')} style={{ padding: '4px 10px', fontSize: 11 }}>
              ⧉ Copy description
            </button>
            <button className="icon-btn" onClick={() => copy(JSON.stringify(log, null, 2))} style={{ padding: '4px 10px', fontSize: 11 }}>
              ⧉ Copy full entry
            </button>
          </div>

          <pre className="log-pretty">{desc.pretty || '(empty)'}</pre>

          {log.meta && (
            <div className="meta-grid" style={{ marginTop: 8 }}>
              {Object.entries(typeof log.meta === 'string' ? JSON.parse(log.meta) : log.meta).map(([k, v]) => (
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
