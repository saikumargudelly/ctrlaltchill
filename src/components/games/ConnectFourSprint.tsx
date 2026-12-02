'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialConnectFourState } from '@/hooks/useRoomSync';
import type {
  ConnectFourComplexity,
  ConnectFourPlayerProgress,
  ConnectFourState,
} from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface ConnectFourSprintProps {
  sync: RoomSyncContext;
}

const PLAYER_PIGMENTS = ['#C93B3B', '#2E8B57', '#E5A93B', '#2B6CB0', '#805AD5'];

const COMPLEXITY_DEPTH: Record<ConnectFourComplexity, number> = {
  casual: 2,
  tactical: 4,
  master: 5,
};

const SIZE_PRESETS: { label: string; rows: 6 | 7; cols: 7 | 8 | 9 }[] = [
  { label: '7×6', rows: 6, cols: 7 },
  { label: '8×7', rows: 7, cols: 8 },
  { label: '9×7', rows: 7, cols: 9 },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cloneBoard(b: number[][]): number[][] {
  return b.map((row) => [...row]);
}

function getDropRow(board: number[][], col: number): number {
  for (let r = board.length - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function findFourInRow(board: number[][], piece: number): [number, number][] | null {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c] !== piece) continue;
      for (const [dr, dc] of dirs) {
        const line: [number, number][] = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || board[nr][nc] !== piece) {
            break;
          }
          line.push([nr, nc]);
        }
        if (line.length === 4) return line;
      }
    }
  }
  return null;
}

function computeLongestStreak(board: number[][], piece: number): number {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  let best = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c] !== piece) continue;
      for (const [dr, dc] of dirs) {
        let len = 1;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || board[nr][nc] !== piece) {
            break;
          }
          len++;
        }
        if (len > best) best = len;
      }
    }
  }
  return Math.min(4, best);
}

/** Count how many columns give `piece` an immediate 4-in-a-row win. */
function getImmediateWinningCols(board: number[][], piece: number): number[] {
  const cols = board[0]?.length ?? 0;
  const wins: number[] = [];
  for (let c = 0; c < cols; c++) {
    const r = getDropRow(board, c);
    if (r === -1) continue;
    board[r][c] = piece;
    if (findFourInRow(board, piece)) wins.push(c);
    board[r][c] = 0;
  }
  return wins;
}

function scoreWindow(w: number[], piece: number, opp: number): number {
  let mine = 0;
  let theirs = 0;
  let empty = 0;
  for (const v of w) {
    if (v === piece) mine++;
    else if (v === opp) theirs++;
    else empty++;
  }
  if (mine === 4) return 10000;
  if (theirs === 4) return -10000;
  if (mine === 3 && empty === 1) return 14;
  if (mine === 2 && empty === 2) return 3;
  if (theirs === 3 && empty === 1) return -16;
  if (theirs === 2 && empty === 2) return -2.5;
  return 0;
}

/** Heuristic evaluation combining center control, 4-cell windows, and fork threats. */
function evaluatePosition(board: number[][], piece: number): number {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const opp = piece === 1 ? 2 : 1;
  const centerCol = Math.floor(cols / 2);

  let score = 0;
  for (let r = 0; r < rows; r++) {
    if (board[r][centerCol] === piece) score += 4;
    else if (board[r][centerCol] === opp) score -= 4;
  }

  // Horizontal
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= cols - 4; c++) {
      score += scoreWindow(
        [board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]],
        piece,
        opp
      );
    }
  }
  // Vertical
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r <= rows - 4; r++) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]],
        piece,
        opp
      );
    }
  }
  // Diagonals
  for (let r = 0; r <= rows - 4; r++) {
    for (let c = 0; c <= cols - 4; c++) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]],
        piece,
        opp
      );
      score += scoreWindow(
        [board[r + 3][c], board[r + 2][c + 1], board[r + 1][c + 2], board[r][c + 3]],
        piece,
        opp
      );
    }
  }

  // Fork bonus / penalty (2+ simultaneous winning threats)
  const myWins = getImmediateWinningCols(board, piece).length;
  const oppWins = getImmediateWinningCols(board, opp).length;
  if (myWins >= 2) score += 220;
  if (oppWins >= 2) score -= 240;

  return score;
}

