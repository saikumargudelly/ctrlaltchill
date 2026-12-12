'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, RotateCcw, Trophy, Zap } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialSnakesState } from '@/hooks/useRoomSync';
import type { AvatarId, SabotageCard, SnakesJump, SnakesState } from '@/types/game';
import { TactileDice } from '@/components/shared/TactileDice';
import { audioEngine } from '@/lib/audio';
import { resetDiceHistory, rollFairDice } from '@/lib/dice';

interface SnakesLaddersProps {
  sync: RoomSyncContext;
}

const CANVAS_SIZE = 700;

const PAWN_COLORS: Record<AvatarId, [string, string]> = {
  0: ['#E5A93B', '#8A6118'],
  1: ['#C93B3B', '#7A1F1F'],
  2: ['#2E8B57', '#174D30'],
  3: ['#805AD5', '#4B3185'],
  4: ['#2B6CB0', '#173C63'],
  5: ['#E5A93B', '#8A6118'],
  6: ['#C93B3B', '#7A1F1F'],
  7: ['#2E8B57', '#174D30'],
};

const CARD_LABELS: Record<SabotageCard, { title: string; desc: string }> = {
  drop_snake: { title: 'Drop snake', desc: 'Place a 12-tile snake ahead of the leader' },
  swap_seats: { title: 'Swap seats', desc: 'Swap tiles with any opponent' },
  loaded_3: { title: 'Loaded +3', desc: 'Add +3 to your next roll' },
};

/**
 * Returns (col 0..9, row 0..9 from top) and pixel center (0..700) for tile 1..100.
 */
function tileToCoords(tile: number): { col: number; row: number; x: number; y: number } {
  const clamped = Math.max(1, Math.min(100, tile));
  const zero = clamped - 1;
  const rowFromBottom = Math.floor(zero / 10);
  const row = 9 - rowFromBottom;
  const inRow = zero % 10;
  const col = rowFromBottom % 2 === 0 ? inRow : 9 - inRow;
  const cell = CANVAS_SIZE / 10;
  return { col, row, x: col * cell + cell / 2, y: row * cell + cell / 2 };
}

interface SnakePoint {
  x: number;
  y: number;
}

function computeSnakeSpine(
  fromTile: number,
  toTile: number,
  snakeIdx: number,
  bitePhase = 0,
  segments = 18
): SnakePoint[] {
  const a = tileToCoords(fromTile);
  const b = tileToCoords(toTile);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ampBase = Math.min(28, len * 0.14) * (snakeIdx % 2 === 0 ? 1 : -1);

  const pts: SnakePoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    // Resting snakes have bitePhase = 0 (100% still); only writhing snakes pass non-zero bitePhase
    const wave =
      Math.sin(t * Math.PI * 2.5 + bitePhase + snakeIdx * 1.4) *
      (ampBase + (bitePhase > 0 ? 8 : 0)) *
      envelope;
    pts.push({
      x: a.x + dx * t + nx * wave,
      y: a.y + dy * t + ny * wave,
    });
  }
  return pts;
}

interface ActiveChoreo {
  playerId: string;
  kind: 'hop' | 'snake' | 'ladder';
  startTime: number;
  duration: number;
  fromTile: number;
  toTile: number;
  jumpIdx: number;
}

interface TileRipple {
  x: number;
  y: number;
  r: number;
  color: string;
  life: number;
}

interface TrailSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

