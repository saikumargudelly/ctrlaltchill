'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import {
  createGuestPeerId,
  createPeerInstance,
  getHostPeerId,
  sendPacket,
  type ConnectionStatus,
  type P2PPacket,
} from '@/lib/webrtc';
import { audioEngine } from '@/lib/audio';
import type {
  AvatarId,
  BingoState,
  ChatMessage,
  ConnectFourComplexity,
  ConnectFourState,
  DonkeyState,
  DotsBoxesState,
  EmojiReaction,
  GameActionPayload,
  LudoState,
  MahabharataState,
  Player,
  RoomState,
  SnakesJump,
  SnakesState,
  SosState,
  UnoState,
} from '@/types/game';

function getTileGridPos(tile: number): { x: number; y: number } {
  const zero = tile - 1;
  const rowFromBottom = Math.floor(zero / 10);
  const inRow = zero % 10;
  const col = rowFromBottom % 2 === 0 ? inRow : 9 - inRow;
  return { x: col, y: rowFromBottom };
}

function segmentsCross(a1: number, a2: number, b1: number, b2: number): boolean {
  const p1 = getTileGridPos(a1);
  const p2 = getTileGridPos(a2);
  const q1 = getTileGridPos(b1);
  const q2 = getTileGridPos(b2);
  const ccw = (u: { x: number; y: number }, v: { x: number; y: number }, w: { x: number; y: number }) =>
    (w.y - u.y) * (v.x - u.x) > (v.y - u.y) * (w.x - u.x);
  return (
    ccw(p1, q1, q2) !== ccw(p2, q1, q2) &&
    ccw(p1, p2, q1) !== ccw(p1, p2, q2)
  );
}

function isBoardReachable(ladders: SnakesJump[], snakes: SnakesJump[]): boolean {
  const jumpMap = new Map<number, number>();
  ladders.forEach((l) => jumpMap.set(l.from, l.to));
  snakes.forEach((s) => jumpMap.set(s.from, s.to));

  const visited = new Set<number>([1]);
  const queue = [1];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === 100) return true;
    for (let d = 1; d <= 6; d++) {
      let next = cur + d;
      if (next > 100) next = 100 - (next - 100);
      const dest = jumpMap.get(next) ?? next;
      if (!visited.has(dest)) {
        visited.add(dest);
        queue.push(dest);
      }
    }
  }
  return false;
}