function getOrderedColumns(board: number[][]): number[] {
  const cols = board[0]?.length ?? 0;
  const center = Math.floor(cols / 2);
  const order: number[] = [];
  for (let offset = 0; offset <= center; offset++) {
    if (center + offset < cols && getDropRow(board, center + offset) !== -1) {
      order.push(center + offset);
    }
    if (offset > 0 && center - offset >= 0 && getDropRow(board, center - offset) !== -1) {
      order.push(center - offset);
    }
  }
  return order;
}

function minimax(
  board: number[][],
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  rootPiece: number
): { col: number; score: number } {
  const opp = rootPiece === 1 ? 2 : 1;
  const validCols = getOrderedColumns(board);

  if (findFourInRow(board, rootPiece)) return { col: -1, score: 100000 + depth };
  if (findFourInRow(board, opp)) return { col: -1, score: -100000 - depth };
  if (validCols.length === 0) return { col: -1, score: 0 };
  if (depth === 0) return { col: -1, score: evaluatePosition(board, rootPiece) };

  if (maximizing) {
    let bestScore = -Infinity;
    let bestCol = validCols[0];
    for (const c of validCols) {
      const r = getDropRow(board, c);
      board[r][c] = rootPiece;
      const val = minimax(board, depth - 1, alpha, beta, false, rootPiece).score;
      board[r][c] = 0;
      if (val > bestScore) {
        bestScore = val;
        bestCol = c;
      }
      alpha = Math.max(alpha, bestScore);
      if (alpha >= beta) break;
    }
    return { col: bestCol, score: bestScore };
  } else {
    let bestScore = Infinity;
    let bestCol = validCols[0];
    for (const c of validCols) {
      const r = getDropRow(board, c);
      board[r][c] = opp;
      const val = minimax(board, depth - 1, alpha, beta, true, rootPiece).score;
      board[r][c] = 0;
      if (val < bestScore) {
        bestScore = val;
        bestCol = c;
      }
      beta = Math.min(beta, bestScore);
      if (alpha >= beta) break;
    }
    return { col: bestCol, score: bestScore };
  }
}

/** Alpha-beta Minimax move selector with fork & gravity-parity awareness. */
function chooseBestColumn(
  board: number[][],
  piece: number,
  complexity: ConnectFourComplexity
): number {
  const validCols = getOrderedColumns(board);
  if (validCols.length === 0) return -1;

  // Immediate win check
  const immediateWins = getImmediateWinningCols(board, piece);
  if (immediateWins.length > 0) return immediateWins[0];

  // Immediate block check
  const opp = piece === 1 ? 2 : 1;
  const oppWins = getImmediateWinningCols(board, opp);
  if (oppWins.length > 0) return oppWins[0];

  const depth = COMPLEXITY_DEPTH[complexity];
  return minimax(cloneBoard(board), depth, -Infinity, Infinity, true, piece).col;
}

/** Canonical seeded partial challenge shared by all racers. */
function createSeededBoard(seed: number, rows: number, cols: number): number[][] {
  const rng = mulberry32(seed);
  const board = Array.from({ length: rows }, () => Array(cols).fill(0));
  const pairs = 3;

  for (let i = 0; i < pairs * 2; i++) {
    const piece = i % 2 === 0 ? 1 : 2;
    for (let tries = 0; tries < 12; tries++) {
      const col = Math.floor(rng() * cols);
      const row = getDropRow(board, col);
      if (row >= 2) {
        board[row][col] = piece;
        if (!findFourInRow(board, 1) && !findFourInRow(board, 2)) {
          break;
        }
        board[row][col] = 0;
      }
    }
  }
  return board;
}

