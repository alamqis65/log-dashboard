import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { query } from '../../../lib/db';
import { normalizeDescription, normalizeLevel, normalizeStatus, deriveFileType } from '../../../lib/normalize';
import bus from '../../../lib/eventBus';

/**
 * POST /api/ai-logs
 * Body:
 * {
 *   type: string,              // debug/info/warning/error/critical (defaults "info")
 *   title: string,              // required
 *   description: string|object, // same normalization as /api/logs
 *   source: string,
 *   request_id: string,         // correlate with your own REQ-xxxx ids
 *   model: string,               // e.g. "gpt-oss:20b", "claude-sonnet-5"
 *   status: string,              // success/error/timeout/pending/cancelled
 *   prompt_tokens: number,
 *   completion_tokens: number,
 *   total_tokens: number,        // auto-computed from prompt+completion if omitted
 *   cost_usd: number,            // pass your own computed cost; no auto-pricing is guessed
 *   latency_ms: number,
 *   file_path: string,           // path the AI service already saved (audio/pdf/etc)
 *   file_type: string,           // optional; auto-derived from file_path extension if omitted
 *   meta: object
 * }
 */
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return NextResponse.json({ error: 'Body must be valid JSON.' }, { status: 400 });
  }

  const {
    type,
    title,
    description,
    source,
    request_id,
    model,
    status,
    prompt_tokens,
    completion_tokens,
    total_tokens,
    cost_usd,
    latency_ms,
    file_path,
    file_type,
    meta
  } = body || {};

  if (!title || typeof title !== 'string') {
    return NextResponse.json({ error: '"title" is required and must be a string.' }, { status: 400 });
  }

  const promptTok = Number.isFinite(prompt_tokens) ? prompt_tokens : null;
  const completionTok = Number.isFinite(completion_tokens) ? completion_tokens : null;
  const totalTok = Number.isFinite(total_tokens)
    ? total_tokens
    : promptTok != null || completionTok != null
    ? (promptTok || 0) + (completionTok || 0)
    : null;

  const entry = {
    id: crypto.randomUUID(),
    created_at: new Date(),
    type: normalizeLevel(type),
    title: title.trim(),
    description: normalizeDescription(description),
    source: source ? String(source).trim() : null,
    request_id: request_id ? String(request_id).trim() : null,
    model: model ? String(model).trim() : null,
    status: normalizeStatus(status),
    prompt_tokens: promptTok,
    completion_tokens: completionTok,
    total_tokens: totalTok,
    cost_usd: Number.isFinite(cost_usd) ? cost_usd : null,
    latency_ms: Number.isFinite(latency_ms) ? latency_ms : null,
    file_path: file_path ? String(file_path).trim() : null,
    file_type: file_type ? String(file_type).trim() : deriveFileType(file_path),
    meta: meta && typeof meta === 'object' ? meta : null
  };

  try {
    await query(
      `INSERT INTO ai_logs (
         id, created_at, type, title, description, source, request_id, model, status,
         prompt_tokens, completion_tokens, total_tokens, cost_usd, latency_ms,
         file_path, file_type, meta
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        entry.id,
        entry.created_at,
        entry.type,
        entry.title,
        JSON.stringify(entry.description),
        entry.source,
        entry.request_id,
        entry.model,
        entry.status,
        entry.prompt_tokens,
        entry.completion_tokens,
        entry.total_tokens,
        entry.cost_usd,
        entry.latency_ms,
        entry.file_path,
        entry.file_type,
        entry.meta ? JSON.stringify(entry.meta) : null
      ]
    );
  } catch (err) {
    console.error('Failed to insert ai_log:', err);
    return NextResponse.json({ error: 'Database write failed.', detail: err.message }, { status: 502 });
  }

  const outbound = { ...entry, timestamp: entry.created_at.getTime() };
  bus.emit('ai_log', outbound);

  return NextResponse.json({ ok: true, id: entry.id }, { status: 201 });
}

/**
 * GET /api/ai-logs?model=...&status=success,error&q=...&from=...&to=...&limit=200&offset=0
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);

  const conditions = [];
  const params = [];

  const addCondition = (sql, value) => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };

  const statusParam = searchParams.get('status');
  if (statusParam) {
    const statuses = statusParam.split(',').map((s) => s.trim()).filter(Boolean);
    if (statuses.length) {
      params.push(statuses);
      conditions.push(`status = ANY($${params.length})`);
    }
  }

  const model = searchParams.get('model');
  if (model) addCondition('model = ?', model);

  const from = searchParams.get('from');
  if (from && !Number.isNaN(new Date(from).getTime())) addCondition('created_at >= ?', new Date(from));

  const to = searchParams.get('to');
  if (to && !Number.isNaN(new Date(to).getTime())) addCondition('created_at <= ?', new Date(to));

  const q = searchParams.get('q');
  if (q) {
    params.push(`%${q}%`);
    conditions.push(
      `(title ILIKE $${params.length} OR source ILIKE $${params.length} OR model ILIKE $${params.length} OR request_id ILIKE $${params.length})`
    );
  }

  const limit = Math.min(Number(searchParams.get('limit')) || 200, 1000);
  const offset = Number(searchParams.get('offset')) || 0;

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const countResult = await query(`SELECT count(*)::int AS total FROM ai_logs ${where}`, params);
    const rowsResult = await query(
      `SELECT * FROM ai_logs ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const items = rowsResult.rows.map((r) => ({
      ...r,
      timestamp: new Date(r.created_at).getTime()
    }));

    return NextResponse.json({ total: countResult.rows[0].total, items });
  } catch (err) {
    console.error('Failed to query ai_logs:', err);
    return NextResponse.json({ error: 'Database query failed.', detail: err.message }, { status: 502 });
  }
}

/** DELETE /api/ai-logs - clears all stored AI request logs. */
export async function DELETE() {
  try {
    await query('TRUNCATE ai_logs');
  } catch (err) {
    return NextResponse.json({ error: 'Database write failed.', detail: err.message }, { status: 502 });
  }
  bus.emit('ai_cleared');
  return NextResponse.json({ ok: true });
}