export function generateSnakesAndLadders(): {
  ladders: SnakesJump[];
  snakes: SnakesJump[];
  sabotageTiles: number[];
} {
  // Three non-overlapping vertical column bands for clean horizontal separation
  const zones: [number, number][] = [
    [0, 2],
    [3, 6],
    [7, 9],
  ];

  // Tiered progression bands: [minFrom, maxFrom, minSpan, maxSpan, zoneIdx]
  const ladderTiers: [number, number, number, number, number][] = [
    [4, 24, 14, 26, 0],
    [6, 28, 12, 24, 1],
    [10, 30, 14, 25, 2],
    [32, 54, 12, 24, 0],
    [35, 60, 12, 24, 1],
    [38, 64, 12, 22, 2],
    [66, 80, 11, 18, 0],
    [68, 83, 10, 18, 2],
  ];

  const snakeTiers: [number, number, number, number, number][] = [
    [23, 38, 10, 18, 1],
    [25, 39, 10, 20, 2],
    [42, 66, 12, 24, 0],
    [45, 70, 12, 24, 1],
    [48, 74, 12, 24, 2],
    [76, 89, 12, 24, 0],
    [78, 91, 12, 24, 1],
    [84, 98, 14, 26, 2], // Max 1 endgame snake in 92..98, never on 99
  ];

  let bestResult: {
    ladders: SnakesJump[];
    snakes: SnakesJump[];
    sabotageTiles: number[];
  } | null = null;

  for (let attempt = 0; attempt < 12; attempt++) {
    const used = new Set<number>([1, 100]);
    const placed: SnakesJump[] = [];
    const ladders: SnakesJump[] = [];
    const snakes: SnakesJump[] = [];

    const hasCrossing = (from: number, to: number) =>
      placed.some((seg) => segmentsCross(from, to, seg.from, seg.to));

    const hasCloseHeadOrBase = (tile: number, kind: 'ladder' | 'snake') => {
      if (kind === 'snake') {
        if (snakes.some((s) => Math.abs(s.from - tile) < 3)) return true;
        if (ladders.some((l) => Math.abs(l.from - tile) < 2)) return true;
      } else {
        if (snakes.some((s) => Math.abs(s.from - tile) < 2)) return true;
      }
      return false;
    };

    const pickFree = (
      minTile: number,
      maxTile: number,
      minCol: number,
      maxCol: number,
      opts?: { partnerTile?: number; checkSpacing?: 'ladder' | 'snake' }
    ): number | null => {
      const candidates: number[] = [];
      for (let t = minTile; t <= maxTile; t++) {
        if (used.has(t)) continue;
        const { x: col } = getTileGridPos(t);
        if (col < minCol || col > maxCol) continue;
        if (opts?.partnerTile !== undefined && hasCrossing(opts.partnerTile, t)) continue;
        if (opts?.checkSpacing && hasCloseHeadOrBase(t, opts.checkSpacing)) continue;
        candidates.push(t);
      }
      if (candidates.length === 0) return null;
      return candidates[Math.floor(Math.random() * candidates.length)];
    };

    for (const [minF, maxF, minSpan, maxSpan, zIdx] of ladderTiers) {
      const [zMin, zMax] = zones[(zIdx + attempt) % 3];
      const from = pickFree(minF, maxF, zMin, zMax, { checkSpacing: 'ladder' });
      if (!from) continue;
      const { x: startCol } = getTileGridPos(from);
      const to = pickFree(
        Math.min(96, from + minSpan),
        Math.min(97, from + maxSpan),
        Math.max(zMin, startCol - 1),
        Math.min(zMax, startCol + 1),
        { partnerTile: from }
      );
      if (to && to > from) {
        used.add(from);
        used.add(to);
        const jump = { from, to };
        ladders.push(jump);
        placed.push(jump);
      }
    }

    for (const [minF, maxF, minSpan, maxSpan, zIdx] of snakeTiers) {
      const [zMin, zMax] = zones[(zIdx + attempt) % 3];
      const from = pickFree(minF, maxF, zMin, zMax, { checkSpacing: 'snake' });
      if (!from) continue;
      const { x: startCol } = getTileGridPos(from);
      const to = pickFree(
        Math.max(3, from - maxSpan),
        Math.max(5, from - minSpan),
        Math.max(zMin, startCol - 1),
        Math.min(zMax, startCol + 1),
        { partnerTile: from }
      );
      if (to && from > to) {
        used.add(from);
        used.add(to);
        const jump = { from, to };
        snakes.push(jump);
        placed.push(jump);
      }
    }

    const sabotageTiles: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t = pickFree(6, 94, 0, 9);
      if (t) {
        used.add(t);
        sabotageTiles.push(t);
      }
    }

    const ladderGain = ladders.reduce((sum, l) => sum + (l.to - l.from), 0);
    const snakeDrop = snakes.reduce((sum, s) => sum + (s.from - s.to), 0);
    const netDelta = ladderGain - snakeDrop;

    bestResult = { ladders, snakes, sabotageTiles };
    if (
      ladders.length >= 7 &&
      snakes.length >= 7 &&
      netDelta >= -20 &&
      netDelta <= 32 &&
      isBoardReachable(ladders, snakes)
    ) {
      return bestResult;
    }
  }

  return bestResult!;
}

export function createInitialSnakesState(): SnakesState {
  const { ladders, snakes, sabotageTiles } = generateSnakesAndLadders();
  return {
    positions: {},
    turnIndex: 0,
    lastRoll: 0,
    consecutiveSixes: 0,
    globalTurns: 0,
    ladders,
    snakes,
    sabotageTiles,
    cards: {},
    loadedBonus: {},
    log: ['Board initialized. Roll dice to begin race to 100.'],
  };
}

export function createInitialLudoState(tokenCount: 2 | 4 = 4): LudoState {
  return {
    turnIndex: 0,
    lastRoll: 0,
    mustSelectToken: false,
    bonusRoll: false,
    tokenCount,
    tokens: {},
    log: ['All pawns in Home Yard. Roll a 6 to deploy onto the track.'],
  };
}

