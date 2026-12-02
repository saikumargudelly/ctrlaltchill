'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialDotsState } from '@/hooks/useRoomSync';
import type { DotsBoxesState } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface DotsBoxesProps {
  sync: RoomSyncContext;
}

const PLAYER_PIGMENTS = ['#C93B3B', '#2E8B57', '#D99B26', '#2B6CB0', '#805AD5'];

type EdgeMove = { kind: 'h' | 'v'; r: number; c: number };

function countBoxSides(
  r: number,
  c: number,
  hEdges: Record<string, string>,
  vEdges: Record<string, string>
): number {
  let count = 0;
  if (hEdges[`${r}-${c}`]) count++;
  if (hEdges[`${r + 1}-${c}`]) count++;
  if (vEdges[`${r}-${c}`]) count++;
  if (vEdges[`${r}-${c + 1}`]) count++;
  return count;
}

function getAdjacentBoxes(move: EdgeMove, boxCount: number): [number, number][] {
  const adj: [number, number][] = [];
  if (move.kind === 'h') {
    if (move.r > 0) adj.push([move.r - 1, move.c]);
    if (move.r < boxCount) adj.push([move.r, move.c]);
  } else {
    if (move.c > 0) adj.push([move.r, move.c - 1]);
    if (move.c < boxCount) adj.push([move.r, move.c]);
  }
  return adj;
}

/** Measure how many boxes an opponent can immediately chain-capture after a sacrifice edge. */
function measureSacrificeChain(
  move: EdgeMove,
  gridSize: number,
  hEdges: Record<string, string>,
  vEdges: Record<string, string>
): number {
  const boxCount = gridSize - 1;
  const simH = { ...hEdges };
  const simV = { ...vEdges };
  if (move.kind === 'h') simH[`${move.r}-${move.c}`] = 'sim';
  else simV[`${move.r}-${move.c}`] = 'sim';

  const captured = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    for (let r = 0; r < boxCount; r++) {
      for (let c = 0; c < boxCount; c++) {
        const key = `${r}-${c}`;
        if (captured.has(key)) continue;
        if (countBoxSides(r, c, simH, simV) === 3) {
          captured.add(key);
          simH[`${r}-${c}`] = simH[`${r}-${c}`] ?? 'sim';
          simH[`${r + 1}-${c}`] = simH[`${r + 1}-${c}`] ?? 'sim';
          simV[`${r}-${c}`] = simV[`${r}-${c}`] ?? 'sim';
          simV[`${r}-${c + 1}`] = simV[`${r}-${c + 1}`] ?? 'sim';
          progress = true;
        }
      }
    }
  }
  return captured.size;
}

function pickBestBotMove(state: DotsBoxesState): EdgeMove | null {
  const n = state.gridSize;
  const boxCount = n - 1;
  const openMoves: EdgeMove[] = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < boxCount; c++) {
      if (!state.hEdges[`${r}-${c}`]) openMoves.push({ kind: 'h', r, c });
    }
  }
  for (let r = 0; r < boxCount; r++) {
    for (let c = 0; c < n; c++) {
      if (!state.vEdges[`${r}-${c}`]) openMoves.push({ kind: 'v', r, c });
    }
  }
  if (openMoves.length === 0) return null;

  // 1. Capture any box with 3 sides already drawn (prefer double-captures)
  const capturing: { move: EdgeMove; captures: number }[] = [];
  for (const m of openMoves) {
    const adj = getAdjacentBoxes(m, boxCount);
    const caps = adj.filter(([br, bc]) => countBoxSides(br, bc, state.hEdges, state.vEdges) === 3).length;
    if (caps > 0) capturing.push({ move: m, captures: caps });
  }
  if (capturing.length > 0) {
    capturing.sort((a, b) => b.captures - a.captures);
    return capturing[0].move;
  }

  // 2. Safe moves that do not create a 3-sided box for an opponent
  const safe = openMoves.filter((m) => {
    const adj = getAdjacentBoxes(m, boxCount);
    return adj.every(([br, bc]) => countBoxSides(br, bc, state.hEdges, state.vEdges) < 2);
  });
  if (safe.length > 0) {
    return safe[Math.floor(Math.random() * safe.length)];
  }

  // 3. Forced sacrifice: choose the edge that yields the shortest opponent chain
  let bestMove = openMoves[0];
  let bestChain = Infinity;
  for (const m of openMoves) {
    const chain = measureSacrificeChain(m, n, state.hEdges, state.vEdges);
    if (chain < bestChain) {
      bestChain = chain;
      bestMove = m;
    }
  }
  return bestMove;
}

