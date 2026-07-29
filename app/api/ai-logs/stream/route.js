import bus from '../../../../lib/eventBus';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ai-logs/stream
 * Same shape as /api/logs/stream but for AI request entries, so the AI
 * Requests dashboard updates live without polling.
 */
export async function GET() {
  const encoder = new TextEncoder();
  let heartbeat;
  let onLog;
  let onClear;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event, data) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send('ready', { ok: true });

      onLog = (entry) => send('ai_log', entry);
      onClear = () => send('ai_cleared', {});

      bus.on('ai_log', onLog);
      bus.on('ai_cleared', onClear);

      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
        } catch (_) {
          /* controller may already be closed */
        }
      }, 20000);
    },
    cancel() {
      clearInterval(heartbeat);
      bus.off('ai_log', onLog);
      bus.off('ai_cleared', onClear);
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    }
  });
}
