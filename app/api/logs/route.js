import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { addLog, getLogs, clearLogs } from '../../../lib/storage';
import { normalizeDescription, normalizeLevel, KNOWN_LEVELS } from '../../../lib/normalize';
import bus from '../../../lib/eventBus';

/**
 * POST /api/logs
 * Body: { type: string, title: string, description: string|object, source?: string, meta?: object }
 *
 * This is the single ingestion endpoint every other program hits. Anything
 * that isn't a recognised level falls back to "info" rather than being
 * rejected, so a noisy or slightly malformed caller never gets a hard error.
 */
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return NextResponse.json({ error: 'Body must be valid JSON.' }, { status: 400 });
  }

  const { type, title, description, source, meta } = body || {};

  if (!title || typeof title !== 'string') {
    return NextResponse.json({ error: '"title" is required and must be a string.' }, { status: 400 });
  }

  const entry = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    type: normalizeLevel(type),
    rawType: type ?? null,
    title: title.trim(),
    description: normalizeDescription(description),
    source: source ? String(source).trim() : null,
    meta: meta && typeof meta === 'object' ? meta : null
  };

  addLog(entry);
  bus.emit('log', entry);

  return NextResponse.json({ ok: true, id: entry.id }, { status: 201 });
}

/**
 * GET /api/logs?type=error,warning&q=timeout&source=rag&from=...&to=...&limit=200&offset=0
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);

  const typeParam = searchParams.get('type');
  const types = typeParam ? typeParam.split(',').map((t) => t.trim()).filter(Boolean) : null;

  const result = getLogs({
    types,
    q: searchParams.get('q') || undefined,
    source: searchParams.get('source') || undefined,
    from: searchParams.get('from') || undefined,
    to: searchParams.get('to') || undefined,
    limit: Number(searchParams.get('limit')) || 200,
    offset: Number(searchParams.get('offset')) || 0
  });

  return NextResponse.json({ ...result, knownLevels: KNOWN_LEVELS });
}

/** DELETE /api/logs - clears all stored logs. Used by the "Clear" button. */
export async function DELETE() {
  clearLogs();
  bus.emit('cleared');
  return NextResponse.json({ ok: true });
}
