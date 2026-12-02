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
  { urls: 'stun:global.stun.twilio.com:3478' },
];

export type P2PPacket =
  | { type: 'JOIN_REQUEST'; player: Player }
  | { type: 'ROOM_STATE_SYNC'; state: RoomState }
  | { type: 'CHAT'; message: ChatMessage }
  | { type: 'REACTION'; reaction: EmojiReaction }
  | { type: 'GAME_ACTION'; action: GameActionPayload; senderId: string }
  | { type: 'PROFILE_UPDATE'; player: Player };

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';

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
  return new Peer(peerId, {
    config: {
      iceServers: ICE_SERVERS,
    },
    debug: 1,
  });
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