export function ConnectFourSprint({ sync }: ConnectFourSprintProps) {
  const c4 = sync.roomState.connect4;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const rows = c4.rows ?? 6;
  const cols = c4.cols ?? 7;
  const complexity: ConnectFourComplexity = c4.complexity ?? 'tactical';
  const manualSizeRef = useRef(false);

  const baseBoard = useMemo(() => createSeededBoard(c4.seed, rows, cols), [c4.seed, rows, cols]);

  const [localBoard, setLocalBoard] = useState<number[][]>(() => cloneBoard(baseBoard));
  const [localMoves, setLocalMoves] = useState(0);
  const [localLastMove, setLocalLastMove] = useState<[number, number] | undefined>(undefined);
  const [localBusy, setLocalBusy] = useState(false);
  const [hoveredCol, setHoveredCol] = useState<number | null>(null);

  // Reset local rack whenever round, seed, or dimensions change
  useEffect(() => {
    setLocalBoard(cloneBoard(baseBoard));
    setLocalMoves(0);
    setLocalLastMove(undefined);
    setLocalBusy(false);
  }, [c4.round, c4.seed, rows, cols, baseBoard]);

  // Auto-scale rack size on fresh round when 3+ players are active (unless manually chosen)
  useEffect(() => {
    if (!sync.isHost || manualSizeRef.current || c4.phase !== 'playing') return;
    if (Object.keys(c4.progress).length > 0) return;

    const targetRows: 6 | 7 = sync.playerList.length >= 3 ? 7 : 6;
    const targetCols: 7 | 8 | 9 =
      sync.playerList.length >= 5 ? 9 : sync.playerList.length >= 3 ? 8 : 7;

    if (rows !== targetRows || cols !== targetCols) {
      sync.dispatchGameAction({
        type: 'C4_SYNC',
        connect4: createInitialConnectFourState(c4.round, complexity, targetRows, targetCols),
      });
    }
  }, [sync.isHost, sync.playerList.length, c4.phase, c4.progress, c4.round, complexity, rows, cols, sync]);

  const localWinningLine = useMemo(() => findFourInRow(localBoard, 1), [localBoard]);
  const activeWinningLine =
    c4.winningCells ?? (c4.winnerId === sync.selfId ? localWinningLine : null);

  // Solo possibility readout (when playing alone against the board)
  const soloPossibilityLabel = useMemo(() => {
    if (sync.playerList.length > 1 || c4.winnerId) return null;
    const myWins = getImmediateWinningCols(cloneBoard(localBoard), 1);
    if (myWins.length >= 2) return `Double fork ready`;
    if (myWins.length === 1) return `Win open: Col ${myWins[0] + 1}`;
    const oppWins = getImmediateWinningCols(cloneBoard(localBoard), 2);
    if (oppWins.length > 0) return `Block Col ${oppWins[0] + 1}`;
    return `${complexity[0].toUpperCase()}${complexity.slice(1)} AI`;
  }, [sync.playerList.length, c4.winnerId, localBoard, complexity]);

  // AI Bot Racers on Host: each bot drops a calculated disc every 1.1s on its own synchronized rack
  useEffect(() => {
    if (!sync.isHost || c4.phase !== 'playing') return;

    const interval = setInterval(() => {
      const curState = stateRef.current;
      const curC4 = curState.connect4;
      if (curC4.phase !== 'playing' || curC4.winnerId) return;

      const bots = Object.values(curState.players).filter((p) => p.isBot);
      if (bots.length === 0) return;

      const rCount = curC4.rows ?? 6;
      const cCount = curC4.cols ?? 7;
      const comp = curC4.complexity ?? 'tactical';
      const nextProgress = { ...curC4.progress };
      const seeded = createSeededBoard(curC4.seed, rCount, cCount);
      let winnerId: string | undefined;
      let winningCells: [number, number][] | undefined;

      for (const bot of bots) {
        if (winnerId) break;
        const existing: ConnectFourPlayerProgress = nextProgress[bot.id] ?? {
          board: cloneBoard(seeded),
          streak: computeLongestStreak(seeded, 1),
          moves: 0,
        };
        const board = cloneBoard(existing.board);
        const col = chooseBestColumn(board, 1, comp);
        if (col === -1) {
          nextProgress[bot.id] = {
            board: cloneBoard(seeded),
            streak: computeLongestStreak(seeded, 1),
            moves: existing.moves,
          };
          continue;
        }
        const row = getDropRow(board, col);
        board[row][col] = 1;
        const moves = existing.moves + 1;
        const win = findFourInRow(board, 1);
        if (win) {
          winnerId = bot.id;
          winningCells = win;
          nextProgress[bot.id] = {
            board,
            streak: 4,
            moves,
            lastMove: [row, col],
          };
          break;
        }

        const defCol = chooseBestColumn(board, 2, comp);
        if (defCol !== -1) {
          const defRow = getDropRow(board, defCol);
          board[defRow][defCol] = 2;
        }

        nextProgress[bot.id] = {
          board,
          streak: computeLongestStreak(board, 1),
          moves,
          lastMove: [row, col],
        };
      }

      const nextPlayers = { ...curState.players };
      const nextLog = [...curC4.log];
      if (winnerId) {
        const wName = nextPlayers[winnerId]?.name ?? 'Bot';
        if (nextPlayers[winnerId]) {
          nextPlayers[winnerId] = {
            ...nextPlayers[winnerId],
            score: nextPlayers[winnerId].score + 150,
          };
        }
        nextLog.push(`${wName} connected 4 first!`);
      }

      syncRef.current.dispatchGameAction({
        type: 'C4_SYNC',
        connect4: {
          ...curC4,
          phase: winnerId ? 'gameover' : 'playing',
          progress: nextProgress,
          winnerId,
          winningCells,
          log: nextLog.slice(-10),
        },
        players: winnerId ? nextPlayers : undefined,
      });
    }, 1100);

    return () => clearInterval(interval);
  }, [sync.isHost, c4.phase, c4.round, c4.seed]);

  // Host-Authoritative Engine for Human Progress & Next Round
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.connect4;
      const players = Object.values(s.players);

      if (action.type === 'C4_NEXT_ROUND') {
        const nextRound = cur.round + 1;
        const defRows: 6 | 7 = players.length >= 3 ? 7 : 6;
        const defCols: 7 | 8 | 9 = players.length >= 5 ? 9 : players.length >= 3 ? 8 : 7;
        const fresh = createInitialConnectFourState(
          nextRound,
          action.complexity ?? cur.complexity ?? 'tactical',
          action.rows ?? (manualSizeRef.current ? cur.rows : defRows),
          action.cols ?? (manualSizeRef.current ? cur.cols : defCols)
        );
        sync.dispatchGameAction({ type: 'C4_SYNC', connect4: fresh });
        return;
      }

      if (action.type === 'C4_PROGRESS') {
        if (cur.phase !== 'playing' || cur.winnerId) return;
        if (action.round !== cur.round) return;

        const nextProgress = {
          ...cur.progress,
          [action.playerId]: {
            board: action.board,
            streak: action.streak,
            moves: action.moves,
            lastMove: action.lastMove,
          },
        };

        let winnerId: string | undefined;
        let winningCells: [number, number][] | undefined;
        const nextPlayers = { ...s.players };
        const nextLog = [...cur.log];

        if (action.winningCells && action.winningCells.length === 4) {
          winnerId = action.playerId;
          winningCells = action.winningCells;
          const wName = nextPlayers[winnerId]?.name ?? 'Player';
          if (nextPlayers[winnerId]) {
            nextPlayers[winnerId] = {
              ...nextPlayers[winnerId],
              score: nextPlayers[winnerId].score + 150,
            };
          }
          nextLog.push(`${wName} connected 4 first!`);
        }

        const nextState: ConnectFourState = {
          ...cur,
          phase: winnerId ? 'gameover' : 'playing',
          progress: nextProgress,
          winnerId,
          winningCells,
          log: nextLog.slice(-10),
        };

        sync.dispatchGameAction({
          type: 'C4_SYNC',
          connect4: nextState,
          players: winnerId ? nextPlayers : undefined,
        });
      }
    });
    return unsub;
  }, [sync]);

  const handleDrop = (col: number) => {
    if (c4.phase !== 'playing' || c4.winnerId || localBusy) return;
    const row = getDropRow(localBoard, col);
    if (row === -1) return;

    audioEngine.playUiPop(520);
    const afterPlayer = cloneBoard(localBoard);
    afterPlayer[row][col] = 1;
    const nextMoves = localMoves + 1;
    const win = findFourInRow(afterPlayer, 1);

    setLocalBoard(afterPlayer);
    setLocalMoves(nextMoves);
    setLocalLastMove([row, col]);

    if (win) {
      audioEngine.playCombo();
      sync.dispatchGameAction({
        type: 'C4_PROGRESS',
        playerId: sync.selfId,
        round: c4.round,
        board: afterPlayer,
        streak: 4,
        moves: nextMoves,
        lastMove: [row, col],
        winningCells: win,
      });
      return;
    }

    // Smart defensive board opponent responds with alpha-beta Minimax
    setLocalBusy(true);
    setTimeout(() => {
      if (stateRef.current.connect4.phase !== 'playing') {
        setLocalBusy(false);
        return;
      }
      const curComp = stateRef.current.connect4.complexity ?? 'tactical';
      const afterDef = cloneBoard(afterPlayer);
      const defCol = chooseBestColumn(afterDef, 2, curComp);
      if (defCol !== -1) {
        const defRow = getDropRow(afterDef, defCol);
        afterDef[defRow][defCol] = 2;
        audioEngine.playUiPop(390);
      }

      const hasSpace = afterDef[0].some((cell) => cell === 0);
      const finalBoard = hasSpace ? afterDef : cloneBoard(baseBoard);

      setLocalBoard(finalBoard);
      setLocalBusy(false);

      syncRef.current.dispatchGameAction({
        type: 'C4_PROGRESS',
        playerId: syncRef.current.selfId,
        round: stateRef.current.connect4.round,
        board: finalBoard,
        streak: computeLongestStreak(finalBoard, 1),
        moves: nextMoves,
        lastMove: [row, col],
      });
    }, 180);
  };

  const displayBoard =
    c4.phase === 'gameover' && c4.winnerId && c4.progress[c4.winnerId]
      ? c4.progress[c4.winnerId].board
      : localBoard;

  const isWinningCell = (r: number, c: number) =>
    Boolean(activeWinningLine?.some(([wr, wc]) => wr === r && wc === c));

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3">
      {/* Header + Controls + Live Opponent Progress Strip */}
      <div className="retro-panel w-full overflow-hidden">
        <div className="retro-titlebar flex min-h-6 flex-wrap items-center justify-between gap-2 px-2.5 py-1">
          <div className="flex items-center gap-2">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              CONNECT_4_SPRINT
            </span>
            <span className="border border-[#525866] bg-[#181A1F] px-1.5 py-0.5 font-pixel text-[9px] text-[#E5A93B]">
              R{c4.round}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {sync.isHost && (
              <div className="flex items-center gap-1">
                {(['casual', 'tactical', 'master'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() =>
                      sync.dispatchGameAction({
                        type: 'C4_NEXT_ROUND',
                        complexity: lvl,
                        rows,
                        cols,
                      })
                    }
                    className={`px-1.5 py-0.5 font-pixel text-[8px] uppercase ${
                      complexity === lvl
                        ? 'retro-btn-amber font-bold'
                        : 'retro-btn text-[#C2C7D0]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            )}

            {sync.isHost && (
              <div className="flex items-center gap-1">
                {SIZE_PRESETS.map((preset) => {
                  const active = rows === preset.rows && cols === preset.cols;
                  return (
                    <button
                      key={preset.label}
                      onClick={() => {
                        manualSizeRef.current = true;
                        sync.dispatchGameAction({
                          type: 'C4_NEXT_ROUND',
                          complexity,
                          rows: preset.rows,
                          cols: preset.cols,
                        });
                      }}
                      className={`px-1.5 py-0.5 font-pixel text-[8px] ${
                        active
                          ? 'retro-btn-amber font-bold'
                          : 'retro-btn text-[#C2C7D0]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              onClick={() => sync.dispatchGameAction({ type: 'C4_NEXT_ROUND' })}
              className="retro-btn flex items-center gap-1 px-2 py-0.5 font-pixel text-[8px] uppercase"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>NEW</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto p-2">
          {sync.playerList.map((p, idx) => {
            const pColor = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
            const prog =
              p.id === sync.selfId && c4.phase === 'playing'
                ? {
                    board: localBoard,
                    streak: computeLongestStreak(localBoard, 1),
                    moves: localMoves,
                  }
                : c4.progress[p.id] ?? {
                    board: baseBoard,
                    streak: computeLongestStreak(baseBoard, 1),
                    moves: 0,
                  };
            const isWin = c4.winnerId === p.id;

            return (
              <div
                key={p.id}
                className={`flex shrink-0 items-center gap-2 px-2 py-1.5 ${
                  isWin ? 'retro-lcd' : 'retro-well'
                }`}
              >
                <div
                  className="grid gap-[2px] border border-[#0A0C0B] bg-[#1B2D48] p-1"
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                >
                  {prog.board.map((row, r) =>
                    row.map((cell, c) => (
                      <span
                        key={`${r}-${c}`}
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            cell === 1
                              ? pColor
                              : cell === 2
                              ? '#E5A93B'
                              : '#121513',
                        }}
                      />
                    ))
                  )}
                </div>

                <div className="min-w-[64px]">
                  <span className="block max-w-[74px] truncate text-[11px] font-semibold">
                    {p.name}
                  </span>
                  <div className="flex items-center gap-2 font-pixel text-[9px] opacity-85">
                    <span style={{ color: prog.streak >= 3 ? '#E5A93B' : undefined }}>
                      {prog.streak}/4
                    </span>
                    <span>{prog.moves}M</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Classic Cobalt Molded-Plastic Arcade Drop Frame */}
      <div className="retro-panel relative w-full max-w-[min(94vw,calc(100dvh-295px)*1.2,560px)] overflow-hidden sm:max-w-[min(78vw,calc(100dvh-270px)*1.2,600px)]">
        <div className="p-2.5 sm:p-3">
          <div className="retro-lcd mb-2 flex items-center justify-between px-2.5 py-1 text-[11px]">
            <span className="truncate font-pixel text-[10px] uppercase">
              ►{' '}
              {c4.winnerId
                ? `${(sync.roomState.players[c4.winnerId]?.name ?? 'WINNER').toUpperCase()} CONNECTED 4!`
                : (soloPossibilityLabel ?? 'DROP DISC — FIRST TO 4 WINS').toUpperCase()}
            </span>
            <span className="font-pixel text-[9px]">{localMoves} MOVES</span>
          </div>

          <div
            className="grid gap-1.5 border-b-4 border-l-2 border-r-4 border-t-2 border-b-[#12263F] border-l-[#3C6FA8] border-r-[#12263F] border-t-[#3C6FA8] bg-[#244B7A] p-2 sm:gap-2 sm:p-3"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }, (_, col) => {
              const canDrop =
                c4.phase === 'playing' &&
                !c4.winnerId &&
                !localBusy &&
                getDropRow(localBoard, col) !== -1;

              return (
                <button
                  key={`col-${col}`}
                  type="button"
                  disabled={!canDrop}
                  onMouseEnter={() => canDrop && setHoveredCol(col)}
                  onMouseLeave={() => setHoveredCol(null)}
                  onClick={() => handleDrop(col)}
                  className={`flex flex-col gap-1.5 p-0.5 sm:gap-2 ${
                    canDrop
                      ? hoveredCol === col
                        ? 'cursor-pointer bg-white/10'
                        : 'cursor-pointer'
                      : 'cursor-default'
                  }`}
                  aria-label={`Drop disc in column ${col + 1}`}
                >
                  {Array.from({ length: rows }, (_, row) => {
                    const cell = displayBoard[row]?.[col] ?? 0;
                    const isWin = isWinningCell(row, col);
                    const isFresh =
                      c4.phase === 'playing' &&
                      localLastMove?.[0] === row &&
                      localLastMove?.[1] === col;
                    const fill =
                      cell === 1
                        ? '#C93B3B'
                        : cell === 2
                        ? '#E5A93B'
                        : '#121513';

                    return (
                      <div
                        key={`${row}-${col}`}
                        className={`aspect-square w-full rounded-full border-2 ${
                          isWin
                            ? 'border-[#ECE8DD] ring-2 ring-[#ECE8DD]'
                            : cell === 0
                            ? 'border-[#12263F]'
                            : 'border-[#101216]'
                        }`}
                        style={{
                          backgroundColor: fill,
                          transform: isFresh ? 'scale(1.04)' : 'scale(1)',
                          transition: 'transform 180ms steps(4, end)',
                        }}
                      />
                    );
                  })}
                </button>
              );
            })}
          </div>

          {c4.phase === 'gameover' && c4.winnerId && (
            <div className="retro-well mt-2.5 flex items-center justify-between px-3 py-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#E5A93B]" />
                <span className="font-pixel text-[10px] uppercase text-[#8CE070]">
                  {sync.roomState.players[c4.winnerId]?.name ?? 'Winner'} WINS R{c4.round} (+150 PTS)
                </span>
              </div>
              <button
                onClick={() => sync.dispatchGameAction({ type: 'C4_NEXT_ROUND' })}
                className="retro-btn-amber px-3 py-1 font-pixel text-[10px] uppercase"
              >
                NEXT ROUND
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
