'use client';

import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  BarChart,
  PieChart,
  Pie,
  Cell,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { statusColorHex } from '../../lib/statuses';

const AXIS_COLOR = '#57617a';
const GRID_COLOR = '#1a202d';

function bucketLabel(ts, range) {
  const d = new Date(ts);
  if (range === '1h' || range === '24h') {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const tooltipStyle = {
  background: '#171c28',
  border: '1px solid #232a3a',
  borderRadius: 8,
  fontSize: 12,
  fontFamily: 'JetBrains Mono, monospace'
};

export function RequestsTokensChart({ series, range }) {
  const data = series.map((s) => ({ ...s, label: bucketLabel(s.bucket, range) }));
  return (
    <div className="chart-card">
      <div className="chart-title">Requests & tokens over time</div>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} vertical={false} />
          <XAxis dataKey="label" stroke={AXIS_COLOR} fontSize={11} tickLine={false} />
          <YAxis yAxisId="left" stroke={AXIS_COLOR} fontSize={11} tickLine={false} axisLine={false} />
          <YAxis yAxisId="right" orientation="right" stroke={AXIS_COLOR} fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#e7ebf3' }} />
          <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} />
          <Bar yAxisId="left" dataKey="requests" name="requests" fill="#4da3ff" radius={[3, 3, 0, 0]} maxBarSize={28} />
          <Line yAxisId="right" type="monotone" dataKey="total_tokens" name="tokens" stroke="#ffb300" strokeWidth={2} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CostLatencyChart({ series, range }) {
  const data = series.map((s) => ({ ...s, label: bucketLabel(s.bucket, range) }));
  return (
    <div className="chart-card">
      <div className="chart-title">Cost & avg latency over time</div>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} vertical={false} />
          <XAxis dataKey="label" stroke={AXIS_COLOR} fontSize={11} tickLine={false} />
          <YAxis yAxisId="left" stroke={AXIS_COLOR} fontSize={11} tickLine={false} axisLine={false} />
          <YAxis yAxisId="right" orientation="right" stroke={AXIS_COLOR} fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#e7ebf3' }} />
          <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} />
          <Bar yAxisId="left" dataKey="cost_usd" name="cost ($)" fill="#34d399" radius={[3, 3, 0, 0]} maxBarSize={28} />
          <Line yAxisId="right" type="monotone" dataKey="avg_latency_ms" name="avg latency (ms)" stroke="#ff5c5c" strokeWidth={2} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ModelBreakdownChart({ models }) {
  return (
    <div className="chart-card">
      <div className="chart-title">Requests by model</div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={models} layout="vertical" margin={{ top: 8, right: 20, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={GRID_COLOR} horizontal={false} />
          <XAxis type="number" stroke={AXIS_COLOR} fontSize={11} tickLine={false} />
          <YAxis type="category" dataKey="model" stroke={AXIS_COLOR} fontSize={11} width={110} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#e7ebf3' }} />
          <Bar dataKey="requests" name="requests" fill="#ffb300" radius={[0, 3, 3, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusBreakdownChart({ statuses }) {
  const data = statuses.map((s) => ({ ...s, color: statusColorHex(s.status) }));
  return (
    <div className="chart-card">
      <div className="chart-title">Status breakdown</div>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie data={data} dataKey="count" nameKey="status" innerRadius={45} outerRadius={80} paddingAngle={2}>
            {data.map((d) => (
              <Cell key={d.status} fill={d.color} stroke="#0b0e14" strokeWidth={2} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: '#e7ebf3' }} />
          <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
