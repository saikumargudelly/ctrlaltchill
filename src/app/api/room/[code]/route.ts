import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export interface InboxItem {
  id: string;
  senderId: string;
  payload: unknown;
  ts: number;
}

export interface RoomRecord {
  hostId: string;
  version: number;
  updatedAt: number;
  state: Record<string, unknown> | null;
  inbox: InboxItem[];
}

declare global {
  var __ctrlAltChillRooms: Map<string, RoomRecord> | undefined;
}

function getMemoryStore(): Map<string, RoomRecord> {
  if (!globalThis.__ctrlAltChillRooms) {
    globalThis.__ctrlAltChillRooms = new Map<string, RoomRecord>();
  }
  return globalThis.__ctrlAltChillRooms;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function getRoom(code: string): Promise<RoomRecord | null> {
  const key = `ctrlaltchill:room:${code}`;
  const redis = getRedisConfig();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { result?: string | null };
        if (typeof data.result === 'string' && data.result.length > 0) {
          return JSON.parse(data.result) as RoomRecord;
        }
        return null;
      }
    } catch {
      // Fall back to memory store on transient Redis error
    }
  }
  return getMemoryStore().get(code) ?? null;
}

async function saveRoom(code: string, record: RoomRecord): Promise<void> {
  const key = `ctrlaltchill:room:${code}`;
  const redis = getRedisConfig();
  if (redis) {
    try {
      const res = await fetch(redis.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['SETEX', key, 7200, JSON.stringify(record)]),
        cache: 'no-store',
      });
      if (res.ok) return;
    } catch {
      // Fall back to memory store
    }
  }
  getMemoryStore().set(code, record);
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = decodeURIComponent(rawCode).trim().toUpperCase();
  const record = await getRoom(code);

  return NextResponse.json({
    exists: Boolean(record),
    version: record?.version ?? 0,
    state: record?.state ?? null,
    inbox: record?.inbox ?? [],
    hostAlive: record ? Date.now() - record.updatedAt < 15000 : false,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = decodeURIComponent(rawCode).trim().toUpperCase();

  let body: {
    action?: string;
    hostId?: string;
    state?: Record<string, unknown>;
    senderId?: string;
    payload?: unknown;
    newHostId?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 });
  }

  if (body.action === 'CREATE_OR_SYNC_HOST') {
    const existing = await getRoom(code);
    const version = (existing?.version ?? 0) + 1;
    const record: RoomRecord = {
      hostId: body.hostId ?? existing?.hostId ?? `host-${code}`,
      version,
      updatedAt: Date.now(),
      state: body.state ?? existing?.state ?? null,
      inbox: existing?.inbox ?? [],
    };
    await saveRoom(code, record);
    return NextResponse.json({ ok: true, version, inbox: record.inbox });
  }

  if (body.action === 'GUEST_ACTION') {
    const existing = await getRoom(code);
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'ROOM_NOT_FOUND' },
        { status: 404 }
      );
    }
    const item: InboxItem = {
      id: crypto.randomUUID(),
      senderId: body.senderId ?? 'guest',
      payload: body.payload,
      ts: Date.now(),
    };
    const nextRecord: RoomRecord = {
      ...existing,
      inbox: [...existing.inbox, item].slice(-40),
    };
    await saveRoom(code, nextRecord);
    return NextResponse.json({
      ok: true,
      version: nextRecord.version,
      state: nextRecord.state,
    });
  }

  if (body.action === 'CLAIM_HOST') {
    const existing = await getRoom(code);
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'ROOM_NOT_FOUND' },
        { status: 404 }
      );
    }
    const newHostId = body.newHostId ?? `host-${code}`;
    const nextState = existing.state
      ? { ...existing.state, hostId: newHostId }
      : existing.state;
    const nextRecord: RoomRecord = {
      ...existing,
      hostId: newHostId,
      version: existing.version + 1,
      updatedAt: Date.now(),
      state: nextState,
    };
    await saveRoom(code, nextRecord);
    return NextResponse.json({ ok: true, state: nextRecord.state });
  }

  return NextResponse.json({ ok: false, error: 'UNKNOWN_ACTION' }, { status: 400 });
}
