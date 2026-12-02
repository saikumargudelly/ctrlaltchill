'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, RotateCcw, Shuffle, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialBingoState } from '@/hooks/useRoomSync';
import type { BingoState } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface NotebookBingoProps {
  sync: RoomSyncContext;
}

const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

// 12 possible 5-cell lines: 5 rows, 5 cols, 2 diagonals (centers in 500x500 viewBox)
const BINGO_LINES: { indices: number[]; x1: number; y1: number; x2: number; y2: number }[] = [
  ...[0, 1, 2, 3, 4].map((r) => ({
    indices: [r * 5, r * 5 + 1, r * 5 + 2, r * 5 + 3, r * 5 + 4],
    x1: 30,
    y1: r * 100 + 50,
    x2: 470,
    y2: r * 100 + 50,
  })),
  ...[0, 1, 2, 3, 4].map((c) => ({
    indices: [c, c + 5, c + 10, c + 15, c + 20],
    x1: c * 100 + 50,
    y1: 30,
    x2: c * 100 + 50,
    y2: 470,
  })),
  { indices: [0, 6, 12, 18, 24], x1: 35, y1: 35, x2: 465, y2: 465 },
  { indices: [4, 8, 12, 16, 20], x1: 465, y1: 35, x2: 35, y2: 465 },
];

