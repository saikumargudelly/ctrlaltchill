'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createMessageId,
  createRoomBroadcastChannel,
  fetchRoomSnapshot,
  getHostPeerId,
  getOrCreateSessionGuestId,
  normalizeRoomCode,
  postClaimHost,
  postGuestAction,
  postHostHeartbeat,
  postHostSync,
  postKickPlayer,
  postLeaveRoom,
  type ConnectionStatus,
  type InboxItem,
  type RoomPacket,
  type RoomPacketBody,
  type SignalingStatus,
  type SyncedRoomState,
} from '@/lib/webrtc';
import { audioEngine } from '@/lib/audio';
import { getActiveTurnIndex, togglePlayerReady } from '@/lib/roomHud';
import type {
  ActiveGame,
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
    board: Array.from({ length: rows }, () => Array(cols).fill(0)),
    turnIndex: 0,
    moves: 0,
    isDraw: false,
    progress: {},
    log: [`Round ${round} started. Drop discs turn-by-turn — first to connect 4 wins.`],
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

function createInitialRoomState(selfId: string, activeGame: ActiveGame = 'snakes'): RoomState {
  return {
    activeGame,
    hostId: selfId,
    turnStartedAt: Date.now(),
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
  signalingStatus: SignalingStatus;
  kickedNotice: string | null;
  retryConnection: () => void;
  claimHost: () => void;
  leaveRoom: () => Promise<void>;
  kickPlayer: (targetId: string) => Promise<void>;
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
  toggleReady: () => void;
  addBot: () => void;
  removeBot: (botId: string) => void;
}

export function useRoomSync(
  roomCode: string,
  initialName: string,
  initialAvatar: AvatarId,
  isCreator = false,
  initialGame: ActiveGame = 'snakes'
): RoomSyncContext {
  const router = useRouter();
  const normalizedCode = normalizeRoomCode(roomCode);
  const hostPeerId = useMemo(() => getHostPeerId(normalizedCode), [normalizedCode]);

  const [isHostMode, setIsHostMode] = useState(isCreator);
  const [selfId, setSelfId] = useState<string>(() =>
    isCreator ? hostPeerId : getOrCreateSessionGuestId(normalizedCode)
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [signalingStatus, setSignalingStatus] = useState<SignalingStatus>('retrying');
  const [kickedNotice, setKickedNotice] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [roomState, setRoomState] = useState<RoomState>(() =>
    createInitialRoomState(hostPeerId, initialGame)
  );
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

  const bcRef = useRef<BroadcastChannel | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const processedInboxIdsRef = useRef<Set<string>>(new Set());
  const removedPlayerIdsRef = useRef<Set<string>>(new Set());
  const localVersionRef = useRef<number>(0);
  const lastInboxIdRef = useRef<string>('');
  const pendingPostCountRef = useRef<number>(0);
  const lastActivityAtRef = useRef<number>(Date.now());
  const isPollingRef = useRef<boolean>(false);
  const isExitingRef = useRef<boolean>(false);
  const lastHostSyncAtRef = useRef<number>(0);
  const hostReadyRef = useRef<boolean>(false);
  const stateRef = useRef<RoomState>(roomState);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const selfIdRef = useRef<string>(selfId);
  const selfPlayerRef = useRef<Player>({
    id: selfId,
    name: initialName,
    avatar: initialAvatar,
    joinedAt: Date.now(),
    score: 0,
  });
  const actionListenersRef = useRef<Set<(action: GameActionPayload, senderPeerId: string) => void>>(new Set());

  // Always keep refs synchronous with latest render state so 800ms intervals never read stale closures
  stateRef.current = roomState;
  messagesRef.current = messages;

  const markMessageSeen = useCallback((messageId: string): boolean => {
    const seen = seenMessageIdsRef.current;
    if (seen.has(messageId)) return false;
    seen.add(messageId);
    if (seen.size > 500) {
      const oldest = seen.values().next().value;
      if (oldest) seen.delete(oldest);
    }
    return true;
  }, []);

  const broadcastPacket = useCallback(
    (body: RoomPacketBody) => {
      const packet: RoomPacket = {
        ...body,
        messageId: createMessageId(),
        senderId: selfIdRef.current,
      };
      markMessageSeen(packet.messageId);
      try {
        bcRef.current?.postMessage(packet);
      } catch {
        // Ignore BroadcastChannel errors
      }
      if (!isHostMode && body.type !== 'ROOM_STATE_SYNC') {
        lastActivityAtRef.current = Date.now();
        pendingPostCountRef.current += 1;
        void postGuestAction(normalizedCode, selfIdRef.current, body)
          .then((res) => {
            if (res.ok && typeof res.version === 'number') {
              localVersionRef.current = Math.max(localVersionRef.current, res.version);
              lastActivityAtRef.current = Date.now();
            }
          })
          .finally(() => {
            pendingPostCountRef.current = Math.max(0, pendingPostCountRef.current - 1);
          });
      }
    },
    [isHostMode, normalizedCode, markMessageSeen]
  );

  const broadcastState = useCallback(
    (next: RoomState) => {
      if (!isHostMode) return;
      const synced: SyncedRoomState = {
        ...next,
        chatMessages: messagesRef.current.slice(-50),
      };
      broadcastPacket({ type: 'ROOM_STATE_SYNC', state: synced });
      lastHostSyncAtRef.current = Date.now();
      lastActivityAtRef.current = Date.now();
      pendingPostCountRef.current += 1;
      void postHostSync(
        normalizedCode,
        selfIdRef.current,
        synced,
        Array.from(removedPlayerIdsRef.current)
      )
        .then((res) => {
          if (res.ok && typeof res.version === 'number') {
            localVersionRef.current = Math.max(localVersionRef.current, res.version);
          }
        })
        .finally(() => {
          pendingPostCountRef.current = Math.max(0, pendingPostCountRef.current - 1);
        });
    },
    [isHostMode, normalizedCode, broadcastPacket]
  );

  const retryConnection = useCallback(() => {
    localVersionRef.current = 0;
    setConnectionStatus('connecting');
    setSignalingStatus('retrying');
    setRetryNonce((n) => n + 1);
  }, []);

  const claimHost = useCallback(() => {
    try {
      sessionStorage.setItem(`isRoomCreator:${normalizedCode}`, 'true');
      localStorage.setItem('unwind_host_room', normalizedCode);
    } catch {
      // Ignore storage errors
    }
    void postClaimHost(normalizedCode, hostPeerId);
    setSelfId(hostPeerId);
    selfIdRef.current = hostPeerId;
    setConnectionStatus('connecting');
    setSignalingStatus('retrying');
    setIsHostMode(true);
    setRetryNonce((n) => n + 1);
  }, [normalizedCode, hostPeerId]);

  const applyActionLocally = useCallback(
    (action: GameActionPayload, senderPeerId: string, shouldBroadcastHostState: boolean) => {
      actionListenersRef.current.forEach((fn) => fn(action, senderPeerId));

      setRoomState((prev) => {
        const withTurnTimestamp = (candidate: RoomState): RoomState => {
          if (candidate === prev) return candidate;
          const turnChanged =
            candidate.activeGame !== prev.activeGame ||
            getActiveTurnIndex(candidate) !== getActiveTurnIndex(prev);
          return turnChanged ? { ...candidate, turnStartedAt: Date.now() } : candidate;
        };

        let next: RoomState = prev;

        switch (action.type) {
          case 'SWITCH_GAME': {
            const resetPatch: Partial<RoomState> =
              action.game === 'snakes'
                ? { snakes: createInitialSnakesState() }
                : action.game === 'ludo'
                ? { ludo: createInitialLudoState(prev.ludo.tokenCount) }
                : action.game === 'uno'
                ? { uno: createInitialUnoState() }
                : action.game === 'dots'
                ? { dots: createInitialDotsState() }
                : action.game === 'connect4'
                ? { connect4: createInitialConnectFourState() }
                : action.game === 'bingo'
                ? { bingo: createInitialBingoState() }
                : action.game === 'sos'
                ? { sos: createInitialSosState() }
                : action.game === 'donkey'
                ? { donkey: createInitialDonkeyState() }
                : action.game === 'mahabharata'
                ? { mahabharata: createInitialMahabharataState(prev.mahabharata.chitsPerSet) }
                : {};
            next = withTurnTimestamp({
              ...prev,
              ...resetPatch,
              activeGame: action.game,
            });
            break;
          }
          case 'SNAKES_SYNC': {
            return withTurnTimestamp({
              ...prev,
              snakes: action.snakes,
              players: action.players ?? prev.players,
            });
          }
          case 'LUDO_SYNC': {
            return withTurnTimestamp({
              ...prev,
              ludo: action.ludo,
              players: action.players ?? prev.players,
            });
          }
          case 'UNO_SYNC': {
            return withTurnTimestamp({
              ...prev,
              uno: action.uno,
              players: action.players ?? prev.players,
            });
          }
          case 'DOTS_SYNC': {
            return withTurnTimestamp({
              ...prev,
              dots: action.dots,
              players: action.players ?? prev.players,
            });
          }
          case 'C4_SYNC': {
            return withTurnTimestamp({
              ...prev,
              connect4: action.connect4,
              players: action.players ?? prev.players,
            });
          }
          case 'BINGO_SYNC': {
            return withTurnTimestamp({
              ...prev,
              bingo: action.bingo,
              players: action.players ?? prev.players,
            });
          }
          case 'SOS_SYNC': {
            return withTurnTimestamp({
              ...prev,
              sos: action.sos,
              players: action.players ?? prev.players,
            });
          }
          case 'DONKEY_SYNC': {
            return withTurnTimestamp({
              ...prev,
              donkey: action.donkey,
              players: action.players ?? prev.players,
            });
          }
          case 'MAHA_SYNC': {
            return withTurnTimestamp({
              ...prev,
              mahabharata: action.mahabharata,
              players: action.players ?? prev.players,
            });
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

  // Auto-sync Host state & chat to /api/room/[code] whenever players, gameState, or messages change
  useEffect(() => {
    if (!isHostMode || !hostReadyRef.current || isExitingRef.current) return;
    const synced: SyncedRoomState = {
      ...roomState,
      chatMessages: messages.slice(-50),
    };
    lastHostSyncAtRef.current = Date.now();
    lastActivityAtRef.current = Date.now();
    pendingPostCountRef.current += 1;
    void postHostSync(
      normalizedCode,
      selfIdRef.current,
      synced,
      Array.from(removedPlayerIdsRef.current)
    )
      .then((res) => {
        if (res.ok && typeof res.version === 'number') {
          localVersionRef.current = Math.max(localVersionRef.current, res.version);
        }
      })
      .finally(() => {
        pendingPostCountRef.current = Math.max(0, pendingPostCountRef.current - 1);
      });
  }, [roomState, messages, isHostMode, normalizedCode]);

  // Initialize /api/room/[code] relay + BroadcastChannel dual-channel room sync
  useEffect(() => {
    let unmounted = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    hostReadyRef.current = false;

    const myId = isHostMode
      ? hostPeerId
      : getOrCreateSessionGuestId(normalizedCode);
    selfIdRef.current = myId;
    setSelfId(myId);

    const me: Player = {
      id: myId,
      name: initialName || (isHostMode ? 'Host' : 'Guest'),
      avatar: initialAvatar,
      joinedAt: Date.now(),
      score: 0,
    };
    selfPlayerRef.current = me;

    const bc = createRoomBroadcastChannel(normalizedCode);
    bcRef.current = bc;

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
      setMessages((prev) => {
        const next = [...prev.slice(-79), msg];
        messagesRef.current = next;
        return next;
      });
      return msg;
    };

    const mergeChatMessages = (incomingMsgs?: ChatMessage[]) => {
      if (!incomingMsgs || incomingMsgs.length === 0) return;
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const added = incomingMsgs.filter((m) => !existingIds.has(m.id));
        if (added.length === 0) return prev;
        const merged = [...prev, ...added].sort((a, b) => a.timestamp - b.timestamp);
        const sliced = merged.slice(-80);
        messagesRef.current = sliced;
        return sliced;
      });
    };

    const processHostPayload = (payload: RoomPacketBody, senderId: string) => {
      if (unmounted || !payload || typeof payload !== 'object') return;
      switch (payload.type) {
        case 'JOIN_REQUEST': {
          removedPlayerIdsRef.current.delete(payload.player.id);
          const prev = stateRef.current;
          const isNew = !prev.players[payload.player.id];
          const next: RoomState = {
            ...prev,
            hostId: selfIdRef.current,
            players: { ...prev.players, [payload.player.id]: payload.player },
          };
          stateRef.current = next;
          setRoomState(next);

          if (isNew && payload.player.id !== selfIdRef.current) {
            addLocalSystemMsg(`${payload.player.name} joined the table`);
            audioEngine.playUiPop(620);
          }
          broadcastState(next);
          break;
        }
        case 'PROFILE_UPDATE': {
          const prev = stateRef.current;
          const next: RoomState = {
            ...prev,
            players: { ...prev.players, [payload.player.id]: payload.player },
          };
          stateRef.current = next;
          setRoomState(next);
          broadcastState(next);
          break;
        }
        case 'PLAYER_LEFT': {
          removedPlayerIdsRef.current.add(payload.playerId);
          const prev = stateRef.current;
          const leaving = prev.players[payload.playerId];
          if (!leaving) return;
          const nextPlayers = { ...prev.players };
          delete nextPlayers[payload.playerId];
          const next: RoomState = {
            ...prev,
            players: nextPlayers,
          };
          stateRef.current = next;
          setRoomState(next);
          addLocalSystemMsg(`${leaving.name} left the table.`);
          broadcastState(next);
          break;
        }
        case 'GAME_ACTION': {
          applyActionLocally(payload.action, senderId, true);
          break;
        }
        case 'CHAT_MESSAGE': {
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.message.id)) return prev;
            const next = [...prev.slice(-79), payload.message];
            messagesRef.current = next;
            return next;
          });
          audioEngine.playUiPop(480);
          break;
        }
        case 'REACTION': {
          setReactions((prev) => [...prev.slice(-24), payload.reaction]);
          audioEngine.playUiPop(720);
          break;
        }
      }
    };

    const sseConnectedRef = { current: false };
    const createSSEManager = (onSyncEvent: (rawData: string) => void) => {
      let es: EventSource | null = null;
      let recycleTimer: ReturnType<typeof setTimeout> | null = null;
      let isRecycling = false;

      const clearRecycleTimer = () => {
        if (recycleTimer) {
          clearTimeout(recycleTimer);
          recycleTimer = null;
        }
      };

      const close = () => {
        clearRecycleTimer();
        sseConnectedRef.current = false;
        if (es) {
          try {
            es.close();
          } catch {
            // Ignore
          }
          es = null;
        }
      };

      const open = () => {
        if (unmounted || isExitingRef.current || typeof EventSource === 'undefined') return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        if (Date.now() - lastActivityAtRef.current > 90_000) return;
        if (es) return;
        isRecycling = false;
        try {
          es = new EventSource(`/api/room/${encodeURIComponent(normalizedCode)}/events`);
          es.addEventListener('ready', () => {
            sseConnectedRef.current = true;
          });
          es.addEventListener('sync', (ev) => {
            if (!unmounted && !isExitingRef.current) {
              onSyncEvent((ev as MessageEvent<string>).data ?? '');
            }
          });
          es.addEventListener('recycle', () => {
            isRecycling = true;
            close();
            if (
              !unmounted &&
              !isExitingRef.current &&
              (typeof document === 'undefined' || document.visibilityState === 'visible') &&
              Date.now() - lastActivityAtRef.current <= 90_000
            ) {
              recycleTimer = setTimeout(() => {
                recycleTimer = null;
                open();
              }, 150);
            }
          });
          es.onerror = () => {
            if (isRecycling) return;
            close();
          };
        } catch {
          close();
        }
      };

      const idleCheck = setInterval(() => {
        if (unmounted || isExitingRef.current) return;
        if (Date.now() - lastActivityAtRef.current > 90_000) {
          close();
        } else if (
          (typeof document === 'undefined' || document.visibilityState === 'visible') &&
          !es &&
          !recycleTimer
        ) {
          open();
        }
      }, 10_000);

      return {
        open,
        close: () => {
          clearInterval(idleCheck);
          close();
        },
        pauseForHidden: close,
      };
    };

    const getAdaptivePollDelayMs = (): number => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return 6000;
      }
      if (sseConnectedRef.current) {
        return 4000;
      }
      const idleMs = Date.now() - lastActivityAtRef.current;
      if (idleMs < 8000) return 750;
      if (idleMs <= 25000) return 1800;
      return 3000;
    };

    const processHostInbox = (inbox?: InboxItem[]) => {
      if (!inbox || inbox.length === 0) return;
      for (const item of inbox) {
        lastInboxIdRef.current = item.id;
        if (processedInboxIdsRef.current.has(item.id)) continue;
        processedInboxIdsRef.current.add(item.id);
        if (processedInboxIdsRef.current.size > 500) {
          const oldest = processedInboxIdsRef.current.values().next().value;
          if (oldest) processedInboxIdsRef.current.delete(oldest);
        }
        if (item.senderId === selfIdRef.current) continue;
        lastActivityAtRef.current = Date.now();
        processHostPayload(item.payload, item.senderId);
      }
    };

    if (isHostMode) {
      const initialNext: RoomState = {
        ...stateRef.current,
        hostId: myId,
        players: { ...stateRef.current.players, [myId]: me },
      };
      stateRef.current = initialNext;
      setRoomState(initialNext);
      setConnectionStatus('connecting');
      setSignalingStatus('retrying');

      if (bc) {
        bc.onmessage = (ev: MessageEvent<RoomPacket>) => {
          const pkt = ev.data;
          if (!pkt || pkt.senderId === selfIdRef.current) return;
          if (!markMessageSeen(pkt.messageId)) return;
          processHostPayload(pkt, pkt.senderId);
        };
      }

      const initialSynced: SyncedRoomState = {
        ...initialNext,
        chatMessages: messagesRef.current.slice(-60),
      };
      lastHostSyncAtRef.current = Date.now();

      const adoptServerPlayers = (serverState?: SyncedRoomState | null) => {
        if (!serverState?.players) return;
        const serverPlayers = serverState.players;
        const localPlayers = stateRef.current.players;
        const missing = Object.entries(serverPlayers).filter(
          ([pid, p]) =>
            p &&
            !p.isBot &&
            !localPlayers[pid] &&
            !removedPlayerIdsRef.current.has(pid)
        );
        if (
          missing.length > 0 ||
          Object.keys(serverPlayers).length > Object.keys(localPlayers).length
        ) {
          const merged: Record<string, Player> = { ...localPlayers };
          for (const [pid, p] of Object.entries(serverPlayers)) {
            if (p && !removedPlayerIdsRef.current.has(pid) && !merged[pid]) {
              merged[pid] = p;
            }
          }
          const next: RoomState = { ...stateRef.current, players: merged };
          stateRef.current = next;
          setRoomState(next);
        }
      };

      void postHostSync(
        normalizedCode,
        myId,
        initialSynced,
        Array.from(removedPlayerIdsRef.current)
      ).then((res) => {
        if (unmounted) return;
        if (res.ok) {
          hostReadyRef.current = true;
          if (typeof res.version === 'number') {
            localVersionRef.current = Math.max(localVersionRef.current, res.version);
          }
          setConnectionStatus('connected');
          setSignalingStatus('ready');
          adoptServerPlayers(res.state);
          processHostInbox(res.inbox);
        } else {
          setSignalingStatus('retrying');
        }
      });

      const runHostPoll = async () => {
        if (unmounted) return;
        if (!isPollingRef.current) {
          isPollingRef.current = true;
          const controller = new AbortController();
          const abortTimer = setTimeout(() => controller.abort(), 4500);
          try {
            const snapshot = await fetchRoomSnapshot(
              normalizedCode,
              localVersionRef.current,
              lastInboxIdRef.current,
              controller.signal,
              myId
            );
            if (unmounted || isExitingRef.current) return;

            if (snapshot && snapshot.exists) {
              if (!hostReadyRef.current) {
                hostReadyRef.current = true;
                setConnectionStatus('connected');
                setSignalingStatus('ready');
              }
              if (
                !snapshot.unchanged &&
                pendingPostCountRef.current === 0 &&
                snapshot.version > localVersionRef.current
              ) {
                localVersionRef.current = snapshot.version;
                lastActivityAtRef.current = Date.now();
                adoptServerPlayers(snapshot.state);
              }
              if (snapshot.inbox && snapshot.inbox.length > 0) {
                processHostInbox(snapshot.inbox);
              }
              if (Date.now() - lastHostSyncAtRef.current > 8000) {
                lastHostSyncAtRef.current = Date.now();
                void postHostHeartbeat(normalizedCode);
              }
            } else if (snapshot && !snapshot.exists) {
              const synced: SyncedRoomState = {
                ...stateRef.current,
                chatMessages: messagesRef.current.slice(-50),
              };
              lastHostSyncAtRef.current = Date.now();
              const res = await postHostSync(
                normalizedCode,
                myId,
                synced,
                Array.from(removedPlayerIdsRef.current)
              );
              if (!unmounted && res.ok) {
                hostReadyRef.current = true;
                if (typeof res.version === 'number') {
                  localVersionRef.current = Math.max(localVersionRef.current, res.version);
                }
                setConnectionStatus('connected');
                setSignalingStatus('ready');
              }
            }
          } finally {
            clearTimeout(abortTimer);
            isPollingRef.current = false;
          }
        }
        if (!unmounted) {
          pollTimer = setTimeout(() => void runHostPoll(), getAdaptivePollDelayMs());
        }
      };

      const hostSSE = createSSEManager((raw) => {
        try {
          const parsed = JSON.parse(raw) as { type?: string; version?: number };
          if (
            parsed.type === 'INBOX' ||
            (typeof parsed.version === 'number' && parsed.version > localVersionRef.current)
          ) {
            void runHostPoll();
          }
        } catch {
          void runHostPoll();
        }
      });

      const onHostVisibility = () => {
        if (unmounted) return;
        if (document.visibilityState === 'hidden') {
          hostSSE.pauseForHidden();
        } else if (document.visibilityState === 'visible') {
          hostSSE.open();
          if (pollTimer) clearTimeout(pollTimer);
          void runHostPoll();
        }
      };
      hostSSE.open();
      document.addEventListener('visibilitychange', onHostVisibility);
      pollTimer = setTimeout(() => void runHostPoll(), getAdaptivePollDelayMs());

      return () => {
        unmounted = true;
        hostReadyRef.current = false;
        hostSSE.close();
        document.removeEventListener('visibilitychange', onHostVisibility);
        if (pollTimer) clearTimeout(pollTimer);
        if (bc) {
          bc.onmessage = null;
          bc.close();
        }
        bcRef.current = null;
      };
    }

    // Guest Loop
    let hasSyncedOnce = false;
    let notFoundCount = 0;

    const initialGuestState: RoomState = {
      ...stateRef.current,
      hostId: hostPeerId,
      players: { [myId]: me },
    };
    stateRef.current = initialGuestState;
    setRoomState(initialGuestState);
    setConnectionStatus('connecting');
    setSignalingStatus('retrying');

    const applyIncomingState = (incoming: SyncedRoomState, version?: number) => {
      if (typeof version === 'number') {
        if (version <= localVersionRef.current) return;
        localVersionRef.current = version;
      }
      if (!hasSyncedOnce) {
        hasSyncedOnce = true;
        setConnectionStatus('connected');
        setSignalingStatus('ready');
        addLocalSystemMsg(`Connected to Room ${normalizedCode}.`);
      }
      const serverPlayers = incoming.players ?? {};
      const next: RoomState = {
        ...incoming,
        players:
          Object.keys(serverPlayers).length > 0
            ? serverPlayers
            : { [selfIdRef.current]: selfPlayerRef.current },
      };
      stateRef.current = next;
      setRoomState(next);
      mergeChatMessages(incoming.chatMessages);

      // Seamless Host Migration if this guest was promoted to Host
      if (incoming.hostId === selfIdRef.current && !isHostMode) {
        try {
          sessionStorage.setItem(`isRoomCreator:${normalizedCode}`, 'true');
          localStorage.setItem('unwind_host_room', normalizedCode);
        } catch {
          // Ignore storage errors
        }
        setIsHostMode(true);
      }
    };

    if (bc) {
      bc.onmessage = (ev: MessageEvent<RoomPacket>) => {
        const pkt = ev.data;
        if (unmounted || !pkt || pkt.senderId === selfIdRef.current) return;
        if (!markMessageSeen(pkt.messageId)) return;
        switch (pkt.type) {
          case 'ROOM_STATE_SYNC':
            applyIncomingState(pkt.state);
            break;
          case 'GAME_ACTION':
            applyActionLocally(pkt.action, pkt.senderId, false);
            break;
          case 'CHAT_MESSAGE':
            mergeChatMessages([pkt.message]);
            audioEngine.playUiPop(480);
            break;
          case 'REACTION':
            setReactions((prev) => [...prev.slice(-24), pkt.reaction]);
            audioEngine.playUiPop(720);
            break;
        }
      };
    }

    const sendJoinRequest = async () => {
      const res = await postGuestAction(normalizedCode, myId, {
        type: 'JOIN_REQUEST',
        player: selfPlayerRef.current,
      });
      if (unmounted) return;
      if (res.ok) {
        notFoundCount = 0;
        if (res.state) {
          applyIncomingState(res.state, res.version);
        } else {
          setConnectionStatus('connected');
          setSignalingStatus('ready');
        }
      } else if (res.status === 404) {
        notFoundCount += 1;
        if (notFoundCount >= 3 && !hasSyncedOnce) {
          setConnectionStatus('offline');
          setSignalingStatus('offline');
        }
      }
    };

    void sendJoinRequest();

    const runGuestPoll = async () => {
      if (unmounted) return;
      if (!isPollingRef.current) {
        isPollingRef.current = true;
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 4500);
        try {
          const snapshot = await fetchRoomSnapshot(
            normalizedCode,
            localVersionRef.current,
            '',
            controller.signal,
            myId
          );
          if (unmounted || isExitingRef.current) return;

          if (snapshot?.kicked) {
            setKickedNotice('YOU WERE REMOVED BY THE HOST');
            setConnectionStatus('offline');
            setSignalingStatus('offline');
            isExitingRef.current = true;
            setTimeout(() => router.push('/'), 1500);
            return;
          }

          if (!snapshot || !snapshot.exists) {
            notFoundCount += 1;
            if (notFoundCount >= 3) {
              setConnectionStatus('offline');
              setSignalingStatus('offline');
            }
          } else {
            notFoundCount = 0;
            if (!hasSyncedOnce) {
              void sendJoinRequest();
            }
            if (
              !snapshot.unchanged &&
              pendingPostCountRef.current === 0 &&
              snapshot.state &&
              snapshot.version > localVersionRef.current
            ) {
              lastActivityAtRef.current = Date.now();
              applyIncomingState(snapshot.state, snapshot.version);
            }
          }
        } finally {
          clearTimeout(abortTimer);
          isPollingRef.current = false;
        }
      }
      if (!unmounted) {
        pollTimer = setTimeout(() => void runGuestPoll(), getAdaptivePollDelayMs());
      }
    };

    const guestSSE = createSSEManager((raw) => {
      try {
        const parsed = JSON.parse(raw) as { type?: string; version?: number };
        if (
          parsed.type === 'STATE' &&
          typeof parsed.version === 'number' &&
          parsed.version > localVersionRef.current
        ) {
          void runGuestPoll();
        }
      } catch {
        void runGuestPoll();
      }
    });

    const onGuestVisibility = () => {
      if (unmounted) return;
      if (document.visibilityState === 'hidden') {
        guestSSE.pauseForHidden();
      } else if (document.visibilityState === 'visible') {
        guestSSE.open();
        if (pollTimer) clearTimeout(pollTimer);
        void runGuestPoll();
      }
    };
    guestSSE.open();
    document.addEventListener('visibilitychange', onGuestVisibility);
    pollTimer = setTimeout(() => void runGuestPoll(), getAdaptivePollDelayMs());

    return () => {
      unmounted = true;
      guestSSE.close();
      document.removeEventListener('visibilitychange', onGuestVisibility);
      if (pollTimer) clearTimeout(pollTimer);
      if (bc) {
        bc.onmessage = null;
        bc.close();
      }
      bcRef.current = null;
    };
  }, [
    normalizedCode,
    hostPeerId,
    isHostMode,
    initialName,
    initialAvatar,
    retryNonce,
    router,
    markMessageSeen,
    applyActionLocally,
    broadcastState,
  ]);

  useEffect(() => {
    const timer = setInterval(() => {
      const cutoff = Date.now() - 3200;
      setReactions((prev) => prev.filter((r) => r.timestamp > cutoff));
    }, 600);
    return () => clearInterval(timer);
  }, []);

  const isHost = isHostMode || roomState.hostId === selfId;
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
      broadcastPacket({ type: 'CHAT_MESSAGE', message: msg });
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
      const amHost = isHostMode || stateRef.current.hostId === selfIdRef.current;
      applyActionLocally(action, selfIdRef.current, amHost);
      broadcastPacket({ type: 'GAME_ACTION', action });
    },
    [isHostMode, applyActionLocally, broadcastPacket]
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
        if (isHostMode) {
          queueMicrotask(() => broadcastState(next));
        }
        return next;
      });
      if (!isHostMode) {
        broadcastPacket({ type: 'PROFILE_UPDATE', player: updated });
      }
    },
    [isHostMode, broadcastPacket, broadcastState]
  );

  const toggleReady = useCallback(() => {
    const latestMe = stateRef.current.players[selfIdRef.current] ?? selfPlayerRef.current;
    const updated: Player = togglePlayerReady(latestMe);
    selfPlayerRef.current = updated;
    setRoomState((prev) => {
      const next = {
        ...prev,
        players: { ...prev.players, [updated.id]: updated },
      };
      if (isHostMode) {
        queueMicrotask(() => broadcastState(next));
      }
      return next;
    });
    if (!isHostMode) {
      broadcastPacket({ type: 'PROFILE_UPDATE', player: updated });
    }
    audioEngine.playUiPop(updated.ready ? 640 : 440);
  }, [isHostMode, broadcastPacket, broadcastState]);

  const addBot = useCallback(() => {
    setRoomState((prev) => {
      if (!isHostMode && prev.hostId !== selfIdRef.current) return prev;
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
  }, [isHostMode, broadcastState]);

  const removeBot = useCallback(
    (botId: string) => {
      setRoomState((prev) => {
        if (!isHostMode && prev.hostId !== selfIdRef.current) return prev;
        if (!prev.players[botId]?.isBot) return prev;
        const nextPlayers = { ...prev.players };
        delete nextPlayers[botId];
        const next: RoomState = { ...prev, players: nextPlayers };
        queueMicrotask(() => broadcastState(next));
        return next;
      });
    },
    [isHostMode, broadcastState]
  );

  const leaveRoom = useCallback(async () => {
    isExitingRef.current = true;
    hostReadyRef.current = false;
    await postLeaveRoom(normalizedCode, selfIdRef.current);
    try {
      sessionStorage.removeItem(`isRoomCreator:${normalizedCode}`);
      sessionStorage.removeItem(`bootGame:${normalizedCode}`);
      sessionStorage.removeItem(`unwind_guest_id:${normalizedCode}`);
      if (localStorage.getItem('unwind_host_room') === normalizedCode) {
        localStorage.removeItem('unwind_host_room');
      }
    } catch {
      // Ignore storage errors
    }
    router.push('/');
  }, [normalizedCode, router]);

  const kickPlayer = useCallback(
    async (targetId: string) => {
      if (!isHostMode && stateRef.current.hostId !== selfIdRef.current) return;
      if (targetId === selfIdRef.current) return;
      removedPlayerIdsRef.current.add(targetId);
      const res = await postKickPlayer(normalizedCode, selfIdRef.current, targetId);
      if (res.ok && res.state) {
        if (typeof res.version === 'number') {
          localVersionRef.current = Math.max(localVersionRef.current, res.version);
        }
        const next: RoomState = {
          ...res.state,
          players: res.state.players ?? {},
        };
        stateRef.current = next;
        setRoomState(next);
        try {
          bcRef.current?.postMessage({
            type: 'ROOM_STATE_SYNC',
            state: res.state,
            messageId: createMessageId(),
            senderId: selfIdRef.current,
          } satisfies RoomPacket);
        } catch {
          // Ignore
        }
      }
    },
    [isHostMode, normalizedCode]
  );

  return {
    roomCode: normalizedCode,
    selfId,
    isConnected,
    connectionStatus,
    signalingStatus,
    kickedNotice,
    retryConnection,
    claimHost,
    leaveRoom,
    kickPlayer,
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
    toggleReady,
    addBot,
    removeBot,
  };
}
