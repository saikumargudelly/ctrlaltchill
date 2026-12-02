'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createP2PRoom, electHost, type RoomChannels } from '@/lib/webrtc';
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
  initialAvatar: AvatarId
): RoomSyncContext {
  const [selfId, setSelfId] = useState<string>('local-pending');
  const [isConnected, setIsConnected] = useState(false);
  const [roomState, setRoomState] = useState<RoomState>(() => createInitialRoomState('local-pending'));
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-sys',
      senderId: 'system',
      senderName: 'Tabletop',
      avatar: 0,
      text: `Room ${roomCode.toUpperCase()} opened. Share the code to invite up to 5 players.`,
      timestamp: Date.now(),
      system: true,
    },
  ]);
  const [reactions, setReactions] = useState<EmojiReaction[]>([]);

  const channelsRef = useRef<RoomChannels | null>(null);
  const stateRef = useRef<RoomState>(roomState);
  const selfIdRef = useRef<string>(selfId);
  const selfPlayerRef = useRef<Player>({
    id: 'local-pending',
    name: initialName,
    avatar: initialAvatar,
    joinedAt: Date.now(),
    score: 0,
  });
  const actionListenersRef = useRef<Set<(action: GameActionPayload, senderPeerId: string) => void>>(new Set());

  useEffect(() => {
    stateRef.current = roomState;
  }, [roomState]);

  const broadcastState = useCallback((next: RoomState, target?: string) => {
    const channels = channelsRef.current;
    if (!channels) return;
    channels.stateSync.send(next, target ? { target } : undefined).catch(() => { });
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

  // Initialize Trystero room
  useEffect(() => {
    const channels = createP2PRoom(roomCode);
    channelsRef.current = channels;
    let unmounted = false;

    const addSystemMsg = (text: string) => {
      setMessages((prev) => [
        ...prev.slice(-79),
        {
          id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderId: 'system',
          senderName: 'Tabletop',
          avatar: 0,
          text,
          timestamp: Date.now(),
          system: true,
        },
      ]);
    };

    channels.room.getSelf().then((self) => {
      if (unmounted) return;
      const myId = self.peerId;
      selfIdRef.current = myId;
      setSelfId(myId);
      setIsConnected(!channels.isOfflineFallback);

      if (channels.isOfflineFallback) {
        addSystemMsg(
          'HTTP LAN detected (crypto.subtle requires HTTPS or localhost). Running in Local Solo + AI Bot mode.'
        );
      }

      const me: Player = {
        id: myId,
        name: initialName || 'Guest',
        avatar: initialAvatar,
        joinedAt: Date.now(),
        score: 0,
      };
      selfPlayerRef.current = me;

      setRoomState((prev) => {
        const players = { ...prev.players, [myId]: me };
        const hostId = electHost(players, myId);
        return { ...prev, players, hostId };
      });

      channels.presence.send({ player: me }).catch(() => { });
    });

    const unsubJoin = channels.room.onPeerJoin(({ peerId }) => {
      channels.presence.send({ player: selfPlayerRef.current }, { target: peerId }).catch(() => { });
      if (stateRef.current.hostId === selfIdRef.current) {
        broadcastState(stateRef.current, peerId);
      }
    });

    const unsubLeave = channels.room.onPeerLeave(({ peerId }) => {
      setRoomState((prev) => {
        const leaving = prev.players[peerId];
        if (!leaving) return prev;
        const nextPlayers = { ...prev.players };
        delete nextPlayers[peerId];
        const nextHost = electHost(nextPlayers, selfIdRef.current);
        addSystemMsg(`${leaving.name} left the table.`);
        return { ...prev, players: nextPlayers, hostId: nextHost };
      });
    });

    const unsubPresence = channels.presence.onMessage(({ player }) => {
      setRoomState((prev) => {
        const isNew = !prev.players[player.id];
        const nextPlayers = { ...prev.players, [player.id]: player };
        const nextHost = electHost(nextPlayers, selfIdRef.current);
        if (isNew && player.id !== selfIdRef.current) {
          addSystemMsg(`${player.name} joined the table.`);
          audioEngine.playUiPop(620);
        }
        return { ...prev, players: nextPlayers, hostId: nextHost };
      });
    });

    const unsubState = channels.stateSync.onMessage((incoming) => {
      setRoomState((prev) => {
        const mergedPlayers = {
          ...incoming.players,
          [selfIdRef.current]: prev.players[selfIdRef.current] ?? selfPlayerRef.current,
        };
        const hostId = electHost(mergedPlayers, selfIdRef.current);
        return {
          ...incoming,
          players: mergedPlayers,
          hostId,
        };
      });
    });

    const unsubChat = channels.chat.onMessage((msg) => {
      setMessages((prev) => [...prev.slice(-79), msg]);
      audioEngine.playUiPop(480);
    });

    const unsubReaction = channels.reaction.onMessage((rx) => {
      setReactions((prev) => [...prev.slice(-24), rx]);
      audioEngine.playUiPop(720);
    });

    const unsubGame = channels.gameAction.onMessage((action, ctx) => {
      const amHost = stateRef.current.hostId === selfIdRef.current;
      applyActionLocally(action, ctx.peerId, amHost);
    });

    return () => {
      unmounted = true;
      unsubJoin();
      unsubLeave();
      unsubPresence();
      unsubState();
      unsubChat();
      unsubReaction();
      unsubGame();
      channels.room.leave().catch(() => { });
      channelsRef.current = null;
    };
  }, [roomCode, initialName, initialAvatar, applyActionLocally, broadcastState]);

  useEffect(() => {
    const timer = setInterval(() => {
      const cutoff = Date.now() - 3200;
      setReactions((prev) => prev.filter((r) => r.timestamp > cutoff));
    }, 600);
    return () => clearInterval(timer);
  }, []);

  const isHost = roomState.hostId === selfId;

  const playerList = useMemo(() => {
    return Object.values(roomState.players).sort((a, b) => a.joinedAt - b.joinedAt);
  }, [roomState.players]);

  const sendChat = useCallback((text: string) => {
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
    channelsRef.current?.chat.send(msg).catch(() => { });
    audioEngine.playUiPop(540);
  }, []);

  const sendReaction = useCallback((emoji: string) => {
    const rx: EmojiReaction = {
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: selfIdRef.current,
      senderName: selfPlayerRef.current.name,
      emoji,
      x: 12 + Math.random() * 76,
      timestamp: Date.now(),
    };
    setReactions((prev) => [...prev.slice(-24), rx]);
    channelsRef.current?.reaction.send(rx).catch(() => { });
    audioEngine.playUiPop(740);
  }, []);

  const dispatchGameAction = useCallback(
    (action: GameActionPayload) => {
      const amHost = stateRef.current.hostId === selfIdRef.current;
      applyActionLocally(action, selfIdRef.current, amHost);
      channelsRef.current?.gameAction.send(action).catch(() => { });
    },
    [applyActionLocally]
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

  const updateLocalProfile = useCallback((name: string, avatar: AvatarId) => {
    const updated: Player = {
      ...selfPlayerRef.current,
      name: name.trim() || selfPlayerRef.current.name,
      avatar,
    };
    selfPlayerRef.current = updated;
    setRoomState((prev) => ({
      ...prev,
      players: { ...prev.players, [updated.id]: updated },
    }));
    channelsRef.current?.presence.send({ player: updated }).catch(() => { });
  }, []);

  const addBot = useCallback(() => {
    setRoomState((prev) => {
      if (prev.hostId !== selfIdRef.current) return prev;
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
  }, [broadcastState]);

  const removeBot = useCallback(
    (botId: string) => {
      setRoomState((prev) => {
        if (prev.hostId !== selfIdRef.current) return prev;
        if (!prev.players[botId]?.isBot) return prev;
        const nextPlayers = { ...prev.players };
        delete nextPlayers[botId];
        const next: RoomState = { ...prev, players: nextPlayers };
        queueMicrotask(() => broadcastState(next));
        return next;
      });
    },
    [broadcastState]
  );

  return {
    roomCode: roomCode.toUpperCase(),
    selfId,
    isConnected,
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
