'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialLudoState } from '@/hooks/useRoomSync';
import type { LudoState, LudoToken } from '@/types/game';
import { TactileDice } from '@/components/shared/TactileDice';
import { audioEngine } from '@/lib/audio';
import { resetDiceHistory, rollFairDice } from '@/lib/dice';

interface LudoBlitzProps {
  sync: RoomSyncContext;
}

const COLORS = ['#D9534F', '#3D9970', '#D49A3A', '#4A77B5', '#8C7AE6'];
const CELL = 40; // 15 * 40 = 600px

// Classic 52-square clockwise outer path (row, col) on a 15x15 grid
const OUTER_PATH_52: [number, number][] = [
  // Top-Left arm (Crimson starts at index 0: row 6, col 1)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Up into Top arm
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  // Down Top arm (Emerald starts at index 13: row 1, col 8)
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right into Right arm
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  // Left along Right arm (Amber starts at index 26: row 8, col 13)
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Down into Bottom arm
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  // Up Bottom arm (Blue starts at index 39: row 13, col 6)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left into Left arm
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

// 5-square Home-Stretch columns for the 4 corners
const HOME_STRETCH_4: [number, number][][] = [
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]], // Crimson (Top-Left)
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]], // Emerald (Top-Right)
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]], // Amber (Bottom-Right)
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]], // Blue (Bottom-Left)
];

// 4 Corner Yard origins (row, col of 6x6 yard)
const YARD_ORIGINS: [number, number][] = [
  [0, 0], // Top-Left Crimson
  [0, 9], // Top-Right Emerald
  [9, 9], // Bottom-Right Amber
  [9, 0], // Bottom-Left Blue
];

// 8 Safe Star indices on 52-tile track (4 starts + 4 opposing stars)
const SAFE_STAR_52 = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const START_ARROWS_4 = ['→', '↓', '←', '↑'];

// 5-Wing Boxed Pentagon-Cross coordinate helper (when 5 players are active)
function get5WingSquareCoords(globalIdx: number): { x: number; y: number; angle: number } {
  const arm = Math.floor(globalIdx / 12);
  const step = globalIdx % 12;
  const baseAngle = (arm / 5) * Math.PI * 2 - Math.PI / 2;
  const perp = baseAngle + Math.PI / 2;

  // Boxed 3-wide arm: steps 0..4 go inward on left lane, 5 is tip, 6..10 go outward on right lane, 11 is bridge
  let radial = 135;
  let lateral = 0;
  if (step <= 4) {
    radial = 135 + step * 26;
    lateral = -26;
  } else if (step === 5) {
    radial = 135 + 5 * 26;
    lateral = 0;
  } else if (step <= 10) {
    radial = 135 + (10 - step) * 26;
    lateral = 26;
  } else {
    radial = 122;
    lateral = 40;
  }

  return {
    x: 300 + Math.cos(baseAngle) * radial + Math.cos(perp) * lateral,
    y: 300 + Math.sin(baseAngle) * radial + Math.sin(perp) * lateral,
    angle: (baseAngle * 180) / Math.PI,
  };
}

function get5WingHomeStretch(arm: number, step: number): { x: number; y: number; angle: number } {
  const baseAngle = (arm / 5) * Math.PI * 2 - Math.PI / 2;
  const radial = 215 - step * 26;
  return {
    x: 300 + Math.cos(baseAngle) * radial,
    y: 300 + Math.sin(baseAngle) * radial,
    angle: (baseAngle * 180) / Math.PI,
  };
}