export function createInitialUnoState(): UnoState {
  return {
    phase: 'lobby',
    deck: [],
    discardPile: [],
    hands: {},
    activeColor: 'crimson',
    direction: 1,
    turnIndex: 0,
    drawStack: 0,
    unoSafe: {},
    unoVulnerableId: null,
    unoWindowEndsAt: 0,
    log: ['UNO: No Mercy Edition ready. Deal cards to begin.'],
  };
}

export function createInitialDotsState(gridSize: 6 | 8 | 10 = 6): DotsBoxesState {
  return {
    gridSize,
    hEdges: {},
    vEdges: {},
    boxes: {},
    turnIndex: 0,
    log: ['Dots & Boxes ready. Claim edges to complete boxes.'],
  };
}

export function createInitialConnectFourState(
  round = 1,
  complexity: ConnectFourComplexity = 'tactical',
  rows: 6 | 7 = 6,
  cols: 7 | 8 | 9 = 7
): ConnectFourState {
  return {
    phase: 'playing',
    seed: Math.floor(100000 + Math.random() * 899999),
    round,
    complexity,
    rows,
    cols,
    progress: {},
    log: [`Round ${round} started. First to connect 4 wins.`],
  };
}

export function createInitialBingoState(): BingoState {
  return {
    grids: {},
    called: [],
    turnIndex: 0,
    winnerIds: [],
    log: ['Notebook Bingo ready. Call a number 1-25.'],
  };
}

export function createInitialSosState(gridSize: 6 | 8 = 6): SosState {
  return {
    gridSize,
    board: {},
    lines: [],
    scores: {},
    turnIndex: 0,
    log: ['SOS Grid ready. Place S or O to form S-O-S.'],
  };
}

export function createInitialDonkeyState(): DonkeyState {
  return {
    phase: 'lobby',
    hands: {},
    trick: [],
    ledSuit: null,
    turnOrder: [],
    turnIndex: 0,
    safeIds: [],
    log: ['Donkey / Gadidha ready. Deal 52 cards to begin.'],
  };
}

export function createInitialMahabharataState(chitsPerSet: 4 | 5 | 6 = 4): MahabharataState {
  return {
    phase: 'passing',
    round: 1,
    maxRounds: 5,
    chitsPerSet,
    hands: {},
    turnIndex: 0,
    slamOrder: [],
    roundPoints: {},
    totalScores: {},
    log: ['Mahabharata Chits ready. Pass chits clockwise to match a warrior!'],
  };
}

function createInitialRoomState(selfId: string): RoomState {
  return {
    activeGame: 'snakes',
    hostId: selfId,
    players: {},
    snakes: createInitialSnakesState(),
    ludo: createInitialLudoState(),
    uno: createInitialUnoState(),
    dots: createInitialDotsState(),
    connect4: createInitialConnectFourState(),
    bingo: createInitialBingoState(),
    sos: createInitialSosState(),
    donkey: createInitialDonkeyState(),
    mahabharata: createInitialMahabharataState(),
  };
}

export interface RoomSyncContext {
  roomCode: string;
  selfId: string;
  isConnected: boolean;
  connectionStatus: ConnectionStatus;
  retryConnection: () => void;
  isHost: boolean;
  roomState: RoomState;
  playerList: Player[];
  messages: ChatMessage[];
  reactions: EmojiReaction[];
  sendChat: (text: string) => void;
  sendReaction: (emoji: string) => void;
  dispatchGameAction: (action: GameActionPayload) => void;
  subscribeGameAction: (handler: (action: GameActionPayload, senderPeerId: string) => void) => () => void;
  updateLocalProfile: (name: string, avatar: AvatarId) => void;
  addBot: () => void;
  removeBot: (botId: string) => void;
}

