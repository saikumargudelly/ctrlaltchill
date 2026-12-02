'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialSosState } from '@/hooks/useRoomSync';
import type { SosLine, SosState } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface SosGameProps {
  sync: RoomSyncContext;
}

const PLAYER_PIGMENTS = ['#C93B3B', '#2E8B57', '#E5A93B', '#2B6CB0', '#805AD5'];

const ALL_DIRS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const AXIS_DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

function findNewSosLines(
  board: Record<string, 'S' | 'O'>,
  r: number,
  c: number,
  letter: 'S' | 'O',
  gridSize: number,
  playerId: string
): SosLine[] {
  const found: SosLine[] = [];
  const inBounds = (rr: number, cc: number) =>
    rr >= 0 && rr < gridSize && cc >= 0 && cc < gridSize;

  if (letter === 'S') {
    for (const [dr, dc] of ALL_DIRS) {
      const r1 = r + dr;
      const c1 = c + dc;
      const r2 = r + dr * 2;
      const c2 = c + dc * 2;
      if (
        inBounds(r2, c2) &&
        board[`${r1}-${c1}`] === 'O' &&
        board[`${r2}-${c2}`] === 'S'
      ) {
        found.push({ r1: r, c1: c, r2, c2, playerId });
      }
    }
  } else {
    for (const [dr, dc] of AXIS_DIRS) {
      const rA = r - dr;
      const cA = c - dc;
      const rB = r + dr;
      const cB = c + dc;
      if (
        inBounds(rA, cA) &&
        inBounds(rB, cB) &&
        board[`${rA}-${cA}`] === 'S' &&
        board[`${rB}-${cB}`] === 'S'
      ) {
        found.push({ r1: rA, c1: cA, r2: rB, c2: cB, playerId });
      }
    }
  }
  return found;
}

function createsOpponentOpportunity(
  board: Record<string, 'S' | 'O'>,
  r: number,
  c: number,
  letter: 'S' | 'O',
  gridSize: number
): boolean {
  const sim = { ...board, [`${r}-${c}`]: letter };
  const inBounds = (rr: number, cc: number) =>
    rr >= 0 && rr < gridSize && cc >= 0 && cc < gridSize;

  for (let rr = 0; rr < gridSize; rr++) {
    for (let cc = 0; cc < gridSize; cc++) {
      if (sim[`${rr}-${cc}`]) continue;
      if (Math.abs(rr - r) > 2 || Math.abs(cc - c) > 2) continue;
      if (!inBounds(rr, cc)) continue;
      if (findNewSosLines(sim, rr, cc, 'S', gridSize, 'sim').length > 0) return true;
      if (findNewSosLines(sim, rr, cc, 'O', gridSize, 'sim').length > 0) return true;
    }
  }
  return false;
}

function pickSosBotMove(
  state: SosState
): { r: number; c: number; letter: 'S' | 'O' } | null {
  const n = state.gridSize;
  const openCells: [number, number][] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!state.board[`${r}-${c}`]) openCells.push([r, c]);
    }
  }
  if (openCells.length === 0) return null;

  // 1. Score immediately if any (cell, letter) forms >= 1 S-O-S
  let bestScoreMove: { r: number; c: number; letter: 'S' | 'O'; count: number } | null = null;
  for (const [r, c] of openCells) {
    for (const letter of ['S', 'O'] as const) {
      const count = findNewSosLines(state.board, r, c, letter, n, 'bot').length;
      if (count > 0 && (!bestScoreMove || count > bestScoreMove.count)) {
        bestScoreMove = { r, c, letter, count };
      }
    }
  }
  if (bestScoreMove) {
    return { r: bestScoreMove.r, c: bestScoreMove.c, letter: bestScoreMove.letter };
  }

  // 2. Safe moves that don't hand an immediate S-O-S to the next player
  const safeMoves: { r: number; c: number; letter: 'S' | 'O' }[] = [];
  for (const [r, c] of openCells) {
    for (const letter of ['S', 'O'] as const) {
      if (!createsOpponentOpportunity(state.board, r, c, letter, n)) {
        safeMoves.push({ r, c, letter });
      }
    }
  }
  if (safeMoves.length > 0) {
    return safeMoves[Math.floor(Math.random() * safeMoves.length)];
  }

  // 3. Fallback
  const [rr, cc] = openCells[Math.floor(Math.random() * openCells.length)];
  return { r: rr, c: cc, letter: Math.random() < 0.5 ? 'S' : 'O' };
}

