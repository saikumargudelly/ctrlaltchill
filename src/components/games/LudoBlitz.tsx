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

const COLORS = ['#B83232', '#267347', '#C98A1E', '#255C99', '#6B46C1'];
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

const HOME_STEP = 105;

function computeTargetProgress(
  progress: number,
  roll: number,
  nOuter: number
): number | null {
  if (progress >= HOME_STEP) return null;
  if (progress === -1) return roll === 6 ? 0 : null;
  if (progress < nOuter - 1) {
    const raw = progress + roll;
    if (raw < nOuter - 1) return raw;
    const over = raw - (nOuter - 1);
    const target = 100 + over;
    return target <= HOME_STEP ? target : null;
  }
  const target = progress + roll;
  return target <= HOME_STEP ? target : null;
}

function canMoveToken(tok: LudoToken, roll: number, nOuter: number): boolean {
  return computeTargetProgress(tok.progress, roll, nOuter) !== null;
}

function getValidMoves(tokens: LudoToken[], roll: number, nOuter: number): number[] {
  return tokens
    .map((t, i) => (canMoveToken(t, roll, nOuter) ? i : -1))
    .filter((i) => i !== -1);
}

function stepsToHome(progress: number, nOuter: number): number | null {
  if (progress < 0 || progress >= HOME_STEP) return null;
  if (progress >= 100) return HOME_STEP - progress;
  return nOuter - 1 - progress + 5;
}

