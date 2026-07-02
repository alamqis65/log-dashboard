import bus from '../../../../lib/eventBus';

export const dynamic = 'force-dynamic';

/**
 * GET /api/logs/stream
 * Server-Sent Events stream. The dashboard opens one of these and receives
 * every newly ingested log entry the instant it arrives, plus a periodic
 * heartbeat so proxies/load balancers don't time the connection out.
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

      onLog = (entry) => send('log', entry);
      onClear = () => send('cleared', {});

      bus.on('log', onLog);
      bus.on('cleared', onClear);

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
      bus.off('log', onLog);
      bus.off('cleared', onClear);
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
