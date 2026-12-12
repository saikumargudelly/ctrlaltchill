import type {
  ChatMessage,
  EmojiReaction,
  GameActionPayload,
  Player,
  RoomState,
} from '@/types/game';

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';
export type SignalingStatus = 'retrying' | 'ready' | 'offline';

export type SyncedRoomState = RoomState & {
  chatMessages?: ChatMessage[];
};

export interface InboxItem {
  id: string;
  senderId: string;
  payload: RoomPacketBody;
  ts: number;
}

export interface RoomGetResponse {
  exists: boolean;
  unchanged?: boolean;
  kicked?: boolean;
  version: number;
  state: SyncedRoomState | null;
  inbox?: InboxItem[];
  hostAlive: boolean;
}

export type RoomPacketBody =
  | { type: 'JOIN_REQUEST'; player: Player }
  | { type: 'GAME_ACTION'; action: GameActionPayload }
  | { type: 'CHAT_MESSAGE'; message: ChatMessage }
  | { type: 'REACTION'; reaction: EmojiReaction }
  | { type: 'PROFILE_UPDATE'; player: Player }
  | { type: 'PLAYER_LEFT'; playerId: string }
  | { type: 'ROOM_STATE_SYNC'; state: SyncedRoomState };

export type RoomPacket = RoomPacketBody & {
  messageId: string;
  senderId: string;
};

export function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

export function getHostPeerId(roomCode: string): string {
  return `host-${normalizeRoomCode(roomCode)}`;
}

export function createGuestPeerId(): string {
  const short =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `guest-${short}`;
}

export function getOrCreateSessionGuestId(roomCode: string): string {
  const code = normalizeRoomCode(roomCode);
  const key = `unwind_guest_id:${code}`;
  if (typeof window !== 'undefined') {
    try {
      const existing = sessionStorage.getItem(key);
      if (existing) return existing;
      const created = createGuestPeerId();
      sessionStorage.setItem(key, created);
      return created;
    } catch {
      // Ignore storage errors
    }
  }
  return createGuestPeerId();
}

export function createMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createRoomBroadcastChannel(roomCode: string): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  try {
    return new BroadcastChannel(`ctrlaltchill-room-${normalizeRoomCode(roomCode)}`);
  } catch {
    return null;
  }
}

export async function fetchRoomSnapshot(
  roomCode: string,
  sinceVersion = 0,
  lastInboxId = '',
  signal?: AbortSignal,
  playerId = ''
): Promise<RoomGetResponse | null> {
  const code = normalizeRoomCode(roomCode);
  try {
    const params = new URLSearchParams();
    if (sinceVersion > 0) params.set('sinceVersion', String(sinceVersion));
    if (lastInboxId) params.set('lastInboxId', lastInboxId);
    if (playerId) params.set('playerId', playerId);
    const qs = params.toString();
    const url = `/api/room/${encodeURIComponent(code)}${qs ? `?${qs}` : ''}`;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as RoomGetResponse;
  } catch {
    return null;
  }
}

export async function postLeaveRoom(
  roomCode: string,
  playerId: string
): Promise<{ ok: boolean; deleted?: boolean }> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'LEAVE_ROOM', playerId }),
      keepalive: true,
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as { ok: boolean; deleted?: boolean };
  } catch {
    return { ok: false };
  }
}

export async function postKickPlayer(
  roomCode: string,
  hostId: string,
  targetPlayerId: string
): Promise<{ ok: boolean; version?: number; state?: SyncedRoomState | null }> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'KICK_PLAYER',
        hostId,
        targetPlayerId,
      }),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as {
      ok: boolean;
      version?: number;
      state?: SyncedRoomState | null;
    };
  } catch {
    return { ok: false };
  }
}

export async function postHostHeartbeat(roomCode: string): Promise<{ ok: boolean }> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'HEARTBEAT' }),
      cache: 'no-store',
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function postHostSync(
  roomCode: string,
  hostId: string,
  state: SyncedRoomState,
  removedPlayerIds?: string[]
): Promise<{
  ok: boolean;
  version?: number;
  inbox?: InboxItem[];
  state?: SyncedRoomState | null;
}> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_OR_SYNC_HOST',
        hostId,
        state,
        removedPlayerIds,
      }),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as {
      ok: boolean;
      version?: number;
      inbox?: InboxItem[];
      state?: SyncedRoomState | null;
    };
  } catch {
    return { ok: false };
  }
}

export async function postGuestAction(
  roomCode: string,
  senderId: string,
  payload: RoomPacketBody
): Promise<{ ok: boolean; status: number; version?: number; state?: SyncedRoomState | null }> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'GUEST_ACTION',
        senderId,
        payload,
      }),
      cache: 'no-store',
    });
    const data = (await res.json()) as {
      ok?: boolean;
      version?: number;
      state?: SyncedRoomState | null;
    };
    return {
      ok: res.ok && Boolean(data.ok),
      status: res.status,
      version: data.version,
      state: data.state,
    };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function postClaimHost(
  roomCode: string,
  newHostId: string
): Promise<{ ok: boolean; state?: SyncedRoomState | null }> {
  const code = normalizeRoomCode(roomCode);
  try {
    const res = await fetch(`/api/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CLAIM_HOST',
        newHostId,
      }),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as { ok: boolean; state?: SyncedRoomState | null };
  } catch {
    return { ok: false };
  }
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
