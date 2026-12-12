type Listener = (payload: { type: 'STATE' | 'INBOX'; version: number }) => void;

declare global {
  var __ctrlAltChillEventBus: Map<string, Set<Listener>> | undefined;
}

export function roomChannel(code: string): string {
  return `ctrlaltchill:events:${code.trim().toUpperCase()}`;
}

export function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

function getBus(): Map<string, Set<Listener>> {
  if (!globalThis.__ctrlAltChillEventBus) {
    globalThis.__ctrlAltChillEventBus = new Map<string, Set<Listener>>();
  }
  return globalThis.__ctrlAltChillEventBus;
}

export function subscribeRoomEvents(code: string, listener: Listener): () => void {
  const normalized = code.trim().toUpperCase();
  const bus = getBus();
  let set = bus.get(normalized);
  if (!set) {
    set = new Set<Listener>();
    bus.set(normalized, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      bus.delete(normalized);
    }
  };
}

export async function emitRoomEvent(
  code: string,
  version: number,
  type: 'STATE' | 'INBOX' = 'STATE'
): Promise<void> {
  const normalized = code.trim().toUpperCase();
  const payload = { type, version };

  const set = getBus().get(normalized);
  if (set) {
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // Ignore listener errors
      }
    });
  }

  const upstash = getUpstashConfig();
  if (upstash) {
    await fetch(upstash.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['PUBLISH', roomChannel(normalized), JSON.stringify(payload)]),
      cache: 'no-store',
    }).catch(() => {});
  }
}
