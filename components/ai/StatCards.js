'use client';

function fmtNumber(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat().format(Math.round(n));
}

function fmtCost(n) {
  if (n == null) return '—';
  return `$${n.toFixed(n < 1 ? 4 : 2)}`;
}

function fmtMs(n) {
  if (n == null) return '—';
  return n >= 1000 ? `${(n / 1000).toFixed(2)}s` : `${Math.round(n)}ms`;
}

function fmtPct(n) {
  if (n == null) return '—';
  return `${(n * 100).toFixed(1)}%`;
}

export default function StatCards({ totals }) {
  const cards = [
    { label: 'Requests', value: fmtNumber(totals?.total_requests), tone: 'neutral' },
    { label: 'Total tokens', value: fmtNumber(totals?.total_tokens), tone: 'neutral' },
    { label: 'Prompt / Completion', value: `${fmtNumber(totals?.prompt_tokens)} / ${fmtNumber(totals?.completion_tokens)}`, tone: 'neutral' },
    { label: 'Total cost', value: fmtCost(totals?.total_cost), tone: 'neutral' },
    { label: 'Avg latency', value: fmtMs(totals?.avg_latency_ms), tone: 'neutral' },
    { label: 'p95 latency', value: fmtMs(totals?.p95_latency_ms), tone: 'neutral' },
    { label: 'Error rate', value: fmtPct(totals?.error_rate), tone: totals?.error_rate > 0.05 ? 'bad' : 'neutral' }
  ];

  return (
    <div className="stat-cards">
      {cards.map((c) => (
        <div className={`stat-card ${c.tone}`} key={c.label}>
          <div className="stat-card-value">{c.value}</div>
          <div className="stat-card-label">{c.label}</div>
        </div>
      ))}
    </div>
  );
}
