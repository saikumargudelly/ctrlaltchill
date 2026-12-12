import { NextRequest, NextResponse, after } from 'next/server';
import { emitRoomEvent, getUpstashConfig } from '@/lib/roomEvents';

export const dynamic = 'force-dynamic';

const ROOM_TTL_SECONDS = 1800;
const STALE_PLAYER_MS = 35_000;
const PRESENCE_THROTTLE_MS = 15_000;
const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

export interface InboxItem {
  id: string;
  senderId: string;
  payload: unknown;
  ts: number;
}

export interface RoomMeta {
  version: number;
  hostId: string;
  hostAliveAt: number;
  inboxSeq: number;
  removedPlayerIds: string[];
  kickedPlayerIds: string[];
  lastSweepAt: number;
  updatedAt: number;
}

interface MemoryRoomEntry {
  meta: RoomMeta;
  state: Record<string, unknown> | null;
  inbox: InboxItem[];
  seen: Record<string, number>;
}

type PlayerEntry = {
  id?: string;
  name?: string;
  isBot?: boolean;
  joinedAt?: number;
  [key: string]: unknown;
};
type PlayerMap = Record<string, PlayerEntry>;

declare global {
  var __ctrlAltChillRoomsV2: Map<string, MemoryRoomEntry> | undefined;
}

function getMemoryStore(): Map<string, MemoryRoomEntry> {
  if (!globalThis.__ctrlAltChillRoomsV2) {
    globalThis.__ctrlAltChillRoomsV2 = new Map<string, MemoryRoomEntry>();
  }
  return globalThis.__ctrlAltChillRoomsV2;
}

const roomKey = (code: string) => `ctrlaltchill:room:${code}`;
const inboxKey = (code: string) => `ctrlaltchill:room:${code}:inbox`;
const seenKey = (code: string) => `ctrlaltchill:room:${code}:seen`;

function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE_HEADERS });
}

function capStatePayloads(state: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!state) return null;
  if (Array.isArray(state.chatMessages) && state.chatMessages.length > 50) {
    return {
      ...state,
      chatMessages: state.chatMessages.slice(-50),
    };
  }
  return state;
}

function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function redisCmd<T = unknown>(args: (string | number)[]): Promise<T | null> {
  const upstash = getUpstashConfig();
  if (!upstash) return null;
  try {
    const res = await fetch(upstash.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as {
      result?: T;
      error?: string;
    } | null;
    if (data?.error && data.error.includes('WRONGTYPE') && typeof args[1] === 'string') {
      await fetch(upstash.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${upstash.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['DEL', args[1]]),
        cache: 'no-store',
      }).catch(() => {});
      return null;
    }
    if (!res.ok) return null;
    return data?.result ?? null;
  } catch {
    return null;
  }
}

