import { NextRequest } from 'next/server';
import { getUpstashConfig, roomChannel, subscribeRoomEvents } from '@/lib/roomEvents';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = decodeURIComponent(rawCode).trim().toUpperCase();
  const encoder = new TextEncoder();
  const upstash = getUpstashConfig();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const upstreamAbort = new AbortController();
      let unsubLocal: (() => void) | null = null;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        upstreamAbort.abort();
        if (unsubLocal) {
          unsubLocal();
          unsubLocal = null;
        }
        clearInterval(keepalive);
        clearTimeout(recycle);
        try {
          controller.close();
        } catch {
          // Ignore
        }
      };

      safeEnqueue(`event: ready\ndata: ${JSON.stringify({ code })}\n\n`);

      const keepalive = setInterval(() => {
        safeEnqueue(': ping\n\n');
      }, 20_000);

      // Recycle cleanly at 55s before Vercel's 60s maxDuration
      const recycle = setTimeout(() => {
        safeEnqueue('event: recycle\ndata: {}\n\n');
        cleanup();
      }, 55_000);

      req.signal.addEventListener('abort', cleanup);

      if (!upstash) {
        unsubLocal = subscribeRoomEvents(code, (payload) => {
          safeEnqueue(`event: sync\ndata: ${JSON.stringify(payload)}\n\n`);
        });
        return;
      }

      // Cross-instance Upstash REST SSE subscription
      void (async () => {
        try {
          const upstreamRes = await fetch(
            `${upstash.url}/subscribe/${encodeURIComponent(roomChannel(code))}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${upstash.token}`,
                Accept: 'text/event-stream',
              },
              signal: upstreamAbort.signal,
              cache: 'no-store',
            }
          );

          if (!upstreamRes.ok || !upstreamRes.body) {
            cleanup();
            return;
          }

          const reader = upstreamRes.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (!closed) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            let nlIdx = buffer.indexOf('\n');
            while (nlIdx !== -1) {
              const line = buffer.slice(0, nlIdx).replace(/\r$/, '');
              buffer = buffer.slice(nlIdx + 1);

              if (line.startsWith('data: message,')) {
                const firstComma = line.indexOf(',', 6);
                const secondComma =
                  firstComma !== -1 ? line.indexOf(',', firstComma + 1) : -1;
                if (secondComma !== -1) {
                  const payload = line.slice(secondComma + 1);
                  safeEnqueue(`event: sync\ndata: ${payload}\n\n`);
                }
              }

              nlIdx = buffer.indexOf('\n');
            }
          }
        } catch {
          // Upstream aborted or closed
        } finally {
          cleanup();
        }
      })();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Connection: 'keep-alive',
    },
  });
}