export function useRoomSync(
  roomCode: string,
  initialName: string,
  initialAvatar: AvatarId,
  isCreator = false
): RoomSyncContext {
  const normalizedCode = roomCode.toUpperCase();
  const hostPeerId = useMemo(() => getHostPeerId(normalizedCode), [normalizedCode]);

  const [selfId, setSelfId] = useState<string>(() =>
    isCreator ? hostPeerId : 'local-pending'
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [retryNonce, setRetryNonce] = useState(0);
  const [roomState, setRoomState] = useState<RoomState>(() => createInitialRoomState(hostPeerId));
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-sys',
      senderId: 'system',
      senderName: 'Tabletop',
      avatar: 0,
      text: isCreator
        ? `Room ${normalizedCode} opened. Share the invite link for up to 5 players.`
        : `Connecting to Host [${normalizedCode}]...`,
      timestamp: Date.now(),
      system: true,
    },
  ]);
  const [reactions, setReactions] = useState<EmojiReaction[]>([]);

  const peerRef = useRef<Peer | null>(null);
  const guestConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const hostConnRef = useRef<DataConnection | null>(null);
  const stateRef = useRef<RoomState>(roomState);
  const selfIdRef = useRef<string>(selfId);
  const selfPlayerRef = useRef<Player>({
    id: selfId,
    name: initialName,
    avatar: initialAvatar,
    joinedAt: Date.now(),
    score: 0,
  });
  const actionListenersRef = useRef<Set<(action: GameActionPayload, senderPeerId: string) => void>>(new Set());

  useEffect(() => {
    stateRef.current = roomState;
  }, [roomState]);

  const broadcastPacket = useCallback(
    (packet: P2PPacket, excludePeerId?: string) => {
      if (isCreator) {
        guestConnsRef.current.forEach((conn, peerId) => {
          if (excludePeerId && peerId === excludePeerId) return;
          sendPacket(conn, packet);
        });
      } else {
        sendPacket(hostConnRef.current, packet);
      }
    },
    [isCreator]
  );

  const broadcastState = useCallback(
    (next: RoomState, targetPeerId?: string) => {
      if (!isCreator) return;
      const packet: P2PPacket = { type: 'ROOM_STATE_SYNC', state: next };
      if (targetPeerId) {
        sendPacket(guestConnsRef.current.get(targetPeerId), packet);
      } else {
        guestConnsRef.current.forEach((conn) => {
          sendPacket(conn, packet);
        });
      }
    },
    [isCreator]
  );

  const retryConnection = useCallback(() => {
    setConnectionStatus('connecting');
    setRetryNonce((n) => n + 1);
  }, []);

  const applyActionLocally = useCallback(
    (action: GameActionPayload, senderPeerId: string, shouldBroadcastHostState: boolean) => {
      actionListenersRef.current.forEach((fn) => fn(action, senderPeerId));

      setRoomState((prev) => {
        let next: RoomState = prev;

        switch (action.type) {
          case 'SWITCH_GAME': {
            next = { ...prev, activeGame: action.game };
            break;
          }
          case 'SNAKES_SYNC': {
            next = {
              ...prev,
              snakes: action.snakes,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'LUDO_SYNC': {
            next = {
              ...prev,
              ludo: action.ludo,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'UNO_SYNC': {
            next = {
              ...prev,
              uno: action.uno,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'DOTS_SYNC': {
            next = {
              ...prev,
              dots: action.dots,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'C4_SYNC': {
            next = {
              ...prev,
              connect4: action.connect4,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'BINGO_SYNC': {
            next = {
              ...prev,
              bingo: action.bingo,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'SOS_SYNC': {
            next = {
              ...prev,
              sos: action.sos,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'DONKEY_SYNC': {
            next = {
              ...prev,
              donkey: action.donkey,
              players: action.players ?? prev.players,
            };
            return next;
          }
          case 'MAHA_SYNC': {
            next = {
              ...prev,
              mahabharata: action.mahabharata,
              players: action.players ?? prev.players,
            };
            return next;
          }
          default:
            return prev;
        }

        if (shouldBroadcastHostState && next !== prev) {
          queueMicrotask(() => broadcastState(next));
        }
        return next;
      });
    },
    [broadcastState]
  );

  // Initialize PeerJS Host or Guest connection
  useEffect(() => {
    let unmounted = false;
    let retryTimer: ReturnType<typeof setInterval> | null = null;
    const guestConns = guestConnsRef.current;
    guestConns.clear();
    hostConnRef.current = null;

    const myPeerId = isCreator ? hostPeerId : createGuestPeerId();
    const peer = createPeerInstance(myPeerId);
    peerRef.current = peer;

    const makeSystemMsg = (text: string): ChatMessage => ({
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName: 'Tabletop',
      avatar: 0,
      text,
      timestamp: Date.now(),
      system: true,
    });

    const addLocalSystemMsg = (text: string): ChatMessage => {
      const msg = makeSystemMsg(text);
      setMessages((prev) => [...prev.slice(-79), msg]);
      return msg;
    };

    if (isCreator) {
      peer.on('open', (id) => {
        if (unmounted) return;
        selfIdRef.current = id;
        setSelfId(id);
        setConnectionStatus('connected');

        const me: Player = {
          id,
          name: initialName || 'Host',
          avatar: initialAvatar,
          joinedAt: Date.now(),
          score: 0,
        };
        selfPlayerRef.current = me;

        const next: RoomState = {
          ...stateRef.current,
          hostId: id,
          players: { ...stateRef.current.players, [id]: me },
        };
        stateRef.current = next;
        setRoomState(next);
      });

      peer.on('connection', (conn) => {
        if (unmounted) {
          conn.close();
          return;
        }
        guestConns.set(conn.peer, conn);

        conn.on('data', (raw) => {
          if (unmounted) return;
          const packet = raw as P2PPacket;
          if (!packet || typeof packet !== 'object') return;

          switch (packet.type) {
            case 'JOIN_REQUEST': {
              const prev = stateRef.current;
              const isNew = !prev.players[packet.player.id];
              const next: RoomState = {
                ...prev,
                hostId: selfIdRef.current,
                players: { ...prev.players, [packet.player.id]: packet.player },
              };
              stateRef.current = next;
              setRoomState(next);
              broadcastState(next);

              if (isNew && packet.player.id !== selfIdRef.current) {
                const sysMsg = addLocalSystemMsg(`${packet.player.name} joined the table`);
                broadcastPacket({ type: 'CHAT', message: sysMsg });
                audioEngine.playUiPop(620);
              }
              break;
            }
            case 'PROFILE_UPDATE': {
              const prev = stateRef.current;
              const next: RoomState = {
                ...prev,
                players: { ...prev.players, [packet.player.id]: packet.player },
              };
              stateRef.current = next;
              setRoomState(next);
              broadcastState(next);
              break;
            }
            case 'GAME_ACTION': {
              applyActionLocally(packet.action, packet.senderId, true);
              broadcastPacket(packet, conn.peer);
              break;
            }
            case 'CHAT': {
              setMessages((prev) => [...prev.slice(-79), packet.message]);
              audioEngine.playUiPop(480);
              broadcastPacket(packet, conn.peer);
              break;
            }
            case 'REACTION': {
              setReactions((prev) => [...prev.slice(-24), packet.reaction]);
              audioEngine.playUiPop(720);
              broadcastPacket(packet, conn.peer);
              break;
            }
          }
        });

        conn.on('close', () => {
          guestConns.delete(conn.peer);
          if (unmounted) return;
          const prev = stateRef.current;
          const leaving = prev.players[conn.peer];
          if (!leaving) return;
          const nextPlayers = { ...prev.players };
          delete nextPlayers[conn.peer];
          const next: RoomState = {
            ...prev,
            players: nextPlayers,
          };
          stateRef.current = next;
          setRoomState(next);
          broadcastState(next);
          const sysMsg = addLocalSystemMsg(`${leaving.name} left the table.`);
          broadcastPacket({ type: 'CHAT', message: sysMsg });
        });
      });

      peer.on('error', (err) => {
        if (unmounted) return;
        if (err.type === 'unavailable-id') {
          addLocalSystemMsg('Host slot busy — retrying room registration...');
        }
      });
    } else {
      let syncedFromHost = false;
      let attempts = 0;
      const MAX_ATTEMPTS = 8;

      const connectToHost = () => {
        if (unmounted || syncedFromHost) return;
        const conn = peer.connect(hostPeerId, { reliable: true });
        hostConnRef.current = conn;

        conn.on('open', () => {
          if (unmounted || syncedFromHost) return;
          sendPacket(conn, { type: 'JOIN_REQUEST', player: selfPlayerRef.current });
        });

        conn.on('data', (raw) => {
          if (unmounted) return;
          const packet = raw as P2PPacket;
          if (!packet || typeof packet !== 'object') return;

          switch (packet.type) {
            case 'ROOM_STATE_SYNC': {
              if (!syncedFromHost) {
                syncedFromHost = true;
                if (retryTimer) {
                  clearInterval(retryTimer);
                  retryTimer = null;
                }
                setConnectionStatus('connected');
                addLocalSystemMsg(`Connected to Room ${normalizedCode}.`);
              }
              const incoming = packet.state;
              const next: RoomState = {
                ...incoming,
                players: {
                  ...incoming.players,
                  [selfIdRef.current]:
                    incoming.players[selfIdRef.current] ?? selfPlayerRef.current,
                },
              };
              stateRef.current = next;
              setRoomState(next);
              break;
            }
            case 'GAME_ACTION': {
              applyActionLocally(packet.action, packet.senderId, false);
              break;
            }
            case 'CHAT': {
              setMessages((prev) => {
                if (prev.some((m) => m.id === packet.message.id)) return prev;
                return [...prev.slice(-79), packet.message];
              });
              audioEngine.playUiPop(480);
              break;
            }
            case 'REACTION': {
              setReactions((prev) => [...prev.slice(-24), packet.reaction]);
              audioEngine.playUiPop(720);
              break;
            }
          }
        });

        conn.on('close', () => {
          if (unmounted) return;
          if (syncedFromHost) {
            setConnectionStatus('offline');
            addLocalSystemMsg('Disconnected from Host.');
          }
        });
      };

      peer.on('open', (id) => {
        if (unmounted) return;
        selfIdRef.current = id;
        setSelfId(id);
        setConnectionStatus('connecting');

        const me: Player = {
          id,
          name: initialName || 'Guest',
          avatar: initialAvatar,
          joinedAt: Date.now(),
          score: 0,
        };
        selfPlayerRef.current = me;

        const initialGuestState: RoomState = {
          ...stateRef.current,
          hostId: hostPeerId,
          players: { [id]: me },
        };
        stateRef.current = initialGuestState;
        setRoomState(initialGuestState);

        connectToHost();

        retryTimer = setInterval(() => {
          if (unmounted || syncedFromHost) {
            if (retryTimer) clearInterval(retryTimer);
            return;
          }
          attempts += 1;
          if (attempts >= MAX_ATTEMPTS) {
            if (retryTimer) clearInterval(retryTimer);
            retryTimer = null;
            setConnectionStatus('offline');
            return;
          }
          if (hostConnRef.current && hostConnRef.current.open) {
            sendPacket(hostConnRef.current, {
              type: 'JOIN_REQUEST',
              player: selfPlayerRef.current,
            });
          } else {
            connectToHost();
          }
        }, 1500);
      });

      peer.on('error', (err) => {
        if (unmounted) return;
        if (err.type === 'peer-unavailable' && attempts >= MAX_ATTEMPTS) {
          setConnectionStatus('offline');
        }
      });
    }

    return () => {
      unmounted = true;
      if (retryTimer) clearInterval(retryTimer);
      guestConns.forEach((c) => {
        try {
          c.close();
        } catch {
          // Ignore
        }
      });
      guestConns.clear();
      try {
        hostConnRef.current?.close();
      } catch {
        // Ignore
      }
      hostConnRef.current = null;
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
      peerRef.current = null;
    };
  }, [
    normalizedCode,
    hostPeerId,
    isCreator,
    initialName,
    initialAvatar,
    retryNonce,
    applyActionLocally,
    broadcastPacket,
    broadcastState,
  ]);

  useEffect(() => {
    const timer = setInterval(() => {
      const cutoff = Date.now() - 3200;
      setReactions((prev) => prev.filter((r) => r.timestamp > cutoff));
    }, 600);
    return () => clearInterval(timer);
  }, []);

  const isHost = isCreator || roomState.hostId === selfId;
  const isConnected = connectionStatus === 'connected';

  const playerList = useMemo(() => {
    return Object.values(roomState.players).sort((a, b) => a.joinedAt - b.joinedAt);
  }, [roomState.players]);

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const msg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: selfIdRef.current,
        senderName: selfPlayerRef.current.name,
        avatar: selfPlayerRef.current.avatar,
        text: trimmed.slice(0, 280),
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev.slice(-79), msg]);
      broadcastPacket({ type: 'CHAT', message: msg });
      audioEngine.playUiPop(540);
    },
    [broadcastPacket]
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      const rx: EmojiReaction = {
        id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: selfIdRef.current,
        senderName: selfPlayerRef.current.name,
        emoji,
        x: 12 + Math.random() * 76,
        timestamp: Date.now(),
      };
      setReactions((prev) => [...prev.slice(-24), rx]);
      broadcastPacket({ type: 'REACTION', reaction: rx });
      audioEngine.playUiPop(740);
    },
    [broadcastPacket]
  );

  const dispatchGameAction = useCallback(
    (action: GameActionPayload) => {
      const amHost = isCreator || stateRef.current.hostId === selfIdRef.current;
      applyActionLocally(action, selfIdRef.current, amHost);
      broadcastPacket({ type: 'GAME_ACTION', action, senderId: selfIdRef.current });
    },
    [isCreator, applyActionLocally, broadcastPacket]
  );

  const subscribeGameAction = useCallback(
    (handler: (action: GameActionPayload, senderPeerId: string) => void) => {
      actionListenersRef.current.add(handler);
      return () => {
        actionListenersRef.current.delete(handler);
      };
    },
    []
  );

  const updateLocalProfile = useCallback(
    (name: string, avatar: AvatarId) => {
      const updated: Player = {
        ...selfPlayerRef.current,
        name: name.trim() || selfPlayerRef.current.name,
        avatar,
      };
      selfPlayerRef.current = updated;
      setRoomState((prev) => {
        const next = {
          ...prev,
          players: { ...prev.players, [updated.id]: updated },
        };
        if (isCreator) {
          queueMicrotask(() => broadcastState(next));
        }
        return next;
      });
      if (!isCreator) {
        broadcastPacket({ type: 'PROFILE_UPDATE', player: updated });
      }
    },
    [isCreator, broadcastPacket, broadcastState]
  );

  const addBot = useCallback(() => {
    setRoomState((prev) => {
      if (!isCreator && prev.hostId !== selfIdRef.current) return prev;
      const count = Object.keys(prev.players).length;
      if (count >= 5) return prev;

      const BOT_NAMES = ['Vikram (AI)', 'Aanya (AI)', 'Rohan (AI)', 'Kabir (AI)'];
      const existingNames = new Set(Object.values(prev.players).map((p) => p.name));
      const botName = BOT_NAMES.find((n) => !existingNames.has(n)) ?? `Bot ${count} (AI)`;
      const usedAvatars = new Set(Object.values(prev.players).map((p) => p.avatar));
      const avatar = ([0, 1, 2, 3, 4, 5, 6, 7] as AvatarId[]).find((a) => !usedAvatars.has(a)) ?? 0;

      const botId = `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const bot: Player = {
        id: botId,
        name: botName,
        avatar,
        joinedAt: Date.now(),
        score: 0,
        isBot: true,
      };
      const next: RoomState = {
        ...prev,
        players: { ...prev.players, [botId]: bot },
      };
      queueMicrotask(() => broadcastState(next));
      return next;
    });
  }, [isCreator, broadcastState]);

  const removeBot = useCallback(
    (botId: string) => {
      setRoomState((prev) => {
        if (!isCreator && prev.hostId !== selfIdRef.current) return prev;
        if (!prev.players[botId]?.isBot) return prev;
        const nextPlayers = { ...prev.players };
        delete nextPlayers[botId];
        const next: RoomState = { ...prev, players: nextPlayers };
        queueMicrotask(() => broadcastState(next));
        return next;
      });
    },
    [isCreator, broadcastState]
  );

  return {
    roomCode: normalizedCode,
    selfId,
    isConnected,
    connectionStatus,
    retryConnection,
    isHost,
    roomState,
    playerList,
    messages,
    reactions,
    sendChat,
    sendReaction,
    dispatchGameAction,
    subscribeGameAction,
    updateLocalProfile,
    addBot,
    removeBot,
  };
}