export function DotsBoxes({ sync }: DotsBoxesProps) {
  const dots = sync.roomState.dots;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const manualSizeRef = useRef(false);

  const activePlayer = sync.playerList[dots.turnIndex % Math.max(1, sync.playerList.length)];
  const activePlayerId = activePlayer?.id;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isMyTurn = activePlayerId === sync.selfId && !dots.winnerId;

  const gridSize = dots.gridSize;
  const boxCount = gridSize - 1;
  const totalBoxes = boxCount * boxCount;
  const claimedCount = Object.keys(dots.boxes).length;
  const remainingBoxes = totalBoxes - claimedCount;

  const playerScores = useMemo(() => {
    const scores: Record<string, number> = {};
    sync.playerList.forEach((p) => {
      scores[p.id] = 0;
    });
    Object.values(dots.boxes).forEach((pid) => {
      scores[pid] = (scores[pid] ?? 0) + 1;
    });
    return scores;
  }, [dots.boxes, sync.playerList]);

  const playerColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    sync.playerList.forEach((p, idx) => {
      map[p.id] = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
    });
    return map;
  }, [sync.playerList]);

  // Auto-adapt grid size on fresh empty board when player count changes (3+ players -> 8x8, 5 -> 10x10)
  useEffect(() => {
    if (!sync.isHost || manualSizeRef.current) return;
    const isBoardEmpty =
      Object.keys(dots.hEdges).length === 0 &&
      Object.keys(dots.vEdges).length === 0 &&
      !dots.winnerId;
    if (!isBoardEmpty) return;

    const targetSize: 6 | 8 | 10 =
      sync.playerList.length >= 5 ? 10 : sync.playerList.length >= 3 ? 8 : 6;
    if (dots.gridSize !== targetSize) {
      sync.dispatchGameAction({
        type: 'DOTS_SYNC',
        dots: createInitialDotsState(targetSize),
      });
    }
  }, [sync.isHost, sync.playerList.length, dots.gridSize, dots.hEdges, dots.vEdges, dots.winnerId, sync]);

  // AI Bot Turn Execution (Host-authoritative)
  useEffect(() => {
    if (!sync.isHost || dots.winnerId) return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curDots = stateRef.current.dots;
      const move = pickBestBotMove(curDots);
      if (!move) return;
      syncRef.current.dispatchGameAction({
        type: 'DOTS_EDGE',
        playerId: activePlayerId,
        kind: move.kind,
        r: move.r,
        c: move.c,
      });
    }, 620);

    return () => clearTimeout(timer);
  }, [
    sync.isHost,
    dots.winnerId,
    dots.turnIndex,
    dots.hEdges,
    dots.vEdges,
    activePlayerId,
    activePlayerIsBot,
  ]);

  // Host-Authoritative Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.dots;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length === 0) return;

      if (action.type === 'DOTS_RESET') {
        const defaultSize: 6 | 8 | 10 =
          players.length >= 5 ? 10 : players.length >= 3 ? 8 : 6;
        const fresh = createInitialDotsState(action.gridSize ?? defaultSize);
        sync.dispatchGameAction({ type: 'DOTS_SYNC', dots: fresh });
        return;
      }

      if (action.type === 'DOTS_EDGE') {
        if (cur.winnerId) return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;

        const key = `${action.r}-${action.c}`;
        if (action.kind === 'h' && cur.hEdges[key]) return;
        if (action.kind === 'v' && cur.vEdges[key]) return;

        const nextH = action.kind === 'h' ? { ...cur.hEdges, [key]: action.playerId } : { ...cur.hEdges };
        const nextV = action.kind === 'v' ? { ...cur.vEdges, [key]: action.playerId } : { ...cur.vEdges };
        const nextBoxes = { ...cur.boxes };

        const bCount = cur.gridSize - 1;
        const adj = getAdjacentBoxes({ kind: action.kind, r: action.r, c: action.c }, bCount);
        let capturedNow = 0;

        for (const [br, bc] of adj) {
          const bKey = `${br}-${bc}`;
          if (!nextBoxes[bKey] && countBoxSides(br, bc, nextH, nextV) === 4) {
            nextBoxes[bKey] = action.playerId;
            capturedNow++;
          }
        }

        const total = bCount * bCount;
        const allDone = Object.keys(nextBoxes).length >= total;
        let winnerId: string | undefined;
        const nextPlayers = { ...s.players };

        if (allDone) {
          const counts: Record<string, number> = {};
          Object.values(nextBoxes).forEach((pid) => {
            counts[pid] = (counts[pid] ?? 0) + 1;
          });
          const sorted = [...players].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
          winnerId = sorted[0]?.id;
          if (winnerId && nextPlayers[winnerId]) {
            nextPlayers[winnerId] = {
              ...nextPlayers[winnerId],
              score: nextPlayers[winnerId].score + 150,
            };
          }
        }

        const nextTurnIndex =
          capturedNow > 0 || allDone ? cur.turnIndex : (cur.turnIndex + 1) % players.length;

        const logMsg = allDone
          ? `${s.players[winnerId ?? '']?.name ?? 'Player'} won Dots & Boxes.`
          : capturedNow > 0
          ? `${expected.name} captured ${capturedNow} box${capturedNow > 1 ? 'es' : ''} (bonus turn).`
          : `${expected.name} drew an edge.`;

        const nextState: DotsBoxesState = {
          ...cur,
          hEdges: nextH,
          vEdges: nextV,
          boxes: nextBoxes,
          turnIndex: nextTurnIndex,
          lastEdge: { kind: action.kind, r: action.r, c: action.c, playerId: action.playerId },
          winnerId,
          log: [...cur.log.slice(-10), logMsg],
        };

        sync.dispatchGameAction({
          type: 'DOTS_SYNC',
          dots: nextState,
          players: allDone ? nextPlayers : undefined,
        });
      }
    });
    return unsub;
  }, [sync]);

  const handleEdgeClick = (kind: 'h' | 'v', r: number, c: number) => {
    if (!isMyTurn) return;
    const key = `${r}-${c}`;
    if (kind === 'h' && dots.hEdges[key]) return;
    if (kind === 'v' && dots.vEdges[key]) return;

    const adj = getAdjacentBoxes({ kind, r, c }, boxCount);
    const willCapture = adj.some(
      ([br, bc]) => countBoxSides(br, bc, dots.hEdges, dots.vEdges) === 3
    );
    if (willCapture) {
      audioEngine.playCombo();
    } else {
      audioEngine.playUiPop(620);
    }

    sync.dispatchGameAction({
      type: 'DOTS_EDGE',
      playerId: sync.selfId,
      kind,
      r,
      c,
    });
  };

  // SVG Geometry (viewBox 500x500 with generous padding for pegs & hitboxes)
  const SVG_SIZE = 500;
  const PAD = 38;
  const STEP = (SVG_SIZE - PAD * 2) / boxCount;
  const activeColor = playerColorMap[activePlayerId ?? ''] ?? '#ECEAE4';

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-3.5 lg:flex-row lg:items-start lg:gap-6">
      {/* Left: Y2K Graphing/Strategy Dots & Boxes Board */}
      <div className="retro-panel relative w-full min-w-0 max-w-[min(92vw,calc(100dvh-290px),520px)] overflow-hidden sm:max-w-[min(68vw,calc(100dvh-265px),560px)] lg:max-w-[min(48vw,calc(100dvh-165px),580px)]">
        <div className="retro-titlebar flex h-6 items-center justify-between gap-2 px-2.5">
          <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
            DOTS_BOXES
          </span>
          <div className="flex items-center gap-1">
            {sync.isHost && (
              <div className="flex items-center gap-1">
                {([6, 8, 10] as const).map((sz) => (
                  <button
                    key={sz}
                    onClick={() => {
                      manualSizeRef.current = true;
                      sync.dispatchGameAction({ type: 'DOTS_RESET', gridSize: sz });
                    }}
                    className={`px-1.5 py-0.5 font-pixel text-[9px] ${
                      gridSize === sz
                        ? 'retro-btn-amber font-bold'
                        : 'retro-btn text-[#C2C7D0]'
                    }`}
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => sync.dispatchGameAction({ type: 'DOTS_RESET', gridSize })}
              className="retro-btn flex items-center gap-1 px-1.5 py-0.5 font-pixel text-[9px] uppercase lg:hidden"
              title="Reset board"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>RST</span>
            </button>
          </div>
        </div>

        <div className="p-2 sm:p-2.5">
          {/* Backlit LCD Turn Status Strip */}
          {!dots.winnerId && (
            <div className="retro-lcd mb-2 flex items-center justify-between px-2.5 py-1 text-[11px]">
              <span className="truncate font-pixel text-[10px] uppercase">
                ► {activePlayer?.isBot ? 'CPU: ' : ''}
                {(activePlayer?.name ?? '...').toUpperCase()} —{' '}
                {isMyTurn ? 'DRAW EDGE' : activePlayer?.isBot ? 'THINKING...' : 'WAIT'}
              </span>
              <span className="font-pixel text-[9px] uppercase">
                {remainingBoxes} LEFT
              </span>
            </div>
          )}

          {/* Recessed Square SVG Board */}
          <div className="retro-well relative mx-auto aspect-square w-full overflow-hidden">
          <svg viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`} className="h-full w-full select-none">
            {/* 1. Captured Boxes */}
            {Array.from({ length: boxCount }, (_, r) =>
              Array.from({ length: boxCount }, (_, c) => {
                const ownerId = dots.boxes[`${r}-${c}`];
                if (!ownerId) return null;
                const color = playerColorMap[ownerId] ?? '#ECEAE4';
                const owner = sync.roomState.players[ownerId];
                const initials = (owner?.name ?? 'P').slice(0, 2).toUpperCase();
                return (
                  <g key={`box-${r}-${c}`}>
                    <rect
                      x={PAD + c * STEP + 4}
                      y={PAD + r * STEP + 4}
                      width={STEP - 8}
                      height={STEP - 8}
                      rx="6"
                      fill={color}
                      fillOpacity="0.22"
                    />
                    <text
                      x={PAD + (c + 0.5) * STEP}
                      y={PAD + (r + 0.5) * STEP + 5}
                      fontSize={gridSize === 8 ? '12' : '15'}
                      fontWeight="600"
                      fill={color}
                      textAnchor="middle"
                    >
                      {initials}
                    </text>
                  </g>
                );
              })
            )}

            {/* 2. Horizontal Edges */}
            {Array.from({ length: gridSize }, (_, r) =>
              Array.from({ length: boxCount }, (_, c) => {
                const key = `${r}-${c}`;
                const edgeKey = `h-${key}`;
                const ownerId = dots.hEdges[key];
                const x1 = PAD + c * STEP;
                const y1 = PAD + r * STEP;
                const x2 = x1 + STEP;
                const isHov = hoveredEdge === edgeKey && !ownerId && isMyTurn;
                const isLast =
                  dots.lastEdge?.kind === 'h' &&
                  dots.lastEdge.r === r &&
                  dots.lastEdge.c === c;
                const strokeColor = ownerId
                  ? playerColorMap[ownerId] ?? '#ECEAE4'
                  : isHov
                  ? activeColor
                  : 'rgba(255,255,255,0.08)';

                return (
                  <g
                    key={edgeKey}
                    onMouseEnter={() => isMyTurn && !ownerId && setHoveredEdge(edgeKey)}
                    onMouseLeave={() => setHoveredEdge(null)}
                    onClick={() => handleEdgeClick('h', r, c)}
                    className={!ownerId && isMyTurn ? 'cursor-pointer' : ''}
                  >
                    {/* Generous 44px+ touch target */}
                    <rect
                      x={x1 + 6}
                      y={y1 - 22}
                      width={STEP - 12}
                      height={44}
                      fill="transparent"
                    />
                    <line
                      x1={x1 + 6}
                      y1={y1}
                      x2={x2 - 6}
                      y2={y1}
                      stroke={strokeColor}
                      strokeWidth={ownerId ? (isLast ? 6.5 : 5) : isHov ? 4 : 1.5}
                      strokeDasharray={ownerId ? undefined : '4 4'}
                      strokeOpacity={ownerId ? 1 : isHov ? 0.7 : 0.45}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })
            )}

            {/* 3. Vertical Edges */}
            {Array.from({ length: boxCount }, (_, r) =>
              Array.from({ length: gridSize }, (_, c) => {
                const key = `${r}-${c}`;
                const edgeKey = `v-${key}`;
                const ownerId = dots.vEdges[key];
                const x1 = PAD + c * STEP;
                const y1 = PAD + r * STEP;
                const y2 = y1 + STEP;
                const isHov = hoveredEdge === edgeKey && !ownerId && isMyTurn;
                const isLast =
                  dots.lastEdge?.kind === 'v' &&
                  dots.lastEdge.r === r &&
                  dots.lastEdge.c === c;
                const strokeColor = ownerId
                  ? playerColorMap[ownerId] ?? '#ECEAE4'
                  : isHov
                  ? activeColor
                  : 'rgba(255,255,255,0.08)';

                return (
                  <g
                    key={edgeKey}
                    onMouseEnter={() => isMyTurn && !ownerId && setHoveredEdge(edgeKey)}
                    onMouseLeave={() => setHoveredEdge(null)}
                    onClick={() => handleEdgeClick('v', r, c)}
                    className={!ownerId && isMyTurn ? 'cursor-pointer' : ''}
                  >
                    {/* Generous 44px+ touch target */}
                    <rect
                      x={x1 - 22}
                      y={y1 + 6}
                      width={44}
                      height={STEP - 12}
                      fill="transparent"
                    />
                    <line
                      x1={x1}
                      y1={y1 + 6}
                      x2={x1}
                      y2={y2 - 6}
                      stroke={strokeColor}
                      strokeWidth={ownerId ? (isLast ? 6.5 : 5) : isHov ? 4 : 1.5}
                      strokeDasharray={ownerId ? undefined : '4 4'}
                      strokeOpacity={ownerId ? 1 : isHov ? 0.7 : 0.45}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })
            )}

            {/* 4. Square Metallic Dot Pegs */}
            {Array.from({ length: gridSize }, (_, r) =>
              Array.from({ length: gridSize }, (_, c) => {
                const pegSize = gridSize >= 10 ? 7 : gridSize === 8 ? 9 : 11;
                const innerSize = gridSize >= 10 ? 3 : 4;
                const px = PAD + c * STEP;
                const py = PAD + r * STEP;
                return (
                  <g key={`dot-${r}-${c}`} className="pointer-events-none">
                    <rect
                      x={px - pegSize / 2}
                      y={py - pegSize / 2}
                      width={pegSize}
                      height={pegSize}
                      fill="#ECE8DD"
                      stroke="#101216"
                      strokeWidth="1.5"
                    />
                    <rect
                      x={px - innerSize / 2}
                      y={py - innerSize / 2}
                      width={innerSize}
                      height={innerSize}
                      fill="#E5A93B"
                    />
                  </g>
                );
              })
            )}
          </svg>

          {dots.winnerId && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#121513]/95">
              <Trophy className="h-9 w-9 text-[#E5A93B]" />
              <h3 className="mt-2 font-pixel text-sm uppercase text-[#8CE070]">
                {sync.roomState.players[dots.winnerId]?.name ?? 'Winner'} WINS
              </h3>
              <p className="mt-1 font-mono text-xs text-[#E5A93B]">
                {playerScores[dots.winnerId] ?? 0} BOXES CAPTURED
              </p>
              <button
                onClick={() => sync.dispatchGameAction({ type: 'DOTS_RESET', gridSize })}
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

      {/* Right / Bottom Scoreboard & Activity */}
      <div className="flex w-full max-w-[min(92vw,520px)] shrink-0 flex-col gap-3 sm:max-w-[min(68vw,560px)] lg:w-[280px] lg:max-w-[280px]">
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              BOX_SCOREBOARD
            </span>
            <span className="font-pixel text-[9px] text-[#E5A93B]">
              {claimedCount}/{totalBoxes}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-2.5 lg:grid-cols-1">
            {sync.playerList.map((p, idx) => {
              const color = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
              const isTurn = p.id === activePlayerId && !dots.winnerId;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 ${
                    isTurn ? 'retro-lcd' : 'retro-well'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 border border-[#0A0C0B]"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate text-xs font-semibold">
                      {p.name}
                    </span>
                  </div>
                  <span className="ml-2 font-pixel text-xs font-bold">
                    {playerScores[p.id] ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="retro-panel hidden items-center justify-between p-3 lg:flex">
          <span className="truncate text-[11px] text-[#9DA5B4]">
            &gt; {dots.log[dots.log.length - 1] ?? 'Complete a box for a bonus turn.'}
          </span>
          <button
            onClick={() => sync.dispatchGameAction({ type: 'DOTS_RESET', gridSize })}
            className="retro-btn ml-2 flex shrink-0 items-center gap-1 px-2.5 py-1.5 font-pixel text-[10px] uppercase"
          >
            <RotateCcw className="h-3 w-3" />
            RST
          </button>
        </div>
      </div>
    </div>
  );
}