async function redisPipeline(commands: (string | number)[][]): Promise<unknown[] | null> {
  const upstash = getUpstashConfig();
  if (!upstash) return null;
  try {
    const res = await fetch(`${upstash.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as
      | { result?: unknown; error?: string }[]
      | null;
    if (!Array.isArray(data)) return null;
    for (let i = 0; i < data.length; i++) {
      const err = data[i]?.error;
      const keyArg = commands[i]?.[1];
      if (err && err.includes('WRONGTYPE') && typeof keyArg === 'string') {
        await fetch(upstash.url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${upstash.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(['DEL', keyArg]),
          cache: 'no-store',
        }).catch(() => {});
        return null;
      }
    }
    if (!res.ok) return null;
    return data.map((d) => d.result);
  } catch {
    return null;
  }
}

async function getMeta(code: string): Promise<RoomMeta | null> {
  if (getUpstashConfig()) {
    const raw = await redisCmd<string | null>(['HGET', roomKey(code), 'meta']);
    return safeJsonParse<RoomMeta>(raw);
  }
  return getMemoryStore().get(code)?.meta ?? null;
}

async function getState(code: string): Promise<Record<string, unknown> | null> {
  if (getUpstashConfig()) {
    const raw = await redisCmd<string | null>(['HGET', roomKey(code), 'state']);
    return safeJsonParse<Record<string, unknown>>(raw);
  }
  return getMemoryStore().get(code)?.state ?? null;
}

async function getMetaAndState(
  code: string
): Promise<{ meta: RoomMeta; state: Record<string, unknown> | null } | null> {
  if (getUpstashConfig()) {
    const res = await redisCmd<(string | null)[]>(['HMGET', roomKey(code), 'meta', 'state']);
    if (!res) return null;
    const meta = safeJsonParse<RoomMeta>(res[0]);
    if (!meta) return null;
    const state = safeJsonParse<Record<string, unknown>>(res[1]);
    return { meta, state };
  }
  const entry = getMemoryStore().get(code);
  return entry ? { meta: entry.meta, state: entry.state } : null;
}

async function saveMetaAndState(
  code: string,
  meta: RoomMeta,
  state: Record<string, unknown> | null
): Promise<void> {
  const leanMeta: RoomMeta = {
    ...meta,
    removedPlayerIds: meta.removedPlayerIds.slice(-30),
    kickedPlayerIds: meta.kickedPlayerIds.slice(-30),
  };
  const leanState = capStatePayloads(state);
  if (getUpstashConfig()) {
    await redisPipeline([
      ['HSET', roomKey(code), 'meta', JSON.stringify(leanMeta), 'state', JSON.stringify(leanState)],
      ['EXPIRE', roomKey(code), ROOM_TTL_SECONDS],
    ]);
    return;
  }
  const store = getMemoryStore();
  const existing = store.get(code);
  store.set(code, {
    meta: leanMeta,
    state: leanState,
    inbox: existing?.inbox ?? [],
    seen: existing?.seen ?? {},
  });
}

async function saveMetaOnly(code: string, meta: RoomMeta): Promise<void> {
  const leanMeta: RoomMeta = {
    ...meta,
    removedPlayerIds: meta.removedPlayerIds.slice(-30),
    kickedPlayerIds: meta.kickedPlayerIds.slice(-30),
  };
  if (getUpstashConfig()) {
    await redisPipeline([
      ['HSET', roomKey(code), 'meta', JSON.stringify(leanMeta)],
      ['EXPIRE', roomKey(code), ROOM_TTL_SECONDS],
    ]);
    return;
  }
  const existing = getMemoryStore().get(code);
  if (existing) {
    existing.meta = leanMeta;
  }
}

async function getInbox(code: string): Promise<InboxItem[]> {
  if (getUpstashConfig()) {
    const rawList = await redisCmd<string[]>(['LRANGE', inboxKey(code), 0, -1]);
    if (!Array.isArray(rawList)) return [];
    const out: InboxItem[] = [];
    for (const raw of rawList) {
      try {
        out.push(JSON.parse(raw) as InboxItem);
      } catch {
        // Ignore malformed item
      }
    }
    return out;
  }
  return getMemoryStore().get(code)?.inbox ?? [];
}

async function pushInboxItem(code: string, item: InboxItem): Promise<void> {
  if (getUpstashConfig()) {
    await redisPipeline([
      ['RPUSH', inboxKey(code), JSON.stringify(item)],
      ['LTRIM', inboxKey(code), -30, -1],
      ['EXPIRE', inboxKey(code), ROOM_TTL_SECONDS],
    ]);
    return;
  }
  const entry = getMemoryStore().get(code);
  if (entry) {
    entry.inbox = [...entry.inbox, item].slice(-30);
  }
}

async function getSeenMap(code: string): Promise<Record<string, number>> {
  if (getUpstashConfig()) {
    const raw = await redisCmd<string[]>(['HGETALL', seenKey(code)]);
    const map: Record<string, number> = {};
    if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i += 2) {
        const pid = raw[i];
        const ts = Number(raw[i + 1]);
        if (pid && Number.isFinite(ts)) map[pid] = ts;
      }
    }
    return map;
  }
  return getMemoryStore().get(code)?.seen ?? {};
}

async function touchSeen(code: string, playerId: string, now: number): Promise<void> {
  if (getUpstashConfig()) {
    const prevRaw = await redisCmd<string | null>(['HGET', seenKey(code), playerId]);
    const prevTs = prevRaw ? Number(prevRaw) : 0;
    if (now - prevTs < PRESENCE_THROTTLE_MS) return;
    await redisPipeline([
      ['HSET', seenKey(code), playerId, String(now)],
      ['EXPIRE', seenKey(code), ROOM_TTL_SECONDS],
    ]);
    return;
  }
  const entry = getMemoryStore().get(code);
  if (!entry) return;
  const prevTs = entry.seen[playerId] ?? 0;
  if (now - prevTs < PRESENCE_THROTTLE_MS) return;
  entry.seen[playerId] = now;
}

async function deleteAllRoomKeys(code: string): Promise<void> {
  if (getUpstashConfig()) {
    await redisCmd(['DEL', roomKey(code), inboxKey(code), seenKey(code)]);
    return;
  }
  getMemoryStore().delete(code);
}

const CAS_SWEEP_LUA = `
local raw = redis.call('HGET', KEYS[1], 'meta')
if not raw then return 0 end
local meta = cjson.decode(raw)
if tonumber(meta.version) ~= tonumber(ARGV[1]) then return 0 end
redis.call('HSET', KEYS[1], 'meta', ARGV[2], 'state', ARGV[3])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[4]))
return 1
`;

async function casSaveMetaAndState(
  code: string,
  expectedVersion: number,
  nextMeta: RoomMeta,
  nextState: Record<string, unknown> | null
): Promise<boolean> {
  const leanMeta: RoomMeta = {
    ...nextMeta,
    removedPlayerIds: nextMeta.removedPlayerIds.slice(-30),
    kickedPlayerIds: nextMeta.kickedPlayerIds.slice(-30),
  };
  const leanState = capStatePayloads(nextState);

  if (getUpstashConfig()) {
    const res = await redisCmd<number>([
      'EVAL',
      CAS_SWEEP_LUA,
      1,
      roomKey(code),
      expectedVersion,
      JSON.stringify(leanMeta),
      JSON.stringify(leanState),
      ROOM_TTL_SECONDS,
    ]);
    return res === 1;
  }

  const entry = getMemoryStore().get(code);
  if (!entry || entry.meta.version !== expectedVersion) return false;
  entry.meta = leanMeta;
  entry.state = leanState;
  return true;
}

function clampTurnIndexes(
  state: Record<string, unknown>,
  playerCount: number
): Record<string, unknown> {
  if (playerCount <= 0) return state;
  const gameKeys = [
    'snakes',
    'ludo',
    'uno',
    'dots',
    'connect4',
    'bingo',
    'sos',
    'mahabharata',
    'donkey',
  ];
  const nextState = { ...state };
  for (const key of gameKeys) {
    const sub = nextState[key];
    if (sub && typeof sub === 'object' && 'turnIndex' in sub) {
      const subObj = sub as Record<string, unknown>;
      if (typeof subObj.turnIndex === 'number' && subObj.turnIndex >= playerCount) {
        nextState[key] = {
          ...subObj,
          turnIndex: subObj.turnIndex % playerCount,
        };
      }
    }
  }
  return nextState;
}

function applyPlayerRemoval(
  meta: RoomMeta,
  state: Record<string, unknown> | null,
  playerId: string,
  opts?: { kicked?: boolean }
): { deleted: boolean; nextMeta: RoomMeta; nextState: Record<string, unknown> | null } {
  const curState = state ? { ...state } : {};
  const players = { ...((curState.players as PlayerMap | undefined) ?? {}) };
  const leaving = players[playerId];
  delete players[playerId];

  const removedSet = new Set(meta.removedPlayerIds);
  removedSet.add(playerId);

  const kickedSet = new Set(meta.kickedPlayerIds);
  if (opts?.kicked) {
    kickedSet.add(playerId);
  }

  const remainingList = Object.values(players).sort(
    (a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0)
  );
  const remainingHumans = remainingList.filter((p) => !p.isBot);

  if (remainingHumans.length === 0) {
    return { deleted: true, nextMeta: meta, nextState: state };
  }

  let nextHostId = meta.hostId;
  const chatMessages = Array.isArray(curState.chatMessages)
    ? [...(curState.chatMessages as Record<string, unknown>[])]
    : [];

  if (leaving?.name) {
    chatMessages.push({
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName: 'Tabletop',
      avatar: 0,
      text: opts?.kicked
        ? `${leaving.name} was removed by the Host.`
        : `${leaving.name} left the table.`,
      timestamp: Date.now(),
      system: true,
    });
  }

  if (playerId === meta.hostId || playerId === curState.hostId) {
    const nextHost = remainingHumans[0];
    if (nextHost?.id) {
      nextHostId = nextHost.id;
      chatMessages.push({
        id: `sys-host-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: 'system',
        senderName: 'Tabletop',
        avatar: 0,
        text: `HOST TRANSFERRED TO ${nextHost.name ?? 'Player'}`,
        timestamp: Date.now(),
        system: true,
      });
    }
  }

  const now = Date.now();
  const clampedState = clampTurnIndexes(
    {
      ...curState,
      hostId: nextHostId,
      players,
      chatMessages: chatMessages.slice(-50),
    },
    remainingList.length
  );

  return {
    deleted: false,
    nextMeta: {
      ...meta,
      hostId: nextHostId,
      version: meta.version + 1,
      updatedAt: now,
      removedPlayerIds: Array.from(removedSet).slice(-30),
      kickedPlayerIds: Array.from(kickedSet).slice(-30),
    },
    nextState: clampedState,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = decodeURIComponent(rawCode).trim().toUpperCase();
  const meta = await getMeta(code);

  if (!meta) {
    return jsonNoStore({
      exists: false,
      unchanged: false,
      version: 0,
      state: null,
      inbox: [],
      hostAlive: false,
    });
  }

  const playerId = req.nextUrl.searchParams.get('playerId') ?? '';
  if (playerId && meta.kickedPlayerIds.includes(playerId)) {
    return jsonNoStore({
      exists: true,
      kicked: true,
      version: meta.version,
    });
  }

  const now = Date.now();
  const sinceVersion = Number(req.nextUrl.searchParams.get('sinceVersion') ?? '0') || 0;
  const lastInboxId = req.nextUrl.searchParams.get('lastInboxId') ?? '';
  const hostAlive = now - (meta.hostAliveAt || meta.updatedAt) < 15000;

  // Non-blocking presence update & CAS stale-guest sweep in after()
  after(async () => {
    if (playerId) {
      await touchSeen(code, playerId, now);
    }

    if (now - (meta.lastSweepAt ?? 0) > PRESENCE_THROTTLE_MS) {
      const [seenMap, current] = await Promise.all([
        getSeenMap(code),
        getMetaAndState(code),
      ]);
      if (!current) return;

      const players = (current.state?.players as PlayerMap | undefined) ?? {};
      const staleIds = Object.entries(players)
        .filter(([pid, p]) => {
          if (!p || p.isBot || pid === playerId) return false;
          const seenAt = seenMap[pid];
          return typeof seenAt === 'number' && now - seenAt > STALE_PLAYER_MS;
        })
        .map(([pid]) => pid);

      if (staleIds.length > 0) {
        let workingMeta = { ...current.meta, lastSweepAt: now };
        let workingState = current.state;
        for (const sid of staleIds) {
          const res = applyPlayerRemoval(workingMeta, workingState, sid);
          if (res.deleted) {
            await deleteAllRoomKeys(code);
            await emitRoomEvent(code, 0, 'STATE');
            return;
          }
          workingMeta = res.nextMeta;
          workingState = res.nextState;
        }
        const ok = await casSaveMetaAndState(
          code,
          current.meta.version,
          workingMeta,
          workingState
        );
        if (ok) {
          await emitRoomEvent(code, workingMeta.version, 'STATE');
        }
      }
    }
  });

  const stateChanged = meta.version > sinceVersion;
  const needsInbox = meta.inboxSeq > 0;

  if (!stateChanged && !needsInbox) {
    return jsonNoStore({
      exists: true,
      unchanged: true,
      version: meta.version,
      inboxSeq: meta.inboxSeq,
      hostAlive,
    });
  }

  let deltaInbox: InboxItem[] = [];
  if (needsInbox) {
    const fullInbox = await getInbox(code);
    if (lastInboxId) {
      const idx = fullInbox.findIndex((item) => item.id === lastInboxId);
      deltaInbox = idx !== -1 ? fullInbox.slice(idx + 1) : fullInbox;
    } else {
      deltaInbox = fullInbox;
    }
  }

  if (!stateChanged && deltaInbox.length === 0) {
    return jsonNoStore({
      exists: true,
      unchanged: true,
      version: meta.version,
      inboxSeq: meta.inboxSeq,
      hostAlive,
    });
  }

  const state = stateChanged ? await getState(code) : null;

  return jsonNoStore({
    exists: true,
    unchanged: false,
    version: meta.version,
    inboxSeq: meta.inboxSeq,
    state,
    inbox: deltaInbox,
    hostAlive,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = decodeURIComponent(rawCode).trim().toUpperCase();

  let body: {
    action?: string;
    hostId?: string;
    state?: Record<string, unknown>;
    removedPlayerIds?: string[];
    senderId?: string;
    playerId?: string;
    targetPlayerId?: string;
    payload?: {
      type?: string;
      player?: { id?: string; [key: string]: unknown };
      playerId?: string;
      [key: string]: unknown;
    };
    newHostId?: string;
  };

  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  if (body.action === 'HEARTBEAT') {
    const meta = await getMeta(code);
    if (!meta) {
      return jsonNoStore({ ok: false, error: 'ROOM_NOT_FOUND' }, 404);
    }
    const nextMeta: RoomMeta = {
      ...meta,
      hostAliveAt: Date.now(),
    };
    await saveMetaOnly(code, nextMeta);
    return jsonNoStore({ ok: true, version: nextMeta.version });
  }

  if (body.action === 'LEAVE_ROOM' && body.playerId) {
    const current = await getMetaAndState(code);
    if (!current) {
      return jsonNoStore({ ok: true, deleted: true });
    }
    const res = applyPlayerRemoval(current.meta, current.state, body.playerId);
    if (res.deleted) {
      await deleteAllRoomKeys(code);
      await emitRoomEvent(code, 0, 'STATE');
      return jsonNoStore({ ok: true, deleted: true });
    }
    await saveMetaAndState(code, res.nextMeta, res.nextState);
    await emitRoomEvent(code, res.nextMeta.version, 'STATE');
    return jsonNoStore({
      ok: true,
      version: res.nextMeta.version,
      state: res.nextState,
    });
  }

  if (body.action === 'KICK_PLAYER' && body.hostId && body.targetPlayerId) {
    const current = await getMetaAndState(code);
    if (!current) {
      return jsonNoStore({ ok: false, error: 'ROOM_NOT_FOUND' }, 404);
    }
    const currentHostId =
      (current.state?.hostId as string | undefined) ?? current.meta.hostId;
    if (body.hostId !== currentHostId || body.targetPlayerId === body.hostId) {
      return jsonNoStore({ ok: false, error: 'FORBIDDEN' }, 403);
    }
    const players = (current.state?.players as PlayerMap | undefined) ?? {};
    const target = players[body.targetPlayerId];
    const res = applyPlayerRemoval(current.meta, current.state, body.targetPlayerId, {
      kicked: Boolean(target && !target.isBot),
    });
    if (res.deleted) {
      await deleteAllRoomKeys(code);
      await emitRoomEvent(code, 0, 'STATE');
      return jsonNoStore({ ok: true, deleted: true });
    }
    await saveMetaAndState(code, res.nextMeta, res.nextState);
    await emitRoomEvent(code, res.nextMeta.version, 'STATE');
    return jsonNoStore({
      ok: true,
      version: res.nextMeta.version,
      state: res.nextState,
    });
  }

  if (body.action === 'CREATE_OR_SYNC_HOST') {
    const existing = await getMetaAndState(code);
    const version = (existing?.meta.version ?? 0) + 1;
    const removedSet = new Set([
      ...(body.removedPlayerIds ?? []),
      ...(existing?.meta.removedPlayerIds ?? []),
      ...(existing?.meta.kickedPlayerIds ?? []),
    ]);

    const existingPlayers = (existing?.state?.players as PlayerMap | undefined) ?? {};
    const incomingPlayers = (body.state?.players as PlayerMap | undefined) ?? {};
    const mergedPlayers: PlayerMap = { ...incomingPlayers };

    for (const rId of removedSet) {
      delete mergedPlayers[rId];
    }

    for (const [pid, player] of Object.entries(existingPlayers)) {
      if (
        player &&
        !player.isBot &&
        !mergedPlayers[pid] &&
        !removedSet.has(pid) &&
        Object.keys(mergedPlayers).length < 5
      ) {
        mergedPlayers[pid] = player;
      }
    }

    const nextState: Record<string, unknown> | null = body.state
      ? { ...body.state, players: mergedPlayers }
      : existing?.state ?? null;

    const now = Date.now();
    const hostId = body.hostId ?? existing?.meta.hostId ?? `host-${code}`;
    const nextMeta: RoomMeta = {
      version,
      hostId,
      hostAliveAt: now,
      inboxSeq: existing?.meta.inboxSeq ?? 0,
      removedPlayerIds: existing?.meta.removedPlayerIds ?? [],
      kickedPlayerIds: existing?.meta.kickedPlayerIds ?? [],
      lastSweepAt: existing?.meta.lastSweepAt ?? now,
      updatedAt: now,
    };

    await saveMetaAndState(code, nextMeta, nextState);
    await emitRoomEvent(code, version, 'STATE');

    const inbox = await getInbox(code);
    return jsonNoStore({
      ok: true,
      version,
      inbox,
      state: nextState,
    });
  }

  if (body.action === 'GUEST_ACTION') {
    const meta = await getMeta(code);
    if (!meta) {
      return jsonNoStore({ ok: false, error: 'ROOM_NOT_FOUND' }, 404);
    }

    const payload = body.payload;
    const now = Date.now();

    if (
      payload?.type === 'JOIN_REQUEST' ||
      payload?.type === 'PROFILE_UPDATE' ||
      payload?.type === 'PLAYER_LEFT'
    ) {
      const current = await getMetaAndState(code);
      if (!current) {
        return jsonNoStore({ ok: false, error: 'ROOM_NOT_FOUND' }, 404);
      }
      let nextMeta = { ...current.meta };
      let nextState = current.state ? { ...current.state } : {};

      if (payload.type === 'JOIN_REQUEST' && payload.player?.id) {
        const pid = payload.player.id;
        if (nextMeta.kickedPlayerIds.includes(pid)) {
          return jsonNoStore({ ok: false, kicked: true }, 403);
        }
        nextMeta.removedPlayerIds = nextMeta.removedPlayerIds.filter((id) => id !== pid);
        const existingPlayers = (nextState.players as PlayerMap | undefined) ?? {};
        if (existingPlayers[pid] || Object.keys(existingPlayers).length < 5) {
          nextState = {
            ...nextState,
            players: {
              ...existingPlayers,
              [pid]: { ...(existingPlayers[pid] ?? {}), ...payload.player },
            },
          };
          nextMeta.version += 1;
          nextMeta.updatedAt = now;
        }
      } else if (payload.type === 'PROFILE_UPDATE' && payload.player?.id) {
        const pid = payload.player.id;
        const existingPlayers = (nextState.players as PlayerMap | undefined) ?? {};
        if (existingPlayers[pid]) {
          nextState = {
            ...nextState,
            players: {
              ...existingPlayers,
              [pid]: { ...existingPlayers[pid], ...payload.player },
            },
          };
          nextMeta.version += 1;
          nextMeta.updatedAt = now;
        }
      } else if (payload.type === 'PLAYER_LEFT' && payload.playerId) {
        const res = applyPlayerRemoval(nextMeta, nextState, payload.playerId);
        if (res.deleted) {
          await deleteAllRoomKeys(code);
          await emitRoomEvent(code, 0, 'STATE');
          return jsonNoStore({ ok: true, deleted: true });
        }
        nextMeta = res.nextMeta;
        nextState = res.nextState ?? {};
      }

      const item: InboxItem = {
        id: crypto.randomUUID(),
        senderId: body.senderId ?? 'guest',
        payload: body.payload,
        ts: now,
      };
      nextMeta.inboxSeq += 1;
      await Promise.all([
        pushInboxItem(code, item),
        saveMetaAndState(code, nextMeta, nextState),
      ]);
      await emitRoomEvent(code, nextMeta.version, 'STATE');
      return jsonNoStore({
        ok: true,
        version: nextMeta.version,
        state: nextState,
      });
    }

    // Isolated inbox-only append (zero full-state read or rewrite)
    const item: InboxItem = {
      id: crypto.randomUUID(),
      senderId: body.senderId ?? 'guest',
      payload: body.payload,
      ts: now,
    };
    const nextMeta: RoomMeta = {
      ...meta,
      inboxSeq: meta.inboxSeq + 1,
      updatedAt: now,
    };
    await Promise.all([
      pushInboxItem(code, item),
      saveMetaOnly(code, nextMeta),
    ]);
    await emitRoomEvent(code, nextMeta.version, 'INBOX');
    return jsonNoStore({
      ok: true,
      version: nextMeta.version,
    });
  }

  if (body.action === 'CLAIM_HOST') {
    const current = await getMetaAndState(code);
    if (!current) {
      return jsonNoStore({ ok: false, error: 'ROOM_NOT_FOUND' }, 404);
    }
    const newHostId = body.newHostId ?? `host-${code}`;
    const nextState = current.state
      ? { ...current.state, hostId: newHostId }
      : current.state;
    const nextMeta: RoomMeta = {
      ...current.meta,
      hostId: newHostId,
      hostAliveAt: Date.now(),
      version: current.meta.version + 1,
      updatedAt: Date.now(),
    };
    await saveMetaAndState(code, nextMeta, nextState);
    await emitRoomEvent(code, nextMeta.version, 'STATE');
    return jsonNoStore({ ok: true, state: nextState });
  }

  return jsonNoStore({ ok: false, error: 'UNKNOWN_ACTION' }, 400);
}