export function SnakesLadders({ sync }: SnakesLaddersProps) {
  const snakesState = sync.roomState.snakes;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rolling, setRolling] = useState(false);
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [hoveredTile, setHoveredTile] = useState<number | null>(null);
  const hoveredTileRef = useRef<number | null>(null);
  hoveredTileRef.current = hoveredTile;

  // Animation refs for 60fps choreography
  const prevPositionsRef = useRef<Record<string, number>>({});
  const lastAnimatedMoveIdRef = useRef<string>('');
  const turnAdvancePendingRef = useRef<boolean>(false);
  const choreoRef = useRef<Record<string, ActiveChoreo>>({});
  const ripplesRef = useRef<TileRipple[]>([]);
  const sparksRef = useRef<TrailSpark[]>([]);

  const activePlayer = sync.playerList[snakesState.turnIndex % Math.max(1, sync.playerList.length)];
  const activePlayerId = activePlayer?.id;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isMyTurn = activePlayerId === sync.selfId && !snakesState.winnerId;

  // Soft two-tone chime when local player's turn starts
  const prevTurnIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      activePlayerId &&
      prevTurnIdRef.current !== activePlayerId &&
      activePlayerId === sync.selfId &&
      !snakesState.winnerId
    ) {
      audioEngine.playTurnAlert();
    }
    prevTurnIdRef.current = activePlayerId;
  }, [activePlayerId, sync.selfId, snakesState.winnerId]);

  // Host-Driven Automated AI Bot Turns (800ms delay, stable primitive deps)
  useEffect(() => {
    if (!sync.isHost || snakesState.winnerId) return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curSnakes = stateRef.current.snakes;
      const curSync = syncRef.current;
      const botId = activePlayerId;
      const card = curSnakes.cards[botId];
      if (card) {
        if (card === 'loaded_3' || card === 'drop_snake') {
          curSync.dispatchGameAction({ type: 'SNAKES_PLAY_CARD', playerId: botId, card });
        } else if (card === 'swap_seats') {
          const myPos = curSnakes.positions[botId] ?? 1;
          const leader = curSync.playerList
            .filter((p) => p.id !== botId)
            .sort((a, b) => (curSnakes.positions[b.id] ?? 1) - (curSnakes.positions[a.id] ?? 1))[0];
          if (leader && (curSnakes.positions[leader.id] ?? 1) > myPos + 8) {
            curSync.dispatchGameAction({
              type: 'SNAKES_PLAY_CARD',
              playerId: botId,
              card,
              targetId: leader.id,
            });
          }
        }
      }
      curSync.dispatchGameAction({ type: 'SNAKES_ROLL', playerId: botId });
    }, 800);

    return () => clearTimeout(timer);
  }, [
    sync.isHost,
    activePlayerId,
    activePlayerIsBot,
    snakesState.winnerId,
    snakesState.turnIndex,
    snakesState.globalTurns,
  ]);

  // Detect position changes to trigger hop / snake-slide / ladder-climb choreography
  useEffect(() => {
    const moveKey = `${snakesState.globalTurns}:${snakesState.turnIndex}:${JSON.stringify(snakesState.positions)}`;
    if (lastAnimatedMoveIdRef.current === moveKey) return;
    lastAnimatedMoveIdRef.current = moveKey;

    const now = performance.now();
    sync.playerList.forEach((p) => {
      const target = snakesState.positions[p.id] ?? 1;
      const prev = prevPositionsRef.current[p.id] ?? 1;
      if (prev === target) return;

      const snakeIdx = snakesState.snakes.findIndex((s) => s.to === target && s.from >= prev);
      const ladderIdx = snakesState.ladders.findIndex((l) => l.to === target && l.from <= target);

      if (snakeIdx !== -1 && target < prev) {
        audioEngine.playSnakeSlide();
        choreoRef.current[p.id] = {
          playerId: p.id,
          kind: 'snake',
          startTime: now,
          duration: 800,
          fromTile: snakesState.snakes[snakeIdx].from,
          toTile: target,
          jumpIdx: snakeIdx,
        };
      } else if (ladderIdx !== -1 && target - prev > 8) {
        audioEngine.playLadderClimb();
        choreoRef.current[p.id] = {
          playerId: p.id,
          kind: 'ladder',
          startTime: now,
          duration: 550,
          fromTile: snakesState.ladders[ladderIdx].from,
          toTile: target,
          jumpIdx: ladderIdx,
        };
      } else {
        const steps = Math.max(1, Math.abs(target - prev));
        choreoRef.current[p.id] = {
          playerId: p.id,
          kind: 'hop',
          startTime: now,
          duration: steps * 110,
          fromTile: prev,
          toTile: target,
          jumpIdx: 0,
        };
        for (let s = 0; s < Math.min(steps, 8); s++) {
          setTimeout(() => audioEngine.playPawnStep(s), s * 110);
        }
      }

      prevPositionsRef.current[p.id] = target;
    });
  }, [
    snakesState.positions,
    snakesState.snakes,
    snakesState.ladders,
    snakesState.globalTurns,
    snakesState.turnIndex,
    sync.playerList,
  ]);

  // Host-Authoritative Turn Resolution (unchanged rules)
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.snakes;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length === 0) return;

      if (action.type === 'SNAKES_RESET') {
        resetDiceHistory('snakes:');
        const fresh = createInitialSnakesState();
        players.forEach((p) => (fresh.positions[p.id] = 1));
        sync.dispatchGameAction({ type: 'SNAKES_SYNC', snakes: fresh });
        return;
      }

      if (action.type === 'SNAKES_PLAY_CARD') {
        const card = cur.cards[action.playerId];
        if (!card) return;
        const pName = s.players[action.playerId]?.name ?? 'Player';
        const nextPositions = { ...cur.positions };
        let nextSnakes = [...cur.snakes];
        const nextLoaded = { ...cur.loadedBonus };
        let logMsg = '';

        if (card === 'loaded_3') {
          nextLoaded[action.playerId] = true;
          logMsg = `${pName} activated LOADED +3 for next roll!`;
        } else if (card === 'swap_seats' && action.targetId && nextPositions[action.targetId]) {
          const myPos = nextPositions[action.playerId] ?? 1;
          const theirPos = nextPositions[action.targetId] ?? 1;
          nextPositions[action.playerId] = theirPos;
          nextPositions[action.targetId] = myPos;
          logMsg = `${pName} played SWAP SEATS with ${s.players[action.targetId]?.name}!`;
        } else if (card === 'drop_snake') {
          const sorted = [...players].sort(
            (a, b) => (nextPositions[b.id] ?? 1) - (nextPositions[a.id] ?? 1)
          );
          const leader = sorted.find((p) => p.id !== action.playerId) ?? sorted[0];
          const leaderPos = nextPositions[leader.id] ?? 1;
          const head = Math.min(98, leaderPos + 4);
          const tail = Math.max(2, head - 12);
          nextSnakes = [...nextSnakes, { from: head, to: tail, temp: true }];
          logMsg = `${pName} dropped a 12-tile Trap Snake at ${head}!`;
        }

        sync.dispatchGameAction({
          type: 'SNAKES_SYNC',
          snakes: {
            ...cur,
            positions: nextPositions,
            snakes: nextSnakes,
            loadedBonus: nextLoaded,
            cards: { ...cur.cards, [action.playerId]: null },
            log: [...cur.log.slice(-15), logMsg],
          },
        });
        return;
      }

      if (action.type === 'SNAKES_ROLL') {
        if (cur.winnerId || turnAdvancePendingRef.current) return;
        const expectedPlayer = players[cur.turnIndex % players.length];
        if (!expectedPlayer || expectedPlayer.id !== action.playerId) return;

        const baseRoll = rollFairDice(`snakes:${action.playerId}`);
        const hasLoaded = Boolean(cur.loadedBonus[action.playerId]);
        const roll = baseRoll + (hasLoaded ? 3 : 0);

        // Three consecutive 6s cancels the third roll and passes turn
        if (baseRoll === 6 && cur.consecutiveSixes >= 2) {
          sync.dispatchGameAction({
            type: 'SNAKES_SYNC',
            snakes: {
              ...cur,
              lastRoll: baseRoll,
              consecutiveSixes: 0,
              turnIndex: (cur.turnIndex + 1) % players.length,
              globalTurns: cur.globalTurns + 1,
              loadedBonus: { ...cur.loadedBonus, [action.playerId]: false },
              log: [
                ...cur.log.slice(-12),
                `${expectedPlayer.name} rolled three 6s — turn forfeited!`,
              ],
            },
          });
          return;
        }

        const nextPositions = { ...cur.positions };
        const startPos = nextPositions[action.playerId] ?? 1;
        const rawTarget = startPos + roll;

        // Exact-100 Hold Rule: overshoot holds steady at startPos and passes turn after 700ms
        if (rawTarget > 100) {
          const needed = 100 - startPos;
          const holdMsg = `NEED EXACT ${needed} TO FINISH — TURN PASSED`;
          const holdState: SnakesState = {
            ...cur,
            positions: nextPositions,
            lastRoll: baseRoll,
            consecutiveSixes: 0,
            loadedBonus: { ...cur.loadedBonus, [action.playerId]: false },
            shiftBanner: undefined,
            log: [
              ...cur.log.slice(-12),
              `${expectedPlayer.name} rolled ${baseRoll}${hasLoaded ? '+3' : ''}: ${holdMsg}`,
            ],
          };
          turnAdvancePendingRef.current = true;
          sync.dispatchGameAction({ type: 'SNAKES_SYNC', snakes: holdState });

          setTimeout(() => {
            turnAdvancePendingRef.current = false;
            const latest = stateRef.current;
            const latestPlayers = Object.values(latest.players).sort(
              (a, b) => a.joinedAt - b.joinedAt
            );
            if (latestPlayers.length === 0 || latest.snakes.winnerId) return;
            sync.dispatchGameAction({
              type: 'SNAKES_SYNC',
              snakes: {
                ...latest.snakes,
                turnIndex: (latest.snakes.turnIndex + 1) % latestPlayers.length,
                globalTurns: latest.snakes.globalTurns + 1,
              },
            });
          }, 700);
          return;
        }

        let landed = rawTarget;

        const logs = [
          ...cur.log.slice(-12),
          `${expectedPlayer.name} rolled ${baseRoll}${hasLoaded ? '+3' : ''} → ${landed}`,
        ];

        // Exact 100 wins immediately without running snake/ladder checks
        if (landed !== 100) {
          const ladderHit = cur.ladders.find((l) => l.from === landed);
          const snakeHit = cur.snakes.find((sn) => sn.from === landed);
          if (ladderHit) {
            landed = ladderHit.to;
            logs.push(`🪜 ${expectedPlayer.name} climbed Ladder to ${landed}!`);
          } else if (snakeHit) {
            landed = snakeHit.to;
            logs.push(`🐍 ${expectedPlayer.name} slid down Snake to ${landed}!`);
          }
        }

        nextPositions[action.playerId] = landed;

        if (landed !== 1 && landed !== 100) {
          players.forEach((other) => {
            if (other.id !== action.playerId && (nextPositions[other.id] ?? 1) === landed) {
              const kicked = Math.max(1, landed - 8);
              nextPositions[other.id] = kicked;
              logs.push(`💥 KNOCKED BACK! ${other.name} kicked to ${kicked}!`);
            }
          });
        }

        const nextCards = { ...cur.cards };
        if (cur.sabotageTiles.includes(landed) && !nextCards[action.playerId]) {
          const pool: SabotageCard[] = ['drop_snake', 'swap_seats', 'loaded_3'];
          const drawn = pool[Math.floor(Math.random() * pool.length)];
          nextCards[action.playerId] = drawn;
          logs.push(`🃏 ${expectedPlayer.name} drew ${CARD_LABELS[drawn].title}!`);
        }

        const nextGlobalTurns = cur.globalTurns + 1;
        const nextLadders: SnakesJump[] = cur.ladders;
        const nextSnakes: SnakesJump[] = cur.snakes;

        const gotSix = baseRoll === 6 && cur.consecutiveSixes < 2 && landed !== 100;
        const nextTurnIndex = gotSix ? cur.turnIndex : (cur.turnIndex + 1) % players.length;

        let winnerId = cur.winnerId;
        const nextPlayers = { ...s.players };
        if (landed === 100) {
          winnerId = action.playerId;
          if (nextPlayers[action.playerId]) {
            nextPlayers[action.playerId] = {
              ...nextPlayers[action.playerId],
              score: nextPlayers[action.playerId].score + 200,
            };
          }
          logs.push(`🏆 ${expectedPlayer.name} reached Tile 100!`);
        }

        const nextState: SnakesState = {
          ...cur,
          positions: nextPositions,
          turnIndex: nextTurnIndex,
          lastRoll: baseRoll,
          consecutiveSixes: gotSix ? cur.consecutiveSixes + 1 : 0,
          globalTurns: nextGlobalTurns,
          ladders: nextLadders,
          snakes: nextSnakes,
          cards: nextCards,
          loadedBonus: { ...cur.loadedBonus, [action.playerId]: false },
          winnerId,
          shiftBanner: undefined,
          log: logs,
        };

        sync.dispatchGameAction({ type: 'SNAKES_SYNC', snakes: nextState, players: nextPlayers });
      }
    });
    return unsub;
  }, [sync]);

  // 60fps Canvas Render Loop: Living Cyber-Vipers, Illuminated Ladders, Ripples & Kinetic Pawns
  useEffect(() => {
    let animId = 0;

    const render = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const s = stateRef.current.snakes;
        const players = Object.values(stateRef.current.players).sort(
          (a, b) => a.joinedAt - b.joinedAt
        );
        const hov = hoveredTileRef.current;
        const hovIsJump =
          hov !== null &&
          (s.ladders.some((l) => l.from === hov) || s.snakes.some((sn) => sn.from === hov));

        ctx.save();
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

        // Rotating ambient aura on Tile 100
        const t100 = tileToCoords(100);
        ctx.save();
        ctx.translate(t100.x, t100.y);
        ctx.rotate(now * 0.0015);
        const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
        aura.addColorStop(0, 'rgba(250, 204, 21, 0.35)');
        aura.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 1. Clean Warm-Brass / Beechwood Architectural Ladders
        s.ladders.forEach((l, idx) => {
          const a = tileToCoords(l.from);
          const b = tileToCoords(l.to);
          const bx = b.x;
          const by = b.y;
          const dx = bx - a.x;
          const dy = by - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = (-dy / len) * 8.5;
          const ny = (dx / len) * 8.5;
          const rungs = Math.max(4, Math.floor(len / 24));
          const isHov = hov === l.from;

          const activeClimb = Object.values(choreoRef.current).find(
            (ch) => ch.kind === 'ladder' && ch.jumpIdx === idx && now - ch.startTime < ch.duration
          );
          const climbT = activeClimb
            ? Math.max(0, now - activeClimb.startTime) / activeClimb.duration
            : -1;

          ctx.save();
          ctx.globalAlpha = hovIsJump && !isHov ? 0.45 : 0.94;
          ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;

          ctx.strokeStyle = isHov ? '#F5CB73' : '#E5A93B';
          ctx.lineWidth = isHov ? 4.5 : 3.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x - nx, a.y - ny);
          ctx.lineTo(bx - nx, by - ny);
          ctx.moveTo(a.x + nx, a.y + ny);
          ctx.lineTo(bx + nx, by + ny);
          ctx.stroke();

          for (let r = 1; r <= rungs; r++) {
            const rt = r / (rungs + 1);
            const rx = a.x + dx * rt;
            const ry = a.y + dy * rt;
            const isLit = climbT >= 0 && Math.abs(rt - climbT) < 0.18;

            ctx.strokeStyle = isLit ? '#ECE8DD' : '#E5A93B';
            ctx.lineWidth = isLit ? 3.8 : 2.6;
            ctx.beginPath();
            ctx.moveTo(rx - nx, ry - ny);
            ctx.lineTo(rx + nx, ry + ny);
            ctx.stroke();
          }

          // Crisp anchor ring at ladder base with upward chevron
          ctx.fillStyle = '#18191D';
          ctx.strokeStyle = isHov ? '#DFC18A' : '#C8A265';
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          ctx.arc(a.x, a.y, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = isHov ? '#F4F4F5' : '#DFC18A';
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x - 3, a.y + 1.5);
          ctx.lineTo(a.x, a.y - 2);
          ctx.lineTo(a.x + 3, a.y + 1.5);
          ctx.stroke();
          ctx.restore();
        });

        // 2. Matte-Terracotta / Burgundy Snakes (100% still at rest; animate ONLY during 800ms bite & swallow)
        s.snakes.forEach((sn, idx) => {
          const activeBite = Object.values(choreoRef.current).find(
            (ch) => ch.kind === 'snake' && ch.jumpIdx === idx && now - ch.startTime < ch.duration
          );
          const biteElapsed = activeBite ? Math.max(0, now - activeBite.startTime) : -1;
          const isLunge = biteElapsed >= 0 && biteElapsed < 200;
          const isSwallow = biteElapsed >= 200 && biteElapsed < 750;
          const swallowT = isSwallow ? (biteElapsed - 200) / 550 : -1;

          const bitePhase = isSwallow ? Math.sin((biteElapsed - 200) * 0.032) * 1.4 : 0;
          const pts = computeSnakeSpine(sn.from, sn.to, idx, bitePhase, 18);
          const limit = pts.length;
          const isHov = hov === sn.from;

          const swallowedPlayer = activeBite
            ? players.find((pl) => pl.id === activeBite.playerId)
            : undefined;
          const bulgeColor = swallowedPlayer
            ? PAWN_COLORS[swallowedPlayer.avatar]?.[0] ?? '#D49A3A'
            : '#D49A3A';

          ctx.save();
          ctx.globalAlpha = hovIsJump && !isHov ? 0.45 : 0.96;
          ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 3;

          for (let i = 0; i < limit - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const t = i / pts.length;
            const bulgeBoost =
              isSwallow && Math.abs(t - swallowT) < 0.14
                ? Math.cos(((t - swallowT) / 0.14) * (Math.PI / 2)) * 8
                : 0;
            const width = (1 - t * 0.78) * (isHov ? 11 : 9) + bulgeBoost;

            ctx.strokeStyle = isLunge
              ? '#E85656'
              : bulgeBoost > 3
              ? bulgeColor
              : sn.temp
              ? '#E5A93B'
              : '#C93B3B';
            ctx.lineWidth = width;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }

          // Sculpted Matte Viper Head
          const head = pts[0];
          const neck = pts[1];
          const headAngle = Math.atan2(head.y - neck.y, head.x - neck.x);
          const headScale = isLunge ? 1.4 : isHov ? 1.15 : 1;
          const jawOpen = isLunge ? 0.38 : 0;

          ctx.save();
          ctx.translate(head.x, head.y);
          ctx.rotate(headAngle);
          ctx.scale(headScale, headScale);

          ctx.save();
          ctx.rotate(jawOpen);
          ctx.fillStyle = '#7A2E2B';
          ctx.beginPath();
          ctx.moveTo(10, 1);
          ctx.lineTo(-4, 7.5);
          ctx.lineTo(-8, 1);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.rotate(-jawOpen);
          ctx.fillStyle = '#B84A46';
          ctx.strokeStyle = '#131416';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(12, 0);
          ctx.lineTo(-4, -8.5);
          ctx.lineTo(-8.5, 0);
          ctx.lineTo(-4, 6.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#F4F4F5';
          ctx.beginPath();
          ctx.arc(2, -3.5, 1.5, 0, Math.PI * 2);
          ctx.arc(2, 3, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.restore();

          // Crisp anchor ring & downward chevron at snake head tile
          const headAnchor = tileToCoords(sn.from);
          ctx.fillStyle = 'rgba(24, 25, 29, 0.85)';
          ctx.strokeStyle = sn.temp ? '#D49A3A' : '#B84A46';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(headAnchor.x, headAnchor.y + 11, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#ECEAE4';
          ctx.lineWidth = 1.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(headAnchor.x - 2.5, headAnchor.y + 9.5);
          ctx.lineTo(headAnchor.x, headAnchor.y + 12.5);
          ctx.lineTo(headAnchor.x + 2.5, headAnchor.y + 9.5);
          ctx.stroke();

          ctx.restore();
        });

        // 3. Tile Impact Ripples
        ripplesRef.current = ripplesRef.current.filter((rp) => rp.life > 0.05);
        ripplesRef.current.forEach((rp) => {
          rp.r += 1.2;
          rp.life *= 0.9;
          ctx.save();
          ctx.globalAlpha = rp.life * 0.65;
          ctx.strokeStyle = rp.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        });

        // 4. Trail Sparks (Snake slide / Ladder climb)
        sparksRef.current = sparksRef.current.filter((sp) => sp.life > 0.05);
        sparksRef.current.forEach((sp) => {
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.life *= 0.91;
          ctx.save();
          ctx.globalAlpha = sp.life;
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });

        // 5. Kinetic Metallic Pawns
        players.forEach((p) => {
          const finalTile = s.positions[p.id] ?? 1;
          const ch = choreoRef.current[p.id];
          let px = tileToCoords(finalTile).x;
          let py = tileToCoords(finalTile).y;
          let hopScale = 1;
          let hopLift = 0;

          if (ch && now - ch.startTime < ch.duration) {
            const elapsed = Math.max(0, now - ch.startTime);
            const t = Math.min(1, elapsed / ch.duration);
            if (ch.kind === 'snake') {
              // Phase 1 (0-200ms): pulled into mouth; Phase 2 (200-750ms): hidden inside swallow bulge; Phase 3 (750-800ms): spat onto tail
              if (elapsed < 200) {
                const headPos = tileToCoords(ch.fromTile);
                px = headPos.x;
                py = headPos.y;
                hopScale = Math.max(0.25, 1 - (elapsed / 200) * 0.75);
              } else if (elapsed < 750) {
                return; // Visible as colored swallow bulge inside snake body
              } else {
                const tailPos = tileToCoords(ch.toTile);
                px = tailPos.x;
                py = tailPos.y;
                hopScale = 1.15;
              }
            } else if (ch.kind === 'ladder') {
              const a = tileToCoords(ch.fromTile);
              const b = tileToCoords(ch.toTile);
              px = a.x + (b.x - a.x) * t;
              py = a.y + (b.y - a.y) * t;
              if (Math.random() > 0.35) {
                sparksRef.current.push({
                  x: px,
                  y: py,
                  vx: (Math.random() - 0.5) * 1.5,
                  vy: -1.5 - Math.random(),
                  color: '#FDE047',
                  life: 1,
                });
              }
            } else {
              // Step-by-step parabolic hop
              const totalSteps = Math.max(1, Math.abs(ch.toTile - ch.fromTile));
              const dir = ch.toTile > ch.fromTile ? 1 : -1;
              const stepProgress = t * totalSteps;
              const curStep = Math.floor(stepProgress);
              const subT = stepProgress - curStep;
              const c0 = tileToCoords(ch.fromTile + curStep * dir);
              const c1 = tileToCoords(ch.fromTile + Math.min(totalSteps, curStep + 1) * dir);
              px = c0.x + (c1.x - c0.x) * subT;
              py = c0.y + (c1.y - c0.y) * subT;
              const arc = Math.sin(subT * Math.PI);
              hopLift = arc * 12;
              hopScale = 1 + arc * 0.22;

              if (subT > 0.9 && Math.random() > 0.7) {
                ripplesRef.current.push({
                  x: c1.x,
                  y: c1.y,
                  r: 6,
                  color: PAWN_COLORS[p.avatar]?.[0] ?? '#FBBF24',
                  life: 1,
                });
              }
            }
          } else {
            // Offset cleanly (±8px) if multiple pawns share the same tile
            const sameTilePeers = players.filter((op) => (s.positions[op.id] ?? 1) === finalTile);
            if (sameTilePeers.length > 1) {
              const subIdx = sameTilePeers.findIndex((op) => op.id === p.id);
              const ang = (subIdx / sameTilePeers.length) * Math.PI * 2;
              px += Math.cos(ang) * 9;
              py += Math.sin(ang) * 9;
            }
          }

          const [cTop, cBot] = PAWN_COLORS[p.avatar] ?? PAWN_COLORS[0];
          const isTurnPawn = players[s.turnIndex % Math.max(1, players.length)]?.id === p.id;

          ctx.save();
          // Ground shadow
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.beginPath();
          ctx.ellipse(px, py + 13, 13 / hopScale, 6 / hopScale, 0, 0, Math.PI * 2);
          ctx.fill();

          // Animated breathing halo on active player's turn
          if (isTurnPawn && !s.winnerId) {
            const haloR = 17 + Math.sin(now * 0.006) * 2.5;
            ctx.strokeStyle = cTop;
            ctx.lineWidth = 2;
            ctx.globalAlpha = 0.65;
            ctx.beginPath();
            ctx.arc(px, py - hopLift, haloR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }

          // Physical 3D Layered Acrylic/Cast-Metal Pawn
          ctx.translate(px, py - hopLift);
          ctx.scale(hopScale, hopScale);
          ctx.shadowColor = 'rgba(0,0,0,0.75)';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 5;

          // Wide weighted base ring
          ctx.fillStyle = cBot;
          ctx.strokeStyle = '#09090B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 1.5, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Glossy dome
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          const grad = ctx.createRadialGradient(-4, -5, 1.5, 0, 0, 12.5);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.28, cTop);
          grad.addColorStop(1, cBot);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, -0.5, 11.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#09090B';
          ctx.font = '900 9.5px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(p.name.slice(0, 2).toUpperCase(), 0, 0);
          ctx.restore();
        });

        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const handleRoll = () => {
    if (!isMyTurn || rolling) return;
    setRolling(true);
    setTimeout(() => {
      setRolling(false);
      sync.dispatchGameAction({ type: 'SNAKES_ROLL', playerId: sync.selfId });
    }, 680);
  };

  const boardTiles = useMemo(() => {
    const tiles: { num: number; isSabotage: boolean }[] = [];
    for (let row = 0; row < 10; row++) {
      const rowFromBottom = 9 - row;
      for (let col = 0; col < 10; col++) {
        const inRow = rowFromBottom % 2 === 0 ? col : 9 - col;
        const num = rowFromBottom * 10 + inRow + 1;
        tiles.push({ num, isSabotage: snakesState.sabotageTiles.includes(num) });
      }
    }
    return tiles;
  }, [snakesState.sabotageTiles]);

  const hoveredJump = useMemo(() => {
    if (!hoveredTile) return null;
    const lad = snakesState.ladders.find((l) => l.from === hoveredTile);
    if (lad) return { kind: 'ladder' as const, ...lad };
    const snk = snakesState.snakes.find((s) => s.from === hoveredTile);
    if (snk) return { kind: 'snake' as const, ...snk };
    return null;
  }, [hoveredTile, snakesState.ladders, snakesState.snakes]);

  const myCard = snakesState.cards[sync.selfId];

  const hoveredCoords = hoveredTile ? tileToCoords(hoveredTile) : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-4 lg:flex-row lg:items-start lg:gap-6">
      {/* Left: 1998 PC Tabletop 10x10 Board */}
      <div className="retro-panel relative w-full min-w-0 max-w-[min(92vw,calc(100dvh-315px),520px)] overflow-hidden sm:max-w-[min(68vw,calc(100dvh-280px),560px)] lg:max-w-[min(46vw,calc(100dvh-165px),600px)]">
        <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
          <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
            SNAKES_LADDERS_100
          </span>
          {hoveredJump ? (
            <span className="font-pixel text-[9px] text-[#E5A93B]">
              {hoveredJump.kind === 'ladder' ? 'LADDER ' : 'VIPER '}
              {hoveredJump.from}→{hoveredJump.to}
            </span>
          ) : (
            <span className="font-mono text-[10px] text-[#9BB7D4]">10×10 GRID</span>
          )}
        </div>

        <div className="p-2 sm:p-2.5">
          {/* Backlit Dot-Matrix LCD Status Strip */}
          {!snakesState.winnerId && (
            <div className="retro-lcd mb-2 flex items-center justify-between px-2.5 py-1 text-[11px]">
              <span className="truncate font-pixel text-[10px] uppercase">
                ► {activePlayer?.isBot ? 'CPU: ' : ''}
                {(activePlayer?.name ?? '...').toUpperCase()} —{' '}
                {isMyTurn ? 'YOUR TURN' : activePlayer?.isBot ? 'ROLLING...' : 'WAIT'}
              </span>
              {snakesState.consecutiveSixes > 0 && (
                <span className="font-pixel text-[9px] text-[#E5A93B]">BONUS x6</span>
              )}
            </div>
          )}

          <div className="retro-well relative aspect-square w-full overflow-hidden">
            {/* 1998 PC 10x10 Beveled Tile Grid */}
            <div className="grid h-full w-full grid-cols-10 grid-rows-10">
              {boardTiles.map(({ num, isSabotage }) => {
                const isLadderStart = snakesState.ladders.some((l) => l.from === num);
                const isSnakeHead = snakesState.snakes.some((s) => s.from === num);
                const coords = tileToCoords(num);
                const inHoveredCrosshair =
                  hoveredCoords !== null &&
                  (coords.row === hoveredCoords.row || coords.col === hoveredCoords.col);

                return (
                  <div
                    key={num}
                    onMouseEnter={() => setHoveredTile(num)}
                    onMouseLeave={() => setHoveredTile(null)}
                    onClick={() => setHoveredTile((prev) => (prev === num ? null : num))}
                    style={{
                      backgroundColor:
                        num === 100
                          ? '#2F2817'
                          : num % 2 === 0
                          ? '#22252C'
                          : '#2B2F38',
                    }}
                    className={`relative flex flex-col justify-between border border-[#14161A] p-0.5 sm:p-1 ${
                      inHoveredCrosshair ? 'brightness-115' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-pixel text-[7px] leading-none sm:text-[9px] ${
                          num === 100
                            ? 'font-bold text-[#E5A93B]'
                            : isLadderStart
                            ? 'text-[#E5A93B]'
                            : isSnakeHead
                            ? 'text-[#E85656]'
                            : 'text-[#8C93A0]'
                        }`}
                      >
                        {num}
                      </span>
                      {num === 100 && <Crown className="h-2.5 w-2.5 text-[#E5A93B] sm:h-3 sm:w-3" />}
                    </div>
                    {isSabotage && (
                      <span className="self-end font-pixel text-[8px] leading-none text-[#E5A93B]">
                        ?
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 60fps Kinetic Canvas Overlay */}
            <canvas
              ref={canvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {/* Winner Overlay */}
            {snakesState.winnerId && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#121513]/95">
                <Trophy className="h-9 w-9 text-[#E5A93B]" />
                <h3 className="mt-2 font-pixel text-sm uppercase text-[#8CE070]">
                  {sync.roomState.players[snakesState.winnerId]?.name ?? 'Winner'} REACHED 100
                </h3>
                <button
                  onClick={() => sync.dispatchGameAction({ type: 'SNAKES_RESET' })}
                  className="retro-btn-amber mt-4 flex items-center gap-2 px-4 py-2 font-pixel text-[11px] uppercase"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>NEW BOARD</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Dock: Dice + Optional Tactical Card + Reshuffle */}
      <div className="flex w-full max-w-[min(92vw,560px)] shrink-0 flex-col gap-3 sm:max-w-[min(68vw,600px)] lg:w-[280px] lg:max-w-[280px]">
        <TactileDice
          value={snakesState.lastRoll}
          rolling={rolling}
          canRoll={isMyTurn}
          onRoll={handleRoll}
          turnPlayerName={activePlayer?.name ?? 'Waiting'}
          bonusActive={snakesState.consecutiveSixes > 0}
          actionLog={snakesState.log}
        />

        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="flex items-center gap-1.5 font-pixel text-[10px] uppercase text-[#E6E8EC]">
              <Zap className="h-3 w-3 text-[#E5A93B]" />
              TACTICAL_CARD
            </span>
            <button
              onClick={() => sync.dispatchGameAction({ type: 'SNAKES_RESET' })}
              className="flex items-center gap-1 font-pixel text-[9px] uppercase text-[#C2C7D0] hover:text-[#E5A93B]"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>RESET</span>
            </button>
          </div>

          <div className="p-2.5 sm:p-3">
            {myCard ? (
              <div className="retro-well space-y-2 p-2.5">
                <p className="font-pixel text-[10px] uppercase text-[#E5A93B]">
                  {CARD_LABELS[myCard].title}
                </p>
                <p className="text-xs text-[#C2C7D0]">{CARD_LABELS[myCard].desc}</p>
                {myCard === 'swap_seats' && swapPickerOpen ? (
                  <div className="space-y-1">
                    {sync.playerList
                      .filter((p) => p.id !== sync.selfId)
                      .map((opp) => (
                        <button
                          key={opp.id}
                          onClick={() => {
                            setSwapPickerOpen(false);
                            sync.dispatchGameAction({
                              type: 'SNAKES_PLAY_CARD',
                              playerId: sync.selfId,
                              card: myCard,
                              targetId: opp.id,
                            });
                          }}
                          className="retro-btn block w-full px-2.5 py-1.5 text-left text-xs text-[#E6E8EC]"
                        >
                          Swap with {opp.name} ({snakesState.positions[opp.id] ?? 1})
                        </button>
                      ))}
                  </div>
                ) : (
                  <button
                    disabled={!isMyTurn}
                    onClick={() => {
                      if (myCard === 'swap_seats') {
                        setSwapPickerOpen(true);
                      } else {
                        sync.dispatchGameAction({
                          type: 'SNAKES_PLAY_CARD',
                          playerId: sync.selfId,
                          card: myCard,
                        });
                      }
                    }}
                    className="retro-btn-amber w-full py-1.5 font-pixel text-[10px] uppercase disabled:opacity-40"
                  >
                    PLAY CARD
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#8C93A0]">
                Land on a ? tile to draw a card.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
