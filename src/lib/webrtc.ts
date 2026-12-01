import { joinRoom, type MessageAction, type Room } from 'trystero';
import type {
  ChatMessage,
  EmojiReaction,
  GameActionPayload,
  Player,
  PresencePayload,
  RoomState,
} from '@/types/game';

const APP_ID = 'unwind-arcade-p2p-v1';

const RELIABLE_NOSTR_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.primal.net',
  'wss://nos.lol',
  'wss://relay.snort.social',
  'wss://relay.nostr.band',
];

export interface RoomChannels {
  isOfflineFallback: boolean;
  room: Room;
  presence: MessageAction<PresencePayload>;
  stateSync: MessageAction<RoomState>;
  chat: MessageAction<ChatMessage>;
  reaction: MessageAction<EmojiReaction>;
  gameAction: MessageAction<GameActionPayload>;
}

function createNoopAction<T>(): MessageAction<T> {
  return {
    send: async () => {},
    onMessage: () => () => {},
    onReceiveProgress: () => () => {},
    onReceive: () => () => {},
  };
}

function createOfflineFallbackChannels(roomCode: string): RoomChannels {
  const localPeerId = `local-${Math.random().toString(36).slice(2, 10)}`;
  const noop = () => () => {};
  const fakeRoom = {
    ready: Promise.resolve(),
    makeAction: createNoopAction,
    leave: async () => {},
    ping: async () => 0,
    getSelf: async () => ({
      peerId: localPeerId,
      userId: localPeerId,
      identityPersistence: 'ephemeral' as const,
      roomId: roomCode,
      baseRoomId: roomCode,
      isAdmin: true,
      roles: [],
    }),
    getPeers: () => ({}),
    getUsers: () => ({}),
    addStream: async () => {},
    removeStream: () => {},
    replaceTrack: async () => {},
    onPeerJoin: noop,
    onPeerLeave: noop,
    onUserJoin: noop,
    onUserLeave: noop,
    onPeerStream: noop,
    onError: noop,
  } as unknown as Room;

  return {
    isOfflineFallback: true,
    room: fakeRoom,
    presence: createNoopAction<PresencePayload>(),
    stateSync: createNoopAction<RoomState>(),
    chat: createNoopAction<ChatMessage>(),
    reaction: createNoopAction<EmojiReaction>(),
    gameAction: createNoopAction<GameActionPayload>(),
  };
}

export function createP2PRoom(roomCode: string): RoomChannels {
  const normalizedCode = roomCode.trim().toUpperCase();

  // Web Crypto API (crypto.subtle) is required by trystero and is undefined on non-HTTPS LAN IPs
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return createOfflineFallbackChannels(normalizedCode);
  }

  try {
    const room = joinRoom(
      {
        appId: APP_ID,
        relayConfig: {
          urls: RELIABLE_NOSTR_RELAYS,
          redundancy: 3,
          warnOnRelayFailure: false,
        },
      },
      normalizedCode
    );

    const presence = room.makeAction<PresencePayload>('presence');
    const stateSync = room.makeAction<RoomState>('stateSync');
    const chat = room.makeAction<ChatMessage>('chat');
    const reaction = room.makeAction<EmojiReaction>('reaction');
    const gameAction = room.makeAction<GameActionPayload>('gameAction');

    return {
      isOfflineFallback: false,
      room,
      presence,
      stateSync,
      chat,
      reaction,
      gameAction,
    };
  } catch {
    return createOfflineFallbackChannels(normalizedCode);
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