function createShuffledGrid(): number[] {
  const arr = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getCompletedLines(grid: number[], calledSet: Set<number>) {
  return BINGO_LINES.filter((line) => line.indices.every((idx) => calledSet.has(grid[idx])));
}

function pickBotNumber(grid: number[], called: number[]): number | null {
  const calledSet = new Set(called);
  let bestNum: number | null = null;
  let bestProgress = -1;

  for (const line of BINGO_LINES) {
    const unmarked = line.indices.map((idx) => grid[idx]).filter((n) => !calledSet.has(n));
    if (unmarked.length === 0) continue;
    const progress = 5 - unmarked.length;
    if (progress > bestProgress) {
      bestProgress = progress;
      bestNum = unmarked[Math.floor(Math.random() * unmarked.length)];
    }
  }

  if (bestNum !== null) return bestNum;
  return grid.find((n) => !calledSet.has(n)) ?? null;
}

export function NotebookBingo({ sync }: NotebookBingoProps) {
  const bingo = sync.roomState.bingo;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const [manualGrid, setManualGrid] = useState<number[] | null>(null);
  const [nextManualNum, setNextManualNum] = useState(1);

  const activePlayer = sync.playerList[bingo.turnIndex % Math.max(1, sync.playerList.length)];
  const activePlayerId = activePlayer?.id;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isFinished = bingo.winnerIds.length > 0;
  const isMyTurn = activePlayerId === sync.selfId && !isFinished;
  const canEditSetup = bingo.called.length === 0 && !isFinished;

  const calledSet = useMemo(() => new Set(bingo.called), [bingo.called]);

  // Cancel manual fill if someone else calls #1
  useEffect(() => {
    if (bingo.called.length > 0 && manualGrid !== null) {
      setManualGrid(null);
      setNextManualNum(1);
    }
  }, [bingo.called.length, manualGrid]);

  // Ensure every player has a 5x5 grid (Host-authoritative)
  useEffect(() => {
    if (!sync.isHost) return;
    const missing = sync.playerList.some(
      (p) => !bingo.grids[p.id] || bingo.grids[p.id].length !== 25
    );
    if (!missing) return;

    const nextGrids = { ...bingo.grids };
    sync.playerList.forEach((p) => {
      if (!nextGrids[p.id] || nextGrids[p.id].length !== 25) {
        nextGrids[p.id] = createShuffledGrid();
      }
    });
    sync.dispatchGameAction({
      type: 'BINGO_SYNC',
      bingo: { ...bingo, grids: nextGrids },
    });
  }, [sync.isHost, sync.playerList, bingo, sync]);

  // AI Bot Turn Execution
  useEffect(() => {
    if (!sync.isHost || isFinished) return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curBingo = stateRef.current.bingo;
      const botGrid = curBingo.grids[activePlayerId];
      if (!botGrid) return;
      const pick = pickBotNumber(botGrid, curBingo.called);
      if (pick === null) return;
      syncRef.current.dispatchGameAction({
        type: 'BINGO_CALL',
        playerId: activePlayerId,
        num: pick,
      });
    }, 800);

    return () => clearTimeout(timer);
  }, [sync.isHost, isFinished, bingo.turnIndex, bingo.called, activePlayerId, activePlayerIsBot]);

  // Host-Authoritative Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.bingo;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length === 0) return;

      if (action.type === 'BINGO_RESET') {
        const fresh = createInitialBingoState();
        players.forEach((p) => {
          fresh.grids[p.id] = createShuffledGrid();
        });
        sync.dispatchGameAction({ type: 'BINGO_SYNC', bingo: fresh });
        return;
      }

      if (action.type === 'BINGO_SHUFFLE') {
        if (cur.called.length > 0) return;
        sync.dispatchGameAction({
          type: 'BINGO_SYNC',
          bingo: {
            ...cur,
            grids: { ...cur.grids, [action.playerId]: action.grid },
          },
        });
        return;
      }

      if (action.type === 'BINGO_CALL') {
        if (cur.winnerIds.length > 0) return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;
        if (cur.called.includes(action.num)) return;

        const nextCalled = [...cur.called, action.num];
        const nextSet = new Set(nextCalled);

        const winners: string[] = [];
        players.forEach((p) => {
          const g = cur.grids[p.id];
          if (g && getCompletedLines(g, nextSet).length >= 5) {
            winners.push(p.id);
          }
        });

        const nextPlayers = { ...s.players };
        if (winners.length > 0) {
          winners.forEach((wid) => {
            if (nextPlayers[wid]) {
              nextPlayers[wid] = {
                ...nextPlayers[wid],
                score: nextPlayers[wid].score + 150,
              };
            }
          });
        }

        const winNames = winners.map((id) => s.players[id]?.name ?? 'Player').join(' & ');
        const logMsg =
          winners.length > 0
            ? `B-I-N-G-O! ${winNames} completed 5 lines!`
            : `${expected.name} called #${action.num}.`;

        const nextState: BingoState = {
          ...cur,
          called: nextCalled,
          turnIndex: winners.length > 0 ? cur.turnIndex : (cur.turnIndex + 1) % players.length,
          winnerIds: winners,
          log: [...cur.log.slice(-10), logMsg],
        };

        sync.dispatchGameAction({
          type: 'BINGO_SYNC',
          bingo: nextState,
          players: winners.length > 0 ? nextPlayers : undefined,
        });
      }
    });
    return unsub;
  }, [sync]);

  const myGrid = useMemo(
    () => bingo.grids[sync.selfId] ?? Array.from({ length: 25 }, (_, i) => i + 1),
    [bingo.grids, sync.selfId]
  );
  const displayGrid = manualGrid ?? myGrid;
  const myCompletedLines = useMemo(
    () => (manualGrid ? [] : getCompletedLines(myGrid, calledSet)),
    [manualGrid, myGrid, calledSet]
  );

  const prevLineCountRef = useRef(0);
  useEffect(() => {
    if (myCompletedLines.length > prevLineCountRef.current) {
      audioEngine.playCombo();
    }
    prevLineCountRef.current = myCompletedLines.length;
  }, [myCompletedLines.length]);

  const handleCellClick = (cellIdx: number, num: number) => {
    // Manual Fill mode before first call
    if (manualGrid !== null && canEditSetup) {
      if (manualGrid[cellIdx] !== 0) return;
      audioEngine.playUiPop(480 + nextManualNum * 12);
      const updated = [...manualGrid];
      updated[cellIdx] = nextManualNum;
      if (nextManualNum >= 25) {
        setManualGrid(null);
        setNextManualNum(1);
        sync.dispatchGameAction({
          type: 'BINGO_SHUFFLE',
          playerId: sync.selfId,
          grid: updated,
        });
      } else {
        setManualGrid(updated);
        setNextManualNum(nextManualNum + 1);
      }
      return;
    }

    if (!isMyTurn || calledSet.has(num)) return;
    audioEngine.playUiPop(600);
    sync.dispatchGameAction({ type: 'BINGO_CALL', playerId: sync.selfId, num });
  };

  const handleShuffle = () => {
    if (!canEditSetup) return;
    setManualGrid(null);
    setNextManualNum(1);
    audioEngine.playDiceRattle();
    sync.dispatchGameAction({
      type: 'BINGO_SHUFFLE',
      playerId: sync.selfId,
      grid: createShuffledGrid(),
    });
  };

  const handleStartManualFill = () => {
    if (!canEditSetup) return;
    audioEngine.playUiPop(540);
    setManualGrid(Array(25).fill(0));
    setNextManualNum(1);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-3.5 lg:flex-row lg:items-start lg:gap-6">
      {/* Left: 5x5 Notebook Bingo Card */}
      <div className="retro-panel relative w-full min-w-0 max-w-[min(92vw,calc(100dvh-290px),500px)] overflow-hidden sm:max-w-[min(68vw,calc(100dvh-265px),540px)] lg:max-w-[min(46vw,calc(100dvh-165px),520px)]">
        <div className="retro-titlebar flex h-6 items-center justify-between gap-2 px-2.5">
          <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
            NOTEBOOK_BINGO_5X5
          </span>
          <div className="flex items-center gap-1">
            {canEditSetup && (
              <>
                <button
                  type="button"
                  onClick={handleShuffle}
                  className="retro-btn flex items-center gap-1 px-1.5 py-0.5 font-pixel text-[8px] uppercase text-[#E5A93B]"
                >
                  <Shuffle className="h-2.5 w-2.5" />
                  <span>SHUFFLE 1-25</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartManualFill}
                  className={`flex items-center gap-1 px-1.5 py-0.5 font-pixel text-[8px] uppercase ${
                    manualGrid !== null ? 'retro-btn-amber font-bold' : 'retro-btn text-[#C2C7D0]'
                  }`}
                >
                  <Pencil className="h-2.5 w-2.5" />
                  <span>MANUAL FILL</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => sync.dispatchGameAction({ type: 'BINGO_RESET' })}
              className="retro-btn flex items-center gap-1 px-1.5 py-0.5 font-pixel text-[8px] uppercase lg:hidden"
              title="New grid"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>RST</span>
            </button>
          </div>
        </div>

        <div className="p-2.5 sm:p-3">
          {/* Sequential B - I - N - G - O Letter-Cutting Header */}
          <div className="mb-2 grid grid-cols-5 gap-1.5">
            {BINGO_LETTERS.map((letter, idx) => {
              const isCut = myCompletedLines.length > idx;
              return (
                <div
                  key={letter}
                  className={`relative flex items-center justify-center overflow-hidden py-1 font-pixel text-sm font-bold sm:text-base ${
                    isCut ? 'retro-lcd text-[#8CE070]' : 'retro-well text-[#4B5262]'
                  }`}
                >
                  <span>{letter}</span>
                  {isCut && (
                    <svg
                      viewBox="0 0 40 40"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <line
                        x1="6"
                        y1="34"
                        x2="34"
                        y2="6"
                        stroke="#E5A93B"
                        strokeWidth="3.5"
                        strokeLinecap="square"
                      />
                    </svg>
                  )}
                </div>
              );
            })}
          </div>

          {/* Backlit LCD Status Strip */}
          {!isFinished && (
            <div className="retro-lcd mb-2 flex items-center justify-between px-2.5 py-1 text-[11px]">
              <span className="truncate font-pixel text-[10px] uppercase">
                ►{' '}
                {manualGrid !== null
                  ? `TAP EMPTY CELL TO PLACE #${nextManualNum}/25`
                  : `${activePlayer?.isBot ? 'CPU: ' : ''}${(activePlayer?.name ?? '...').toUpperCase()} — ${
                      isMyTurn ? 'CALL NUMBER' : activePlayer?.isBot ? 'PICKING...' : 'WAIT'
                    }`}
              </span>
              <span className="font-pixel text-[9px] text-[#E5A93B]">
                {bingo.called.length}/25
              </span>
            </div>
          )}

          {/* 5x5 Recessed Grid + Animated Strike-Through Overlay */}
          <div className="retro-well relative aspect-square w-full overflow-hidden p-1.5 sm:p-2">
            <div className="grid h-full w-full grid-cols-5 grid-rows-5 gap-1 sm:gap-1.5">
              {displayGrid.map((num, cellIdx) => {
                const isEmptyManual = manualGrid !== null && num === 0;
                const isCalled = manualGrid === null && calledSet.has(num);
                const isLastCalled =
                  manualGrid === null && bingo.called[bingo.called.length - 1] === num;
                const clickable = isEmptyManual || (manualGrid === null && isMyTurn && !isCalled);

                return (
                  <button
                    key={cellIdx}
                    type="button"
                    disabled={!clickable}
                    onClick={() => handleCellClick(cellIdx, num)}
                    className={`relative flex items-center justify-center overflow-hidden font-pixel text-sm font-bold transition sm:text-base ${
                      isEmptyManual
                        ? 'retro-btn cursor-pointer text-[#4B5262]'
                        : isCalled
                        ? isLastCalled
                          ? 'retro-btn-active border-[#E5A93B] bg-[#2D2817] text-[#E5A93B]/65'
                          : 'retro-btn-active bg-[#1B261E] text-[#8CE070]/50'
                        : clickable
                        ? 'retro-btn cursor-pointer text-[#E6E8EC]'
                        : 'retro-well cursor-default text-[#9DA5B4]'
                    }`}
                  >
                    <span>{isEmptyManual ? '·' : num}</span>
                    {isCalled && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg font-bold text-[#E5A93B] sm:text-xl"
                      >
                        ✕
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Animated 5-Cell Strike-Through Lines */}
            <svg
              viewBox="0 0 500 500"
              className="pointer-events-none absolute inset-0 h-full w-full p-1.5 sm:p-2"
            >
              {myCompletedLines.map((line) => (
                <line
                  key={line.indices.join('-')}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke="#E5A93B"
                  strokeWidth="5"
                  strokeLinecap="square"
                  className="animate-bingo-strike"
                />
              ))}
            </svg>

            {isFinished && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#121513]/95 p-4 text-center">
                <Trophy className="h-9 w-9 text-[#E5A93B]" />
                <h3 className="mt-2 font-pixel text-sm uppercase text-[#8CE070]">
                  ★ B-I-N-G-O!{' '}
                  {bingo.winnerIds
                    .map((id) => sync.roomState.players[id]?.name ?? 'Winner')
                    .join(' & ')}{' '}
                  WINS ROUND ★
                </h3>
                <p className="mt-1 font-mono text-xs text-[#E5A93B]">+150 PTS</p>
                <button
                  onClick={() => sync.dispatchGameAction({ type: 'BINGO_RESET' })}
                  className="retro-btn-amber mt-4 flex items-center gap-2 px-4 py-2 font-pixel text-[10px] uppercase"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  NEW GRID / NEXT ROUND
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Dock: Opponent Cut-Letter Progress & Log */}
      <div className="flex w-full max-w-[min(92vw,500px)] shrink-0 flex-col gap-3 sm:max-w-[min(68vw,540px)] lg:w-[280px] lg:max-w-[280px]">
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              BINGO_PROGRESS
            </span>
            <span className="font-pixel text-[9px] text-[#8CE070]">5 LINES</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 p-2.5 lg:grid-cols-1">
            {sync.playerList.map((p) => {
              const g = bingo.grids[p.id];
              const lines = g ? getCompletedLines(g, calledSet).length : 0;
              const isTurn = p.id === activePlayerId && !isFinished;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 ${
                    isTurn ? 'retro-lcd' : 'retro-well'
                  }`}
                >
                  <span className="truncate text-xs font-semibold">{p.name}</span>
                  <div className="ml-2 flex items-center gap-0.5 font-pixel text-[9px]">
                    {BINGO_LETTERS.map((ltr, idx) => {
                      const cut = lines > idx;
                      return (
                        <span
                          key={ltr}
                          className={`px-0.5 ${
                            cut ? 'text-[#8CE070] line-through' : 'text-[#4B5262]'
                          }`}
                        >
                          {cut ? ltr : '·'}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="retro-panel hidden overflow-hidden lg:block">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              CALLED_LOG
            </span>
            <button
              onClick={() => sync.dispatchGameAction({ type: 'BINGO_RESET' })}
              className="flex items-center gap-1 font-pixel text-[9px] uppercase text-[#E5A93B]"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              NEW GRID
            </button>
          </div>
          <div className="retro-well m-2.5 max-h-28 space-y-1 overflow-y-auto p-2">
            {bingo.log.slice(-6).reverse().map((entry, idx) => (
              <p key={idx} className="text-[11px] text-[#9DA5B4]">
                &gt; {entry}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