export function SosGame({ sync }: SosGameProps) {
  const sos = sync.roomState.sos;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const [selectedLetter, setSelectedLetter] = useState<'S' | 'O'>('S');
  const manualSizeRef = useRef(false);

  const activePlayer = sync.playerList[sos.turnIndex % Math.max(1, sync.playerList.length)];
  const activePlayerId = activePlayer?.id;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isMyTurn = activePlayerId === sync.selfId && !sos.winnerId;

  const playerColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    sync.playerList.forEach((p, idx) => {
      map[p.id] = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
    });
    return map;
  }, [sync.playerList]);

  // Keyboard shortcuts S and O
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 's' || e.key === 'S') setSelectedLetter('S');
      if (e.key === 'o' || e.key === 'O') setSelectedLetter('O');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-adapt 6x6 (2-3P) vs 8x8 (4-5P) on empty board
  useEffect(() => {
    if (!sync.isHost || manualSizeRef.current) return;
    if (Object.keys(sos.board).length > 0 || sos.winnerId) return;
    const targetSize: 6 | 8 = sync.playerList.length >= 4 ? 8 : 6;
    if (sos.gridSize !== targetSize) {
      sync.dispatchGameAction({
        type: 'SOS_SYNC',
        sos: createInitialSosState(targetSize),
      });
    }
  }, [sync.isHost, sync.playerList.length, sos.board, sos.gridSize, sos.winnerId, sync]);

  // AI Bot Turn Execution
  useEffect(() => {
    if (!sync.isHost || sos.winnerId) return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curSos = stateRef.current.sos;
      const move = pickSosBotMove(curSos);
      if (!move) return;
      syncRef.current.dispatchGameAction({
        type: 'SOS_PLACE',
        playerId: activePlayerId,
        r: move.r,
        c: move.c,
        letter: move.letter,
      });
    }, 680);

    return () => clearTimeout(timer);
  }, [sync.isHost, sos.winnerId, sos.turnIndex, sos.board, activePlayerId, activePlayerIsBot]);

  // Host-Authoritative Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.sos;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length === 0) return;

      if (action.type === 'SOS_RESET') {
        const defSize: 6 | 8 = players.length >= 4 ? 8 : 6;
        const fresh = createInitialSosState(action.gridSize ?? defSize);
        sync.dispatchGameAction({ type: 'SOS_SYNC', sos: fresh });
        return;
      }

      if (action.type === 'SOS_PLACE') {
        if (cur.winnerId) return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;

        const key = `${action.r}-${action.c}`;
        if (cur.board[key]) return;

        const nextBoard = { ...cur.board, [key]: action.letter };
        const newLines = findNewSosLines(
          nextBoard,
          action.r,
          action.c,
          action.letter,
          cur.gridSize,
          action.playerId
        );
        const nextLines = [...cur.lines, ...newLines];
        const nextScores = { ...cur.scores };
        if (newLines.length > 0) {
          nextScores[action.playerId] = (nextScores[action.playerId] ?? 0) + newLines.length;
        }

        const totalCells = cur.gridSize * cur.gridSize;
        const boardFull = Object.keys(nextBoard).length >= totalCells;
        let winnerId: string | undefined;
        const nextPlayers = { ...s.players };

        if (boardFull) {
          const sorted = [...players].sort(
            (a, b) => (nextScores[b.id] ?? 0) - (nextScores[a.id] ?? 0)
          );
          winnerId = sorted[0]?.id;
          if (winnerId && nextPlayers[winnerId]) {
            nextPlayers[winnerId] = {
              ...nextPlayers[winnerId],
              score: nextPlayers[winnerId].score + 150,
            };
          }
        }

        const nextTurnIndex =
          newLines.length > 0 || boardFull
            ? cur.turnIndex
            : (cur.turnIndex + 1) % players.length;

        const logMsg = boardFull
          ? `${s.players[winnerId ?? '']?.name ?? 'Player'} won SOS!`
          : newLines.length > 0
          ? `${expected.name} scored ${newLines.length} SOS (bonus turn)!`
          : `${expected.name} placed ${action.letter}.`;

        const nextState: SosState = {
          ...cur,
          board: nextBoard,
          lines: nextLines,
          scores: nextScores,
          turnIndex: nextTurnIndex,
          winnerId,
          log: [...cur.log.slice(-10), logMsg],
        };

        sync.dispatchGameAction({
          type: 'SOS_SYNC',
          sos: nextState,
          players: boardFull ? nextPlayers : undefined,
        });
      }
    });
    return unsub;
  }, [sync]);

  const handleCellClick = (r: number, c: number) => {
    if (!isMyTurn || sos.board[`${r}-${c}`]) return;
    const willScore =
      findNewSosLines(sos.board, r, c, selectedLetter, sos.gridSize, sync.selfId).length > 0;
    if (willScore) audioEngine.playCombo();
    else audioEngine.playUiPop(selectedLetter === 'S' ? 580 : 480);

    sync.dispatchGameAction({
      type: 'SOS_PLACE',
      playerId: sync.selfId,
      r,
      c,
      letter: selectedLetter,
    });
  };

  const n = sos.gridSize;
  const cellStep = 500 / n;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-3.5 lg:flex-row lg:items-start lg:gap-6">
      {/* Left: SOS Grid */}
      <div className="retro-panel relative w-full min-w-0 max-w-[min(92vw,calc(100dvh-290px),520px)] overflow-hidden sm:max-w-[min(68vw,calc(100dvh-265px),560px)] lg:max-w-[min(46vw,calc(100dvh-165px),540px)]">
        <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
          <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
            SOS_GRID_{n}X{n}
          </span>
          <div className="flex items-center gap-1">
            {sync.isHost &&
              ([6, 8] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => {
                    manualSizeRef.current = true;
                    sync.dispatchGameAction({ type: 'SOS_RESET', gridSize: sz });
                  }}
                  className={`px-1.5 py-0.5 font-pixel text-[8px] ${
                    n === sz ? 'retro-btn-amber font-bold' : 'retro-btn text-[#C2C7D0]'
                  }`}
                >
                  {sz}×{sz}
                </button>
              ))}
            <button
              type="button"
              onClick={() => sync.dispatchGameAction({ type: 'SOS_RESET', gridSize: n })}
              className="retro-btn flex items-center gap-1 px-1.5 py-0.5 font-pixel text-[8px] uppercase lg:hidden"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>RST</span>
            </button>
          </div>
        </div>

        <div className="p-2.5 sm:p-3">
          {/* LCD Turn Strip + S/O Toggle */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="retro-lcd flex min-w-0 flex-1 items-center justify-between px-2.5 py-1 text-[11px]">
              <span className="truncate font-pixel text-[10px] uppercase">
                ► {activePlayer?.isBot ? 'CPU: ' : ''}
                {(activePlayer?.name ?? '...').toUpperCase()} —{' '}
                {sos.winnerId ? 'GAME OVER' : isMyTurn ? `PLACE ${selectedLetter}` : 'WAIT'}
              </span>
            </div>

            {/* Chunky 2-Position Hardware S / O Switch */}
            <div className="retro-well flex shrink-0 items-center gap-1 p-0.5">
              {(['S', 'O'] as const).map((ltr) => (
                <button
                  key={ltr}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiPop(ltr === 'S' ? 600 : 500);
                    setSelectedLetter(ltr);
                  }}
                  className={`min-w-[34px] px-2.5 py-1 font-pixel text-xs font-bold ${
                    selectedLetter === ltr
                      ? 'retro-btn-amber'
                      : 'retro-btn text-[#9DA5B4]'
                  }`}
                >
                  {ltr}
                </button>
              ))}
            </div>
          </div>

          <div className="retro-well relative aspect-square w-full overflow-hidden p-1.5">
            <div
              className="grid h-full w-full gap-1"
              style={{
                gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: n }, (_, r) =>
                Array.from({ length: n }, (_, c) => {
                  const val = sos.board[`${r}-${c}`];
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      disabled={!isMyTurn || Boolean(val)}
                      onClick={() => handleCellClick(r, c)}
                      className={`flex items-center justify-center font-pixel text-sm font-bold sm:text-base ${
                        val
                          ? 'retro-well text-[#ECE8DD]'
                          : isMyTurn
                          ? 'retro-btn cursor-pointer text-[#6B7280]'
                          : 'retro-well cursor-default'
                      }`}
                    >
                      {val ?? ''}
                    </button>
                  );
                })
              )}
            </div>

            {/* Permanent S-O-S Strike Lines */}
            <svg
              viewBox="0 0 500 500"
              className="pointer-events-none absolute inset-0 h-full w-full p-1.5"
            >
              {sos.lines.map((ln, idx) => (
                <line
                  key={idx}
                  x1={(ln.c1 + 0.5) * cellStep}
                  y1={(ln.r1 + 0.5) * cellStep}
                  x2={(ln.c2 + 0.5) * cellStep}
                  y2={(ln.r2 + 0.5) * cellStep}
                  stroke={playerColorMap[ln.playerId] ?? '#E5A93B'}
                  strokeWidth="6"
                  strokeOpacity="0.82"
                  strokeLinecap="round"
                />
              ))}
            </svg>

            {sos.winnerId && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#121513]/95 p-4 text-center">
                <Trophy className="h-9 w-9 text-[#E5A93B]" />
                <h3 className="mt-2 font-pixel text-sm uppercase text-[#8CE070]">
                  {sync.roomState.players[sos.winnerId]?.name ?? 'Winner'} WINS SOS
                </h3>
                <p className="mt-1 font-mono text-xs text-[#E5A93B]">
                  {sos.scores[sos.winnerId] ?? 0} SEQUENCES FORMED
                </p>
                <button
                  onClick={() => sync.dispatchGameAction({ type: 'SOS_RESET', gridSize: n })}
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

      {/* Right Scoreboard & Log */}
      <div className="flex w-full max-w-[min(92vw,500px)] shrink-0 flex-col gap-3 sm:max-w-[min(68vw,540px)] lg:w-[280px] lg:max-w-[280px]">
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              SOS_SCOREBOARD
            </span>
            <span className="font-pixel text-[9px] text-[#E5A93B]">
              {sos.lines.length} LINES
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-2.5 lg:grid-cols-1">
            {sync.playerList.map((p, idx) => {
              const color = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
              const isTurn = p.id === activePlayerId && !sos.winnerId;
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
                    <span className="truncate text-xs font-semibold">{p.name}</span>
                  </div>
                  <span className="ml-2 font-pixel text-xs font-bold">
                    {sos.scores[p.id] ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="retro-panel hidden items-center justify-between p-3 lg:flex">
          <span className="truncate text-[11px] text-[#9DA5B4]">
            &gt; {sos.log[sos.log.length - 1] ?? 'Keys [S] / [O] switch letter.'}
          </span>
          <button
            onClick={() => sync.dispatchGameAction({ type: 'SOS_RESET', gridSize: n })}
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
