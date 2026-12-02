import Peer, { type DataConnection } from 'peerjs';
import type {
  ChatMessage,
  EmojiReaction,
  GameActionPayload,
  Player,
  RoomState,
} from '@/types/game';

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  {
    urls: 'turn:global.relay.metered.ca:80',
    username: 'e8dd65b92f62d3e365b807c9',
    credential: 'uWdWNmkhvyqTWZpQ',
  },
  {
    urls: 'turn:global.relay.metered.ca:443',
    username: 'e8dd65b92f62d3e365b807c9',
    credential: 'uWdWNmkhvyqTWZpQ',
  },
  {
    urls: 'turn:global.relay.metered.ca:443?transport=tcp',
    username: 'e8dd65b92f62d3e365b807c9',
    credential: 'uWdWNmkhvyqTWZpQ',
  },
];

export type P2PPacket =
  | { type: 'JOIN_REQUEST'; player: Player }
  | { type: 'ROOM_STATE_SYNC'; state: RoomState }
  | { type: 'CHAT'; message: ChatMessage }
  | { type: 'REACTION'; reaction: EmojiReaction }
  | { type: 'GAME_ACTION'; action: GameActionPayload; senderId: string }
  | { type: 'PROFILE_UPDATE'; player: Player };

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';

interface UnwindPeerEntry {
  roomCode: string;
  peerId: string;
  peer: Peer;
}

declare global {
  interface Window {
    __unwindPeer?: UnwindPeerEntry;
  }
}

export function getHostPeerId(roomCode: string): string {
  return `unwind-room-${roomCode.trim().toUpperCase()}-host`;
}

export function createGuestPeerId(): string {
  const short =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `unwind-guest-${short}`;
}

export function createPeerInstance(peerId: string): Peer {
  const peer = new Peer(peerId, {
    host: '0.peerjs.com',
    port: 443,
    path: '/',
    secure: true,
    pingInterval: 3000,
    config: {
      iceServers: ICE_SERVERS,
    },
    debug: 1,
  });

  peer.on('disconnected', () => {
    if (!peer.destroyed) {
      try {
        peer.reconnect();
      } catch {
        // Ignore reconnect errors while signaling recovers
      }
    }
  });

  return peer;
}

/**
 * Reuses a live Peer singleton on window.__unwindPeer for the same roomCode + peerId
 * so React StrictMode double-mounts or route transitions do not destroy a live Host peer.
 */
export function getOrCreatePeer(roomCode: string, peerId: string): Peer {
  const normalized = roomCode.trim().toUpperCase();
  if (typeof window !== 'undefined') {
    const existing = window.__unwindPeer;
    if (
      existing &&
      existing.roomCode === normalized &&
      existing.peerId === peerId &&
      !existing.peer.destroyed
    ) {
      if (existing.peer.disconnected) {
        try {
          existing.peer.reconnect();
        } catch {
          // Ignore
        }
      }
      return existing.peer;
    }

    if (existing && !existing.peer.destroyed) {
      try {
        existing.peer.destroy();
      } catch {
        // Ignore
      }
    }

    const peer = createPeerInstance(peerId);
    window.__unwindPeer = { roomCode: normalized, peerId, peer };
    return peer;
  }

  return createPeerInstance(peerId);
}

export function destroyCachedPeer(roomCode?: string): void {
  if (typeof window === 'undefined') return;
  const existing = window.__unwindPeer;
  if (!existing) return;
  if (roomCode && existing.roomCode !== roomCode.trim().toUpperCase()) return;
  if (!existing.peer.destroyed) {
    try {
      existing.peer.destroy();
    } catch {
      // Ignore
    }
  }
  delete window.__unwindPeer;
}

export function createRoomBroadcastChannel(roomCode: string): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  try {
    return new BroadcastChannel(`unwind-room-${roomCode.trim().toUpperCase()}`);
  } catch {
    return null;
  }
}

export function sendPacket(conn: DataConnection | null | undefined, packet: P2PPacket): boolean {
  if (!conn || !conn.open) return false;
  try {
    conn.send(packet);
    return true;
  } catch {
    return false;
  }
}

/**
 * Deterministic host election:
 * Picks the connected human player with the earliest `joinedAt` timestamp,
 * breaking ties by lexicographically smallest `id`.
 */
export function electHost(players: Record<string, Player>, fallbackId: string): string {
  const list = Object.values(players).filter((p) => !p.isBot);
  if (list.length === 0) return fallbackId;
  const sorted = [...list].sort((a, b) => {
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.id.localeCompare(b.id);
  });
  return sorted[0].id;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