function buildStepPath(fromProg: number, toProg: number, nOuter: number): number[] {
  if (fromProg === toProg) return [];
  if (toProg === -1) return [-1];
  if (fromProg === -1) return [0];

  const path: number[] = [];
  if (fromProg < nOuter - 1) {
    const outerEnd = toProg < 100 ? toProg : nOuter - 2;
    for (let p = fromProg + 1; p <= outerEnd; p++) {
      path.push(p);
    }
  }
  if (toProg >= 100) {
    const hsStart = fromProg >= 100 ? fromProg + 1 : 100;
    for (let p = hsStart; p <= Math.min(105, toProg); p++) {
      path.push(p);
    }
  }
  return path.length > 0 ? path : [toProg];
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
  const [homeBonusBanner, setHomeBonusBanner] = useState(false);
  const [hoveredPawn, setHoveredPawn] = useState<{
    pid: string;
    armIdx: number;
    ti: number;
    progress: number;
  } | null>(null);
  // Step-by-step hopping display progress & physical arc state per player+token
  const [displayProg, setDisplayProg] = useState<Record<string, number>>({});
  const [hopMid, setHopMid] = useState<Record<string, boolean>>({});
  const [animatingKeys, setAnimatingKeys] = useState<Record<string, boolean>>({});
  const lastAnimatedProgRef = useRef<Record<string, number>>({});
  const animTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const overshootPassPendingRef = useRef(false);
  const consecutiveSixesRef = useRef<Record<string, number>>({});

  const activeLudoPlayers = sync.playerList.slice(0, 4);
  const spectatingPlayers = sync.playerList.slice(4);
  const isFivePlayer = false;
  const totalOuter = 52;
  const tokenCount = ludo.tokenCount ?? 4;
  const isAnimating = Object.keys(animatingKeys).length > 0;

  const activePlayer = activeLudoPlayers[ludo.turnIndex % Math.max(1, activeLudoPlayers.length)];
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

  // Show 750ms "No 6 — Turn Passed", 900ms "NEED EXACT ...", or 2000ms "COIN HOME! BONUS ROLL GRANTED" banner
  useEffect(() => {
    const lastLog = ludo.log[ludo.log.length - 1] ?? '';
    if (lastLog.includes('NEED EXACT')) {
      const idx = lastLog.indexOf('NEED EXACT');
      setPassBanner(lastLog.slice(idx));
      const t = setTimeout(() => setPassBanner(null), 900);
      return () => clearTimeout(t);
    }
    if (lastLog.includes('No 6 — Turn Passed')) {
      setPassBanner('No 6 — Turn Passed');
      const t = setTimeout(() => setPassBanner(null), 750);
      return () => clearTimeout(t);
    }
    if (lastLog.includes('COIN HOME! BONUS ROLL GRANTED')) {
      setHomeBonusBanner(true);
      const t = setTimeout(() => setHomeBonusBanner(false), 2000);
      return () => clearTimeout(t);
    }
  }, [ludo.log]);

  // Cleanup any pending hop timers on unmount
  useEffect(() => {
    const timers = animTimersRef.current;
    return () => {
      timers.forEach(clearTimeout);
    };
  }, []);

  // Realistic square-by-square hopping animation (125ms per tile) guarded by lastAnimatedProgRef
  useEffect(() => {
    sync.playerList.forEach((p) => {
      const toks = ludo.tokens[p.id];
      if (!toks) return;
      toks.forEach((tok, ti) => {
        const key = `${p.id}:${ti}`;
        const prevProg = lastAnimatedProgRef.current[key];
        if (prevProg === undefined) {
          lastAnimatedProgRef.current[key] = tok.progress;
          setDisplayProg((prev) =>
            prev[key] === tok.progress ? prev : { ...prev, [key]: tok.progress }
          );
          return;
        }
        if (prevProg === tok.progress) return;

        lastAnimatedProgRef.current[key] = tok.progress;

        // Instant snap back to yard on capture
        if (tok.progress === -1) {
          audioEngine.playCaptureThud();
          setDisplayProg((prev) => ({ ...prev, [key]: -1 }));
          return;
        }

        const path = buildStepPath(prevProg, tok.progress, totalOuter);
        if (path.length === 0) return;

        setAnimatingKeys((prev) => ({ ...prev, [key]: true }));

        path.forEach((stepProg, stepIdx) => {
          const stepStartMs = stepIdx * 125;
          const tStep = setTimeout(() => {
            setDisplayProg((prev) => ({ ...prev, [key]: stepProg }));
            setHopMid((prev) => ({ ...prev, [key]: true }));
            audioEngine.playTokenHop(stepIdx);
          }, stepStartMs);

          const tLand = setTimeout(() => {
            setHopMid((prev) => ({ ...prev, [key]: false }));
            if (stepIdx === path.length - 1) {
              setAnimatingKeys((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
              });
              if (stepProg >= 105) {
                audioEngine.playHomeFanfare();
              }
            }
          }, stepStartMs + 68);

          animTimersRef.current.push(tStep, tLand);
        });
      });
    });
  }, [ludo.tokens, sync.playerList, totalOuter]);

  // Auto-move after 350ms if human player has only 1 valid token move
  useEffect(() => {
    if (!isMyTurn || !ludo.mustSelectToken || activePlayer?.isBot || isAnimating) return;
    const myToks = getPlayerTokens(sync.selfId);
    const roll = ludo.lastRoll;
    const validIndices = getValidMoves(myToks, roll, totalOuter);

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

  // Host-Driven Automated AI Bot Turns (750ms delay, waits for hop animation)
  useEffect(() => {
    if (!sync.isHost || ludo.winnerId || isAnimating || overshootPassPendingRef.current) return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      if (overshootPassPendingRef.current) return;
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
      const valid = getValidMoves(toks, roll, totalOuter);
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
    }, 750);

    return () => clearTimeout(timer);
  }, [
    sync.isHost,
    activePlayerId,
    activePlayerIsBot,
    ludo.winnerId,
    ludo.mustSelectToken,
    ludo.lastRoll,
    ludo.turnIndex,
    isAnimating,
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
        if (cur.winnerId || cur.mustSelectToken || overshootPassPendingRef.current) return;
        const activePlayers = players.slice(0, 4);
        const expected = activePlayers[cur.turnIndex % activePlayers.length];
        if (!expected || expected.id !== action.playerId) return;

        const tokensMap = ensureTokens(cur.tokens);
        const myTokens = tokensMap[action.playerId];
        const allInYard = myTokens.every((t) => t.progress === -1);
        const roll = rollFairDice(`ludo:${action.playerId}`, { allInYard });

        // Three consecutive 6s forfeits the turn
        const prevSixes = consecutiveSixesRef.current[action.playerId] ?? 0;
        if (roll === 6 && prevSixes >= 2) {
          consecutiveSixesRef.current[action.playerId] = 0;
          sync.dispatchGameAction({
            type: 'LUDO_SYNC',
            ludo: {
              ...cur,
              tokens: tokensMap,
              lastRoll: roll,
              mustSelectToken: false,
              bonusRoll: false,
              turnIndex: (cur.turnIndex + 1) % activePlayers.length,
              log: [
                ...cur.log.slice(-12),
                `${expected.name} rolled three 6s — turn forfeited!`,
              ],
            },
          });
          return;
        }
        consecutiveSixesRef.current[action.playerId] = roll === 6 ? prevSixes + 1 : 0;
        const validIndices = getValidMoves(myTokens, roll, nOuter);

        if (validIndices.length === 0) {
          const activeSteps = myTokens
            .map((t) => stepsToHome(t.progress, nOuter))
            .filter((n): n is number => n !== null && n <= 6 && roll > n);

          if (activeSteps.length > 0) {
            const needed = Math.min(...activeSteps);
            overshootPassPendingRef.current = true;
            sync.dispatchGameAction({
              type: 'LUDO_SYNC',
              ludo: {
                ...cur,
                tokens: tokensMap,
                lastRoll: roll,
                mustSelectToken: false,
                bonusRoll: false,
                log: [
                  ...cur.log.slice(-12),
                  `${expected.name} rolled ${roll} — NEED EXACT ${needed} TO ENTER HOME — NO VALID MOVES`,
                ],
              },
            });

            setTimeout(() => {
              overshootPassPendingRef.current = false;
              const latest = stateRef.current;
              const latestPlayers = Object.values(latest.players).sort(
                (a, b) => a.joinedAt - b.joinedAt
              );
              if (latestPlayers.length === 0 || latest.ludo.winnerId) return;
              sync.dispatchGameAction({
                type: 'LUDO_SYNC',
                ludo: {
                  ...latest.ludo,
                  turnIndex: (latest.ludo.turnIndex + 1) % latestPlayers.length,
                },
              });
            }, 900);
            return;
          }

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

        const prevProg = tok.progress;
        const targetProg = computeTargetProgress(prevProg, roll, nOuter);
        if (targetProg === null) return;
        tok.progress = targetProg;
        const enteredHome = prevProg < HOME_STEP && tok.progress >= HOME_STEP;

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
          audioEngine.playCaptureThud();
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
        } else if (enteredHome) {
          logs.push(`★ ${expected.name}: COIN HOME! BONUS ROLL GRANTED ★`);
        }

        const bonus = (roll === 6 || captured || enteredHome) && !finished;
        const nextTurn = bonus ? cur.turnIndex : (cur.turnIndex + 1) % players.length;

        const nextState: LudoState = {
          ...cur,
          tokens: tokensMap,
          lastRoll: bonus ? 0 : cur.lastRoll,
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
    if (!isMyTurn || rolling || ludo.mustSelectToken || isAnimating) return;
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
          !isAnimating &&
          ludo.mustSelectToken &&
          p.id === sync.selfId &&
          canMoveToken(tok, ludo.lastRoll, totalOuter);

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
      {/* Left: Classic Windows 98 / PS1 15x15 Boxed Square Ludo Board */}
      <div className="retro-panel relative w-full min-w-0 max-w-[min(92vw,calc(100dvh-295px),500px)] overflow-hidden sm:max-w-[min(68vw,calc(100dvh-280px),560px)] lg:max-w-[min(46vw,calc(100dvh-195px),580px)]">
        <div className="retro-titlebar flex h-6 items-center justify-between gap-2 px-2.5">
          <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
            {isFivePlayer ? 'LUDO_5P_PENTAGON' : 'LUDO_98_CLASSIC'}
          </span>
          <div className="flex items-center gap-1.5">
            {sync.isHost && (
              <div className="flex items-center gap-1">
                {([4, 2] as const).map((cnt) => (
                  <button
                    key={cnt}
                    onClick={() => sync.dispatchGameAction({ type: 'LUDO_SET_MODE', tokenCount: cnt })}
                    className={`px-1.5 py-0.5 font-pixel text-[9px] uppercase ${
                      tokenCount === cnt
                        ? 'retro-btn-amber font-bold'
                        : 'retro-btn text-[#C2C7D0]'
                    }`}
                  >
                    {cnt === 4 ? '4P' : '2P'}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => sync.dispatchGameAction({ type: 'LUDO_RESET' })}
              className="retro-btn flex items-center gap-1 px-1.5 py-0.5 font-pixel text-[9px] uppercase lg:hidden"
              title="Reset board"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>RST</span>
            </button>
          </div>
        </div>

        <div className="p-2 sm:p-2.5">
          {/* Backlit Dot-Matrix LCD Turn Strip */}
          {!ludo.winnerId && (
            <div className="retro-lcd mb-2 flex items-center justify-between gap-2 px-2.5 py-1 text-[11px]">
              {homeBonusBanner ? (
                <span className="truncate font-pixel text-[10px] font-bold uppercase text-[#E5A93B]">
                  ★ COIN HOME! BONUS ROLL GRANTED ★
                </span>
              ) : (
                <span className="truncate font-pixel text-[10px] uppercase">
                  ► {activePlayer?.isBot ? 'CPU: ' : ''}
                  {(activePlayer?.name ?? '...').toUpperCase()} —{' '}
                  {isMyTurn
                    ? ludo.mustSelectToken
                      ? 'SELECT PAWN'
                      : 'YOUR TURN'
                    : activePlayer?.isBot
                    ? ludo.mustSelectToken
                      ? 'MOVING...'
                      : 'ROLLING...'
                    : 'WAIT'}
                </span>
              )}
              <div className="flex shrink-0 items-center gap-1.5">
                {spectatingPlayers.length > 0 && (
                  <span className="border border-[#3A404D] bg-[#181A1F] px-1.5 py-0.5 font-pixel text-[8px] text-[#9DA5B4]">
                    SPECTATING: {spectatingPlayers.map((sp) => sp.name).join(', ')}
                  </span>
                )}
                {ludo.bonusRoll && (
                  <span className="font-pixel text-[9px] text-[#E5A93B]">BONUS</span>
                )}
              </div>
            </div>
          )}

          {passBanner && (
            <div className="retro-panel pointer-events-none absolute left-1/2 top-14 z-30 -translate-x-1/2 px-3 py-1.5 font-pixel text-[10px] text-[#E5A93B]">
              {passBanner}
            </div>
          )}
          <div
            className={`retro-well relative mx-auto aspect-square w-full overflow-hidden ${
              captureFlash ? 'ring-2 ring-[#C93B3B]' : ''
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
            <rect width="600" height="600" fill="#22252C" />
            {!isFivePlayer ? (
              <>
                {/* 4 Corner 6x6 Solid Retro Home Yards */}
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
                        stroke={isYardTurn ? '#ECE8DD' : '#101216'}
                        strokeWidth={isYardTurn ? '3' : '2'}
                      />
                      {/* Recessed dark-slate plate */}
                      <rect
                        x={yc * CELL + 28}
                        y={yr * CELL + 28}
                        width={6 * CELL - 56}
                        height={6 * CELL - 56}
                        rx="2"
                        fill="#16181D"
                        stroke="#0B0C0F"
                        strokeWidth="2"
                      />
                      {/* 4 sharp-edged circular pawn sockets */}
                      {[0, 1, 2, 3].map((slot) => {
                        const sx = (slot % 2 === 0 ? yc + 2.1 : yc + 3.9) * CELL;
                        const sy = (slot < 2 ? yr + 2.1 : yr + 3.9) * CELL;
                        return (
                          <g key={slot}>
                            <circle
                              cx={sx}
                              cy={sy}
                              r="17"
                              fill="#0F1115"
                              stroke="#0B0C0F"
                              strokeWidth="2"
                            />
                            <circle
                              cx={sx}
                              cy={sy}
                              r="14"
                              fill="none"
                              stroke={color}
                              strokeOpacity="0.55"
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
                          fontWeight="700"
                          fill="#ECE8DD"
                          textAnchor="middle"
                        >
                          {owner.name.slice(0, 14).toUpperCase()}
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
                        fill={startArm >= 0 ? COLORS[startArm] : idx % 2 === 0 ? '#2C303A' : '#252932'}
                        stroke="#121418"
                        strokeWidth="1"
                      />
                      {startArm >= 0 && (
                        <text
                          x={c * CELL + CELL / 2}
                          y={r * CELL + 25}
                          fontSize="16"
                          fontWeight="700"
                          fill="#ECE8DD"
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
                          fill="#E5A93B"
                          textAnchor="middle"
                        >
                          ★
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* 4 Solid Colored Home-Stretch Columns */}
                {HOME_STRETCH_4.map((lane, armIdx) =>
                  lane.map(([r, c], si) => (
                    <rect
                      key={`hs-${armIdx}-${si}`}
                      x={c * CELL}
                      y={r * CELL}
                      width={CELL}
                      height={CELL}
                      fill={COLORS[armIdx]}
                      fillOpacity="0.88"
                      stroke="#121418"
                      strokeWidth="1.5"
                    />
                  ))
                )}

                {/* Center Finish Crown */}
                <g>
                  <polygon points="240,240 300,300 240,360" fill={COLORS[0]} stroke="#121418" strokeWidth="1.5" />
                  <polygon points="240,240 360,240 300,300" fill={COLORS[1]} stroke="#121418" strokeWidth="1.5" />
                  <polygon points="360,240 360,360 300,300" fill={COLORS[2]} stroke="#121418" strokeWidth="1.5" />
                  <polygon points="240,360 360,360 300,300" fill={COLORS[3]} stroke="#121418" strokeWidth="1.5" />
                  <rect x="240" y="240" width="120" height="120" fill="none" stroke="#101216" strokeWidth="2" />
                  <circle cx="300" cy="300" r="22" fill="#16181D" stroke="#E5A93B" strokeWidth="2" />
                  <polygon points="291,306 293,294 297,299 300,292 303,299 307,294 309,306" fill="#E5A93B" />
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
                        fill={startArm >= 0 ? COLORS[startArm] : '#2C303A'}
                        stroke="#121418"
                        strokeWidth="1"
                      />
                      {isStar && (
                        <text x="0" y="4" fontSize="11" fill="#E5A93B" textAnchor="middle">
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
                        fillOpacity="0.88"
                        stroke="#121418"
                        strokeWidth="1"
                        transform={`rotate(${hs.angle} ${hs.x} ${hs.y})`}
                      />
                    );
                  })
                )}
                <circle cx="300" cy="300" r="32" fill="#16181D" stroke="#E5A93B" strokeWidth="2" />
                <polygon points="289,307 291,293 296,299 300,290 304,299 309,293 311,307" fill="#E5A93B" />
              </>
            )}

            {/* Ghost Destination Preview Ring when hovering a movable pawn */}
            {hoveredPawn && ludo.mustSelectToken && (() => {
              const destProg = computeTargetProgress(
                hoveredPawn.progress,
                ludo.lastRoll,
                totalOuter
              );
              if (destProg === null) return null;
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
              const isMidHop = Boolean(hopMid[`${item.pid}:${item.ti}`]);
              const liftY = isMidHop ? -10 : item.clickable ? (isHov ? -8 : -4) : 0;
              const hopScale = isMidHop ? 1.18 : 1;

              const isDimmed =
                isMyTurn &&
                ludo.mustSelectToken &&
                item.pid === sync.selfId &&
                !item.clickable;

              return (
                <g
                  key={`${item.pid}-${item.ti}`}
                  transform={`translate(${item.x}, ${item.y})`}
                  opacity={isDimmed ? 0.45 : 1}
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
                      sync.dispatchGameAction({
                        type: 'LUDO_MOVE_TOKEN',
                        playerId: sync.selfId,
                        tokenIndex: item.ti,
                      });
                    }
                  }}
                  className={item.clickable ? 'cursor-pointer' : ''}
                >
                  {/* Ground shadow (widens and darkens during hop arc) */}
                  <ellipse
                    cx="0"
                    cy="5"
                    rx={isMidHop ? 16 : item.clickable ? 14 : 12}
                    ry={isMidHop ? 7 : item.clickable ? 6 : 5}
                    fill={isMidHop ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.72)'}
                  />

                  <g
                    style={{
                      transform: `translateY(${liftY}px) scale(${hopScale})`,
                      transition: 'transform 62ms ease-out',
                    }}
                  >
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
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#121513]/95">
              <Trophy className="h-9 w-9 text-[#E5A93B]" />
              <h3 className="mt-2 font-pixel text-sm uppercase text-[#8CE070]">
                {sync.roomState.players[ludo.winnerId]?.name ?? 'Winner'} WINS LUDO
              </h3>
              <button
                onClick={() => sync.dispatchGameAction({ type: 'LUDO_RESET' })}
                className="retro-btn-amber mt-4 flex items-center gap-2 px-4 py-2 font-pixel text-[11px] uppercase"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                PLAY AGAIN
              </button>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Right Console: Dice + Board Controls */}
      <div className="flex w-full max-w-[min(92vw,560px)] shrink-0 flex-col gap-3 sm:max-w-[min(68vw,600px)] lg:w-[280px] lg:max-w-[280px]">
        <TactileDice
          value={ludo.lastRoll}
          rolling={rolling}
          canRoll={isMyTurn && !ludo.mustSelectToken && !isAnimating}
          onRoll={handleRoll}
          turnPlayerName={activePlayer?.name ?? 'Waiting'}
          bonusActive={ludo.bonusRoll}
          actionLog={ludo.log}
        />

        <div className="retro-panel hidden items-center justify-between p-3 lg:flex">
          <span className="text-[11px] text-[#9DA5B4]">
            Click a highlighted pawn on the board.
          </span>
          <button
            onClick={() => sync.dispatchGameAction({ type: 'LUDO_RESET' })}
            className="retro-btn ml-2 flex shrink-0 items-center gap-1 px-2.5 py-1.5 font-pixel text-[10px] uppercase"
          >
            <RotateCcw className="h-3 w-3" />
            RESET
          </button>
        </div>
      </div>
    </div>
  );
}