export function LudoBlitz({ sync }: LudoBlitzProps) {
  const ludo = sync.roomState.ludo;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const [rolling, setRolling] = useState(false);
  const [captureFlash, setCaptureFlash] = useState(false);
  const [passBanner, setPassBanner] = useState<string | null>(null);
  const [hoveredPawn, setHoveredPawn] = useState<{
    pid: string;
    armIdx: number;
    ti: number;
    progress: number;
  } | null>(null);
  // Step-by-step hopping display progress per player+token
  const [displayProg, setDisplayProg] = useState<Record<string, number>>({});

  const isFivePlayer = sync.playerList.length >= 5;
  const totalOuter = isFivePlayer ? 60 : 52;
  const tokenCount = ludo.tokenCount ?? 4;

  const activePlayer = sync.playerList[ludo.turnIndex % Math.max(1, sync.playerList.length)];
  const activePlayerId = activePlayer?.id;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isMyTurn = activePlayerId === sync.selfId && !ludo.winnerId;

  // Soft two-tone chime when local player's turn starts
  const prevTurnIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (activePlayerId && prevTurnIdRef.current !== activePlayerId && activePlayerId === sync.selfId && !ludo.winnerId) {
      audioEngine.playTurnAlert();
    }
    prevTurnIdRef.current = activePlayerId;
  }, [activePlayerId, sync.selfId, ludo.winnerId]);

  const getPlayerTokens = (pid: string): LudoToken[] => {
    const existing = ludo.tokens[pid];
    if (existing && existing.length === tokenCount) return existing;
    return Array.from({ length: tokenCount }, () => ({
      progress: -1,
      shielded: false,
    }));
  };

  // Show 750ms "No 6 — Turn Passed" status indicator when a turn auto-passes
  useEffect(() => {
    const lastLog = ludo.log[ludo.log.length - 1] ?? '';
    if (lastLog.includes('No 6 — Turn Passed')) {
      setPassBanner('No 6 — Turn Passed');
      const t = setTimeout(() => setPassBanner(null), 750);
      return () => clearTimeout(t);
    }
  }, [ludo.log]);

  // Step-by-step square hopping animation (100ms per box)
  useEffect(() => {
    const intervals: ReturnType<typeof setInterval>[] = [];

    sync.playerList.forEach((p) => {
      const toks = ludo.tokens[p.id];
      if (!toks) return;
      toks.forEach((tok, ti) => {
        const key = `${p.id}:${ti}`;
        setDisplayProg((prev) => {
          const cur = prev[key] ?? tok.progress;
          if (cur === tok.progress) return prev;
          if (tok.progress === -1 || cur === -1 || Math.abs(tok.progress - cur) > 12) {
            return { ...prev, [key]: tok.progress };
          }

          let step = 0;
          const diff = Math.abs(tok.progress - cur);
          const dir = tok.progress > cur ? 1 : -1;
          const iv = setInterval(() => {
            step++;
            setDisplayProg((currMap) => {
              const v = currMap[key] ?? tok.progress;
              if (v === tok.progress || step > diff) {
                clearInterval(iv);
                return { ...currMap, [key]: tok.progress };
              }
              audioEngine.playPawnStep(step);
              return { ...currMap, [key]: v + dir };
            });
          }, 100);
          intervals.push(iv);
          return prev;
        });
      });
    });

    return () => intervals.forEach(clearInterval);
  }, [ludo.tokens, sync.playerList]);

  // Auto-move after 350ms if human player has only 1 valid token move
  useEffect(() => {
    if (!isMyTurn || !ludo.mustSelectToken || activePlayer?.isBot) return;
    const myToks = getPlayerTokens(sync.selfId);
    const roll = ludo.lastRoll;
    const validIndices = myToks
      .map((t, i) => (t.progress === -1 ? roll === 6 : t.progress < 105) ? i : -1)
      .filter((i) => i !== -1);

    if (validIndices.length === 1) {
      const timer = setTimeout(() => {
        sync.dispatchGameAction({
          type: 'LUDO_MOVE_TOKEN',
          playerId: sync.selfId,
          tokenIndex: validIndices[0],
        });
      }, 350);
      return () => clearTimeout(timer);
    }
  });

  // Host-Driven Automated AI Bot Turns (800ms delay, stable primitive deps)
  useEffect(() => {
    if (!sync.isHost || ludo.winnerId) return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curLudo = stateRef.current.ludo;
      const curSync = syncRef.current;
      const botId = activePlayerId;

      if (!curLudo.mustSelectToken) {
        curSync.dispatchGameAction({ type: 'LUDO_ROLL', playerId: botId });
        return;
      }

      const toks =
        curLudo.tokens[botId] ??
        Array.from({ length: tokenCount }, () => ({ progress: -1, shielded: false }));
      const roll = curLudo.lastRoll;
      const valid = toks
        .map((t, i) => (t.progress === -1 ? roll === 6 : t.progress < 105) ? i : -1)
        .filter((i) => i !== -1);
      if (valid.length === 0) return;

      let chosen = valid[0];
      let bestScore = -999;
      for (const ti of valid) {
        const t = toks[ti];
        let sc = t.progress;
        if (t.progress === -1) sc = 45;
        else if (t.progress >= 100 && t.progress + roll >= 105) sc = 200;
        else if (t.progress < totalOuter && t.progress + roll >= totalOuter) sc = 120;
        if (sc > bestScore) {
          bestScore = sc;
          chosen = ti;
        }
      }

      curSync.dispatchGameAction({
        type: 'LUDO_MOVE_TOKEN',
        playerId: botId,
        tokenIndex: chosen,
      });
    }, 800);

    return () => clearTimeout(timer);
  }, [
    sync.isHost,
    activePlayerId,
    activePlayerIsBot,
    ludo.winnerId,
    ludo.mustSelectToken,
    ludo.lastRoll,
    ludo.turnIndex,
    tokenCount,
    totalOuter,
  ]);

  // Host-Authoritative Ludo Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.ludo;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length === 0) return;

      const fiveP = players.length >= 5;
      const nOuter = fiveP ? 60 : 52;
      const stride = fiveP ? 12 : 13;
      const tCount = cur.tokenCount ?? 4;

      const ensureTokens = (map: Record<string, LudoToken[]>, count = tCount) => {
        const out: Record<string, LudoToken[]> = { ...map };
        players.forEach((p) => {
          if (!out[p.id] || out[p.id].length !== count) {
            out[p.id] = Array.from({ length: count }, () => ({
              progress: -1,
              shielded: false,
            }));
          }
        });
        return out;
      };

      if (action.type === 'LUDO_RESET') {
        resetDiceHistory('ludo:');
        const fresh = createInitialLudoState(tCount);
        fresh.tokens = ensureTokens({}, tCount);
        sync.dispatchGameAction({ type: 'LUDO_SYNC', ludo: fresh });
        return;
      }

      if (action.type === 'LUDO_SET_MODE') {
        resetDiceHistory('ludo:');
        const fresh = createInitialLudoState(action.tokenCount);
        fresh.tokens = ensureTokens({}, action.tokenCount);
        sync.dispatchGameAction({ type: 'LUDO_SYNC', ludo: fresh });
        return;
      }

      if (action.type === 'LUDO_ROLL') {
        if (cur.winnerId || cur.mustSelectToken) return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;

        const tokensMap = ensureTokens(cur.tokens);
        const myTokens = tokensMap[action.playerId];
        const allInYard = myTokens.every((t) => t.progress === -1);
        const roll = rollFairDice(`ludo:${action.playerId}`, { allInYard });
        const hasValid = myTokens.some((t) =>
          t.progress === -1 ? roll === 6 : t.progress < 105
        );

        if (!hasValid) {
          sync.dispatchGameAction({
            type: 'LUDO_SYNC',
            ludo: {
              ...cur,
              tokens: tokensMap,
              lastRoll: roll,
              mustSelectToken: false,
              bonusRoll: false,
              turnIndex: (cur.turnIndex + 1) % players.length,
              log: [
                ...cur.log.slice(-12),
                `${expected.name} rolled ${roll} — No 6 — Turn Passed`,
              ],
            },
          });
          return;
        }

        sync.dispatchGameAction({
          type: 'LUDO_SYNC',
          ludo: {
            ...cur,
            tokens: tokensMap,
            lastRoll: roll,
            mustSelectToken: true,
            log: [...cur.log.slice(-12), `${expected.name} rolled ${roll}.`],
          },
        });
        return;
      }

      if (action.type === 'LUDO_MOVE_TOKEN') {
        if (!cur.mustSelectToken || cur.winnerId) return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;

        const roll = cur.lastRoll;
        const tokensMap = ensureTokens(cur.tokens);
        const myTokens = tokensMap[action.playerId].map((t) => ({ ...t }));
        const tok = myTokens[action.tokenIndex];
        if (!tok) return;

        if (tok.progress === -1) {
          if (roll !== 6) return;
          tok.progress = 0;
        } else {
          let nextProg = tok.progress + roll;
          if (tok.progress < nOuter && nextProg >= nOuter - 1) {
            const over = nextProg - (nOuter - 1);
            nextProg = Math.min(105, 100 + over);
          } else if (tok.progress >= 100) {
            nextProg = Math.min(105, tok.progress + roll);
          }
          tok.progress = nextProg;
        }

        tokensMap[action.playerId] = myTokens;
        const logs = [...cur.log.slice(-12)];
        let captured = false;
        const nextPlayers = { ...s.players };

        const myArmIdx = players.findIndex((p) => p.id === action.playerId);
        if (tok.progress >= 0 && tok.progress < nOuter) {
          const globalPos = (myArmIdx * stride + tok.progress) % nOuter;
          const isSafe = fiveP
            ? globalPos % 12 === 0 || globalPos % 12 === 6
            : SAFE_STAR_52.has(globalPos);

          if (!isSafe) {
            players.forEach((opp, oppIdx) => {
              if (opp.id === action.playerId) return;
              const oppToks = tokensMap[opp.id];
              if (!oppToks) return;
              oppToks.forEach((ot) => {
                if (ot.progress >= 0 && ot.progress < nOuter && !ot.shielded) {
                  const oppGlobal = (oppIdx * stride + ot.progress) % nOuter;
                  if (oppGlobal === globalPos) {
                    ot.progress = -1;
                    captured = true;
                    logs.push(`💥 ${expected.name} captured ${opp.name}'s pawn! (+50 pts)`);
                    if (nextPlayers[action.playerId]) {
                      nextPlayers[action.playerId] = {
                        ...nextPlayers[action.playerId],
                        score: nextPlayers[action.playerId].score + 50,
                      };
                    }
                  }
                }
              });
            });
          }
        }

        if (captured) {
          audioEngine.playSmash(0.6);
          setCaptureFlash(true);
          setTimeout(() => setCaptureFlash(false), 380);
        }

        const finished = myTokens.every((t) => t.progress >= 105);
        let winnerId = cur.winnerId;
        if (finished) {
          winnerId = action.playerId;
          if (nextPlayers[action.playerId]) {
            nextPlayers[action.playerId] = {
              ...nextPlayers[action.playerId],
              score: nextPlayers[action.playerId].score + 200,
            };
          }
          logs.push(`🏆 ${expected.name} won Ludo!`);
        }

        const bonus = (roll === 6 || captured) && !finished;
        const nextTurn = bonus ? cur.turnIndex : (cur.turnIndex + 1) % players.length;

        const nextState: LudoState = {
          ...cur,
          tokens: tokensMap,
          mustSelectToken: false,
          bonusRoll: bonus,
          turnIndex: nextTurn,
          winnerId,
          log: logs,
        };
        sync.dispatchGameAction({ type: 'LUDO_SYNC', ludo: nextState, players: nextPlayers });
      }
    });
    return unsub;
  }, [sync]);

  const handleRoll = () => {
    if (!isMyTurn || rolling || ludo.mustSelectToken) return;
    setRolling(true);
    setTimeout(() => {
      setRolling(false);
      sync.dispatchGameAction({ type: 'LUDO_ROLL', playerId: sync.selfId });
    }, 680);
  };

  // Compute exact (x, y) pixel center for any token on either 15x15 or 5-Wing board
  const getTokenCenter = (armIdx: number, tokenIdx: number, progress: number): { x: number; y: number } => {
    if (!isFivePlayer) {
      if (progress === -1) {
        const [yr, yc] = YARD_ORIGINS[armIdx % 4];
        const slotCol = tokenIdx % 2 === 0 ? yc + 2.1 : yc + 3.9;
        const slotRow = tokenIdx < 2 ? yr + 2.1 : yr + 3.9;
        return { x: slotCol * CELL, y: slotRow * CELL };
      }
      if (progress >= 105) {
        return { x: 300 + (tokenIdx - 1.5) * 10, y: 300 };
      }
      if (progress >= 100) {
        const [r, c] = HOME_STRETCH_4[armIdx % 4][progress - 100] ?? [7, 7];
        return { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 };
      }
      const gIdx = (armIdx * 13 + progress) % 52;
      const [r, c] = OUTER_PATH_52[gIdx];
      return { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 };
    }

    // 5-Wing Boxed Pentagon-Cross coordinates
    const baseAngle = (armIdx / 5) * Math.PI * 2 - Math.PI / 2;
    if (progress === -1) {
      const yx = 300 + Math.cos(baseAngle) * 246;
      const yy = 300 + Math.sin(baseAngle) * 246;
      const ox = (tokenIdx % 2 === 0 ? -10 : 10);
      const oy = (tokenIdx < 2 ? -10 : 10);
      return { x: yx + ox, y: yy + oy };
    }
    if (progress >= 105) return { x: 300, y: 300 };
    if (progress >= 100) {
      const hs = get5WingHomeStretch(armIdx, progress - 100);
      return { x: hs.x, y: hs.y };
    }
    const gIdx = (armIdx * 12 + progress) % 60;
    const sq = get5WingSquareCoords(gIdx);
    return { x: sq.x, y: sq.y };
  };

  // Group tokens by coordinate key for neat 2x2 micro-grid stacking
  const renderedTokens = (() => {
    const items: {
      pid: string;
      armIdx: number;
      ti: number;
      x: number;
      y: number;
      tok: LudoToken;
      clickable: boolean;
      initials: string;
    }[] = [];

    const buckets = new Map<string, number[]>();

    sync.playerList.slice(0, 5).forEach((p, armIdx) => {
      const toks = getPlayerTokens(p.id);
      toks.forEach((tok, ti) => {
        const prog = displayProg[`${p.id}:${ti}`] ?? tok.progress;
        const pos = getTokenCenter(armIdx, ti, prog);
        const key = `${Math.round(pos.x)}:${Math.round(pos.y)}`;
        const list = buckets.get(key) ?? [];
        list.push(items.length);
        buckets.set(key, list);

        const clickable =
          isMyTurn &&
          ludo.mustSelectToken &&
          p.id === sync.selfId &&
          (tok.progress === -1
            ? ludo.lastRoll === 6
            : tok.progress < 105);

        items.push({
          pid: p.id,
          armIdx,
          ti,
          x: pos.x,
          y: pos.y,
          tok,
          clickable,
          initials: p.name.slice(0, 2).toUpperCase(),
        });
      });
    });

    // Apply 2x2 micro-grid offset inside shared squares
    buckets.forEach((indices) => {
      if (indices.length <= 1) return;
      const offsets = [
        [-8, -8],
        [8, -8],
        [-8, 8],
        [8, 8],
      ];
      indices.forEach((itemIdx, sub) => {
        const [ox, oy] = offsets[sub % 4];
        items[itemIdx].x += ox;
        items[itemIdx].y += oy;
      });
    });

    return items;
  })();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-4 lg:flex-row lg:items-start lg:gap-6">
      {/* Left: Classic 15x15 Boxed Square Ludo Board */}
      <div className="relative w-full min-w-0 max-w-[min(92vw,calc(100dvh-295px),500px)] rounded-xl border border-white/[0.06] bg-[#1B1C20] p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.45)] sm:max-w-[min(68vw,calc(100dvh-280px),560px)] sm:p-4 lg:max-w-[min(46vw,calc(100dvh-195px),580px)]">
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5 sm:mb-3">
          <span className="text-[13px] font-medium text-[#A1A1AA]">
            {isFivePlayer ? 'Five-player Ludo' : 'Classic Ludo'}
          </span>
          <div className="flex items-center gap-1.5">
            {sync.isHost && (
              <div className="flex rounded-lg border border-white/[0.06] bg-[#131416] p-0.5">
                {([4, 2] as const).map((cnt) => (
                  <button
                    key={cnt}
                    onClick={() => sync.dispatchGameAction({ type: 'LUDO_SET_MODE', tokenCount: cnt })}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      tokenCount === cnt
                        ? 'bg-[#24262B] text-[#F4F4F5]'
                        : 'text-[#71717A] hover:text-[#A1A1AA]'
                    }`}
                  >
                    {cnt === 4 ? 'Classic 4P' : 'Fast 2P'}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => sync.dispatchGameAction({ type: 'LUDO_RESET' })}
              className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#24262B] px-2 py-1 text-[11px] font-medium text-[#A1A1AA] transition hover:bg-[#2C2E35] hover:text-[#F4F4F5] lg:hidden"
              title="Reset board"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Turn Status Line */}
        {!ludo.winnerId && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#131416]/60 px-3 py-2 text-[13px]">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  isMyTurn ? 'bg-[#3D9970]' : 'bg-[#71717A]'
                }`}
              />
              <span className={isMyTurn ? 'font-medium text-[#F4F4F5]' : 'text-[#A1A1AA]'}>
                {isMyTurn
                  ? ludo.mustSelectToken
                    ? 'Select a highlighted pawn to move'
                    : 'Your turn — roll dice'
                  : activePlayer?.isBot
                  ? `${activePlayer.name} is ${ludo.mustSelectToken ? 'moving...' : 'rolling...'}`
                  : `Waiting for ${activePlayer?.name ?? '...'}`}
              </span>
            </div>
            {ludo.bonusRoll && (
              <span className="text-[11px] font-medium text-[#D49A3A]">Bonus roll</span>
            )}
          </div>
        )}

        {passBanner && (
          <div className="pointer-events-none absolute left-1/2 top-14 z-30 -translate-x-1/2 rounded-lg border border-white/[0.1] bg-[#1B1C20] px-4 py-2 text-[12px] font-medium text-[#D49A3A] shadow-xl">
            {passBanner}
          </div>
        )}
        <div
          className={`relative mx-auto aspect-square w-full overflow-hidden rounded-xl border bg-[#1E2025] transition ${
            captureFlash
              ? 'border-[#D9534F]'
              : isMyTurn
              ? 'border-white/[0.14]'
              : 'border-white/[0.07]'
          }`}
        >
          <svg viewBox="0 0 600 600" className="h-full w-full">
            <defs>
              <radialGradient id="wellShadow" cx="50%" cy="60%" r="55%">
                <stop offset="0%" stopColor="#131416" />
                <stop offset="75%" stopColor="#18191D" />
                <stop offset="100%" stopColor="#111214" />
              </radialGradient>
            </defs>
            <rect width="600" height="600" fill="#1E2025" />
            {!isFivePlayer ? (
              <>
                {/* 4 Corner 6x6 Home Yards */}
                {YARD_ORIGINS.map(([yr, yc], armIdx) => {
                  const color = COLORS[armIdx];
                  const owner = sync.playerList[armIdx];
                  const isYardTurn = owner?.id === activePlayerId && !ludo.winnerId;
                  return (
                    <g key={`yard-${armIdx}`}>
                      <rect
                        x={yc * CELL}
                        y={yr * CELL}
                        width={6 * CELL}
                        height={6 * CELL}
                        fill={color}
                        fillOpacity={isYardTurn ? '0.24' : '0.18'}
                        stroke={isYardTurn ? color : 'rgba(255,255,255,0.08)'}
                        strokeWidth={isYardTurn ? '2.5' : '1'}
                      />
                      {/* Inner dark recessed square */}
                      <rect
                        x={yc * CELL + 28}
                        y={yr * CELL + 28}
                        width={6 * CELL - 56}
                        height={6 * CELL - 56}
                        rx="12"
                        fill="#18191D"
                        stroke={color}
                        strokeOpacity="0.6"
                        strokeWidth="1.5"
                      />
                      {/* 4 circular pawn sockets */}
                      {[0, 1, 2, 3].map((slot) => {
                        const sx = (slot % 2 === 0 ? yc + 2.1 : yc + 3.9) * CELL;
                        const sy = (slot < 2 ? yr + 2.1 : yr + 3.9) * CELL;
                        return (
                          <g key={slot}>
                            <circle cx={sx} cy={sy - 0.5} r="17" fill="rgba(255,255,255,0.04)" />
                            <circle cx={sx} cy={sy + 2} r="17" fill="rgba(0,0,0,0.45)" />
                            <circle
                              cx={sx}
                              cy={sy}
                              r="16.5"
                              fill="url(#wellShadow)"
                              stroke={color}
                              strokeOpacity="0.45"
                              strokeWidth="1.5"
                            />
                          </g>
                        );
                      })}
                      {owner && (
                        <text
                          x={yc * CELL + 120}
                          y={yr * CELL + 19}
                          fontSize="11"
                          fontWeight="600"
                          fill={color}
                          textAnchor="middle"
                        >
                          {owner.name.slice(0, 14)}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* 52 Square Outer Track Boxes */}
                {OUTER_PATH_52.map(([r, c], idx) => {
                  const startArm = idx % 13 === 0 ? Math.floor(idx / 13) : -1;
                  const isStar = SAFE_STAR_52.has(idx);
                  return (
                    <g key={`t52-${idx}`}>
                      <rect
                        x={c * CELL}
                        y={r * CELL}
                        width={CELL}
                        height={CELL}
                        fill={startArm >= 0 ? COLORS[startArm] : '#1E2025'}
                        fillOpacity={startArm >= 0 ? 0.72 : 1}
                        stroke="rgba(255,255,255,0.07)"
                        strokeWidth="1"
                      />
                      {startArm >= 0 && (
                        <text
                          x={c * CELL + CELL / 2}
                          y={r * CELL + 25}
                          fontSize="15"
                          fontWeight="700"
                          fill="#F4F4F5"
                          textAnchor="middle"
                        >
                          {START_ARROWS_4[startArm]}
                        </text>
                      )}
                      {isStar && startArm === -1 && (
                        <text
                          x={c * CELL + CELL / 2}
                          y={r * CELL + 26}
                          fontSize="16"
                          fill="#A1A1AA"
                          textAnchor="middle"
                        >
                          ★
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* 4 Colored Home-Stretch Columns (5 squares each) */}
                {HOME_STRETCH_4.map((lane, armIdx) =>
                  lane.map(([r, c], si) => (
                    <rect
                      key={`hs-${armIdx}-${si}`}
                      x={c * CELL}
                      y={r * CELL}
                      width={CELL}
                      height={CELL}
                      fill={COLORS[armIdx]}
                      fillOpacity="0.2"
                      stroke={COLORS[armIdx]}
                      strokeOpacity="0.45"
                      strokeWidth="1"
                    />
                  ))
                )}

                {/* Center Finish Crown */}
                <g>
                  <polygon points="240,240 300,300 240,360" fill={COLORS[0]} fillOpacity="0.82" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
                  <polygon points="240,240 360,240 300,300" fill={COLORS[1]} fillOpacity="0.82" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
                  <polygon points="360,240 360,360 300,300" fill={COLORS[2]} fillOpacity="0.82" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
                  <polygon points="240,360 360,360 300,300" fill={COLORS[3]} fillOpacity="0.82" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
                  <rect x="240" y="240" width="120" height="120" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
                  <circle cx="300" cy="300" r="22" fill="#18191D" stroke="#D49A3A" strokeWidth="1.75" />
                  <polygon points="291,306 293,294 297,299 300,292 303,299 307,294 309,306" fill="#D49A3A" />
                </g>
              </>
            ) : (
              <>
                {/* 5-Wing Boxed Pentagon-Cross Board */}
                {Array.from({ length: 60 }, (_, idx) => {
                  const sq = get5WingSquareCoords(idx);
                  const startArm = idx % 12 === 0 ? Math.floor(idx / 12) : -1;
                  const isStar = idx % 12 === 6;
                  return (
                    <g key={`p5-${idx}`} transform={`translate(${sq.x}, ${sq.y}) rotate(${sq.angle})`}>
                      <rect
                        x="-13"
                        y="-13"
                        width="26"
                        height="26"
                        fill={startArm >= 0 ? COLORS[startArm] : '#1E2025'}
                        fillOpacity={startArm >= 0 ? 0.72 : 1}
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="1"
                      />
                      {isStar && (
                        <text x="0" y="4" fontSize="11" fill="#A1A1AA" textAnchor="middle">
                          ★
                        </text>
                      )}
                    </g>
                  );
                })}
                {[0, 1, 2, 3, 4].map((arm) =>
                  [0, 1, 2, 3, 4].map((st) => {
                    const hs = get5WingHomeStretch(arm, st);
                    return (
                      <rect
                        key={`p5hs-${arm}-${st}`}
                        x={hs.x - 12}
                        y={hs.y - 12}
                        width="24"
                        height="24"
                        fill={COLORS[arm]}
                        fillOpacity="0.2"
                        stroke={COLORS[arm]}
                        strokeOpacity="0.45"
                        strokeWidth="1"
                        transform={`rotate(${hs.angle} ${hs.x} ${hs.y})`}
                      />
                    );
                  })
                )}
                <circle cx="300" cy="300" r="32" fill="#18191D" stroke="#D49A3A" strokeWidth="1.75" />
                <polygon points="289,307 291,293 296,299 300,290 304,299 309,293 311,307" fill="#D49A3A" />
              </>
            )}

            {/* Ghost Destination Preview Ring when hovering a movable pawn */}
            {hoveredPawn && ludo.mustSelectToken && (() => {
              const roll = ludo.lastRoll;
              let destProg = hoveredPawn.progress;
              if (destProg === -1) {
                destProg = 0;
              } else if (destProg < totalOuter && destProg + roll >= totalOuter - 1) {
                destProg = Math.min(105, 100 + (destProg + roll - (totalOuter - 1)));
              } else {
                destProg = Math.min(105, destProg + roll);
              }
              const dest = getTokenCenter(hoveredPawn.armIdx, hoveredPawn.ti, destProg);
              const c = COLORS[hoveredPawn.armIdx % COLORS.length];
              return (
                <g className="pointer-events-none">
                  <circle
                    cx={dest.x}
                    cy={dest.y}
                    r="16"
                    fill={c}
                    fillOpacity="0.2"
                    stroke="#ECEAE4"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                </g>
              );
            })()}

            {/* Physical 3D Layered Metallic/Acrylic Pawn Tokens */}
            {renderedTokens.map((item) => {
              const color = COLORS[item.armIdx % COLORS.length];
              const isHov =
                hoveredPawn?.pid === item.pid && hoveredPawn?.ti === item.ti;
              const liftY = item.clickable ? (isHov ? -8 : -4) : 0;

              return (
                <g
                  key={`${item.pid}-${item.ti}`}
                  transform={`translate(${item.x}, ${item.y})`}
                  onMouseEnter={() => {
                    if (item.clickable) {
                      setHoveredPawn({
                        pid: item.pid,
                        armIdx: item.armIdx,
                        ti: item.ti,
                        progress: item.tok.progress,
                      });
                    }
                  }}
                  onMouseLeave={() => setHoveredPawn(null)}
                  onClick={() => {
                    if (item.clickable) {
                      setHoveredPawn(null);
                      audioEngine.playPawnStep(item.ti);
                      sync.dispatchGameAction({
                        type: 'LUDO_MOVE_TOKEN',
                        playerId: sync.selfId,
                        tokenIndex: item.ti,
                      });
                    }
                  }}
                  className={item.clickable ? 'cursor-pointer' : ''}
                >
                  {/* Ground shadow (widens when floating) */}
                  <ellipse
                    cx="0"
                    cy="5"
                    rx={item.clickable ? 14 : 12}
                    ry={item.clickable ? 6 : 5}
                    fill="rgba(0,0,0,0.72)"
                  />

                  <g transform={`translate(0, ${liftY})`}>
                    {item.clickable && (
                      <>
                        <circle
                          cx="0"
                          cy="0"
                          r="19"
                          fill="#ECEAE4"
                          fillOpacity={isHov ? '0.16' : '0.08'}
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r="17"
                          fill="none"
                          stroke={isHov ? '#FFFFFF' : '#ECEAE4'}
                          strokeWidth={isHov ? '2.2' : '1.75'}
                        />
                      </>
                    )}
                    {/* Weighted base ring */}
                    <circle
                      cx="0"
                      cy="1.5"
                      r="13.5"
                      fill="#131416"
                      stroke={color}
                      strokeWidth="2"
                    />
                    {/* Glossy dome */}
                    <circle
                      cx="0"
                      cy="-0.5"
                      r="11.5"
                      fill={color}
                      stroke="#131416"
                      strokeWidth="1.5"
                    />
                    <circle cx="-3.5" cy="-4" r="3.8" fill="#FFFFFF" fillOpacity="0.35" />
                    <text
                      x="0"
                      y="3"
                      fontSize="8.5"
                      fontWeight="700"
                      fill="#131416"
                      textAnchor="middle"
                    >
                      {item.initials}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          {ludo.winnerId && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#131416]/85 backdrop-blur-sm">
              <Trophy className="h-9 w-9 text-[#D49A3A]" strokeWidth={1.5} />
              <h3 className="mt-2 text-xl font-semibold text-[#F4F4F5]">
                {sync.roomState.players[ludo.winnerId]?.name ?? 'Winner'} wins Ludo
              </h3>
              <button
                onClick={() => sync.dispatchGameAction({ type: 'LUDO_RESET' })}
                className="mt-4 flex items-center gap-2 rounded-lg bg-[#F4F4F5] px-4 py-2 text-[13px] font-medium text-[#131416] transition hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Play again
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Console: Dice + Board Controls */}
      <div className="flex w-full max-w-[min(92vw,560px)] shrink-0 flex-col gap-3 sm:max-w-[min(68vw,600px)] lg:w-[280px] lg:max-w-[280px]">
        <TactileDice
          value={ludo.lastRoll}
          rolling={rolling}
          canRoll={isMyTurn && !ludo.mustSelectToken}
          onRoll={handleRoll}
          turnPlayerName={activePlayer?.name ?? 'Waiting'}
          bonusActive={ludo.bonusRoll}
          actionLog={ludo.log}
        />

        <div className="hidden items-center justify-between rounded-xl border border-white/[0.06] bg-[#1B1C20] p-4 lg:flex">
          <span className="text-[12px] text-[#71717A]">
            Click a highlighted pawn on the board to move.
          </span>
          <button
            onClick={() => sync.dispatchGameAction({ type: 'LUDO_RESET' })}
            className="ml-3 flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#24262B] px-2.5 py-1.5 text-[12px] font-medium text-[#A1A1AA] transition hover:bg-[#2C2E35] hover:text-[#F4F4F5]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
