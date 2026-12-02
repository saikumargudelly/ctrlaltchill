import mqtt, { type IClientOptions, type MqttClient } from 'mqtt';
import type {
  ChatMessage,
  EmojiReaction,
  GameActionPayload,
  Player,
  RoomState,
} from '@/types/game';

export const PRIMARY_WSS_BROKER = 'wss://broker.emqx.io:8084/mqtt';
export const FALLBACK_WSS_BROKER = 'wss://broker.hivemq.com:8884/mqtt';

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';
export type SignalingStatus = 'retrying' | 'ready' | 'offline';

export type RoomPacketBody =
  | { type: 'HOST_ALIVE'; hostId: string; roomCode: string; timestamp: number }
  | { type: 'HOST_LEFT'; roomCode: string }
  | { type: 'JOIN_REQUEST'; player: Player }
  | { type: 'ROOM_STATE_SYNC'; state: RoomState }
  | { type: 'CHAT'; message: ChatMessage }
  | { type: 'REACTION'; reaction: EmojiReaction }
  | { type: 'GAME_ACTION'; action: GameActionPayload }
  | { type: 'PROFILE_UPDATE'; player: Player }
  | { type: 'PLAYER_LEFT'; playerId: string };

export type RoomPacket = RoomPacketBody & {
  messageId: string;
  senderId: string;
};

export function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

export function getRoomTopic(roomCode: string): string {
  return `ctrlaltchill/v1/rooms/${normalizeRoomCode(roomCode)}`;
}

export function getHostPeerId(roomCode: string): string {
  return `unwind-room-${normalizeRoomCode(roomCode)}-host`;
}

export function createGuestPeerId(): string {
  const short =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `unwind-guest-${short}`;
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

export interface MqttRoomTransport {
  publish: (packet: RoomPacket) => void;
  close: () => void;
}

export function connectMqttRoomTransport(params: {
  roomCode: string;
  clientId: string;
  willPacket?: RoomPacket;
  onConnect: (brokerUrl: string) => void;
  onDisconnect: () => void;
  onPacket: (packet: RoomPacket) => void;
}): MqttRoomTransport {
  const topic = getRoomTopic(params.roomCode);
  let closed = false;
  let activeClient: MqttClient | null = null;
  let failoverTimer: ReturnType<typeof setTimeout> | null = null;
  let usedFallback = false;

  const connectToBroker = (brokerUrl: string) => {
    if (closed) return;

    const options: IClientOptions = {
      clientId: `${params.clientId}-${Math.random().toString(36).slice(2, 6)}`,
      clean: true,
      connectTimeout: 5000,
      reconnectPeriod: 2000,
      keepalive: 25,
    };

    if (params.willPacket) {
      options.will = {
        topic,
        payload: JSON.stringify(params.willPacket),
        qos: 1,
        retain: false,
      };
    }

    const client = mqtt.connect(brokerUrl, options);
    activeClient = client;

    if (!usedFallback && brokerUrl === PRIMARY_WSS_BROKER) {
      if (failoverTimer) clearTimeout(failoverTimer);
      failoverTimer = setTimeout(() => {
        if (closed || client.connected || usedFallback) return;
        usedFallback = true;
        try {
          client.end(true);
        } catch {
          // Ignore
        }
        connectToBroker(FALLBACK_WSS_BROKER);
      }, 4500);
    }

    client.on('connect', () => {
      if (closed) {
        client.end(true);
        return;
      }
      if (failoverTimer) {
        clearTimeout(failoverTimer);
        failoverTimer = null;
      }
      client.subscribe(topic, { qos: 1 }, (err) => {
        if (!err && !closed) {
          params.onConnect(brokerUrl);
        }
      });
    });

    client.on('message', (msgTopic, payload) => {
      if (closed || msgTopic !== topic) return;
      try {
        const parsed = JSON.parse(payload.toString()) as RoomPacket;
        if (parsed && typeof parsed === 'object' && parsed.type && parsed.messageId) {
          params.onPacket(parsed);
        }
      } catch {
        // Ignore malformed packets
      }
    });

    client.on('offline', () => {
      if (!closed) params.onDisconnect();
    });

    client.on('close', () => {
      if (!closed) params.onDisconnect();
    });

    client.on('error', () => {
      if (closed) return;
      if (!usedFallback && brokerUrl === PRIMARY_WSS_BROKER && !client.connected) {
        usedFallback = true;
        if (failoverTimer) {
          clearTimeout(failoverTimer);
          failoverTimer = null;
        }
        try {
          client.end(true);
        } catch {
          // Ignore
        }
        connectToBroker(FALLBACK_WSS_BROKER);
      }
    });
  };

  connectToBroker(PRIMARY_WSS_BROKER);

  return {
    publish: (packet: RoomPacket) => {
      if (closed || !activeClient || !activeClient.connected) return;
      try {
        activeClient.publish(topic, JSON.stringify(packet), { qos: 1 });
      } catch {
        // Ignore publish errors
      }
    },
    close: () => {
      closed = true;
      if (failoverTimer) {
        clearTimeout(failoverTimer);
        failoverTimer = null;
      }
      if (activeClient) {
        try {
          activeClient.end(true);
        } catch {
          // Ignore
        }
        activeClient = null;
      }
    },
  };
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
