import { NextResponse } from 'next/server';
import { query } from '../../../../lib/db';

const RANGES = {
  '1h': { ms: 60 * 60 * 1000, trunc: 'minute' },
  '24h': { ms: 24 * 60 * 60 * 1000, trunc: 'hour' },
  '7d': { ms: 7 * 24 * 60 * 60 * 1000, trunc: 'day' },
  '30d': { ms: 30 * 24 * 60 * 60 * 1000, trunc: 'day' }
};

/**
 * GET /api/ai-logs/stats?range=1h|24h|7d|30d
 *
 * Returns everything the AI Requests dashboard's charts and stat cards need
 * in one round trip: overall totals, a timeseries bucketed to a resolution
 * appropriate for the range, and a per-model breakdown.
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rangeKey = RANGES[searchParams.get('range')] ? searchParams.get('range') : '24h';
  const { ms, trunc } = RANGES[rangeKey];
  const from = new Date(Date.now() - ms);

  try {
    const [totalsResult, seriesResult, modelsResult, statusResult] = await Promise.all([
      query(
        `SELECT
           count(*)::int AS total_requests,
           coalesce(sum(prompt_tokens), 0)::float8 AS prompt_tokens,
           coalesce(sum(completion_tokens), 0)::float8 AS completion_tokens,
           coalesce(sum(total_tokens), 0)::float8 AS total_tokens,
           coalesce(sum(cost_usd), 0)::float AS total_cost,
           coalesce(avg(latency_ms), 0)::float AS avg_latency_ms,
           coalesce(
             percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0
           )::float AS p95_latency_ms,
           sum(CASE WHEN status = 'error' THEN 1 ELSE 0 END)::int AS errors,
           sum(CASE WHEN status = 'timeout' THEN 1 ELSE 0 END)::int AS timeouts
         FROM ai_logs WHERE created_at >= $1`,
        [from]
      ),
      query(
        `SELECT
           date_trunc('${trunc}', created_at) AS bucket,
           count(*)::int AS requests,
           coalesce(sum(prompt_tokens), 0)::float8 AS prompt_tokens,
           coalesce(sum(completion_tokens), 0)::float8 AS completion_tokens,
           coalesce(sum(total_tokens), 0)::float8 AS total_tokens,
           coalesce(sum(cost_usd), 0)::float AS cost_usd,
           coalesce(avg(latency_ms), 0)::float AS avg_latency_ms,
           sum(CASE WHEN status = 'error' THEN 1 ELSE 0 END)::int AS errors
         FROM ai_logs
         WHERE created_at >= $1
         GROUP BY bucket
         ORDER BY bucket`,
        [from]
      ),
      query(
        `SELECT
           coalesce(model, 'unknown') AS model,
           count(*)::int AS requests,
           coalesce(sum(total_tokens), 0)::float8 AS total_tokens,
           coalesce(sum(cost_usd), 0)::float AS cost_usd,
           coalesce(avg(latency_ms), 0)::float AS avg_latency_ms
         FROM ai_logs
         WHERE created_at >= $1
         GROUP BY model
         ORDER BY requests DESC
         LIMIT 10`,
        [from]
      ),
      query(
        `SELECT status, count(*)::int AS count
         FROM ai_logs
         WHERE created_at >= $1
         GROUP BY status`,
        [from]
      )
    ]);

    const totals = totalsResult.rows[0];
    const errorRate = totals.total_requests > 0 ? totals.errors / totals.total_requests : 0;

    return NextResponse.json({
      range: rangeKey,
      totals: { ...totals, error_rate: errorRate },
      series: seriesResult.rows.map((r) => ({ ...r, bucket: new Date(r.bucket).getTime() })),
      models: modelsResult.rows,
      statuses: statusResult.rows
    });
  } catch (err) {
    console.error('Failed to compute ai_logs stats:', err);
    return NextResponse.json({ error: 'Database query failed.', detail: err.message }, { status: 502 });
  }
}
