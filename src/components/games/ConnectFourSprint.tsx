'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { createInitialConnectFourState } from '@/hooks/useRoomSync';
import type {
  ConnectFourComplexity,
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
  const [hoveredCol, setHoveredCol] = useState<number | null>(null);

  const humanPlayers = useMemo(
    () => sync.playerList.filter((p) => !p.isBot),
    [sync.playerList]
  );

  // Only keep an AI bot opponent in solo play (1 human); remove all bots when 2+ humans are in the room
  useEffect(() => {
    if (!sync.isHost) return;
    if (humanPlayers.length >= 2) {
      const bots = sync.playerList.filter((p) => p.isBot);
      bots.forEach((b) => sync.removeBot(b.id));
    } else if (humanPlayers.length === 1 && sync.playerList.length === 1) {
      sync.addBot();
    }
  }, [sync.isHost, humanPlayers.length, sync.playerList, sync]);

  const participants = useMemo(
    () => (humanPlayers.length >= 2 ? humanPlayers : sync.playerList),
    [humanPlayers, sync.playerList]
  );

  const sharedBoard = useMemo(() => {
    if (c4.board && c4.board.length === rows && c4.board[0]?.length === cols) {
      return c4.board;
    }
    return Array.from({ length: rows }, () => Array(cols).fill(0));
  }, [c4.board, rows, cols]);

  const turnIndex = c4.turnIndex ?? 0;
  const activePlayer =
    participants.length > 0
      ? participants[turnIndex % participants.length]
      : undefined;
  const isMyTurn =
    c4.phase === 'playing' &&
    !c4.winnerId &&
    !c4.isDraw &&
    Boolean(activePlayer && activePlayer.id === sync.selfId && !activePlayer.isBot);

  const totalMoves = c4.moves ?? 0;
  const activeWinningLine = c4.winningCells ?? null;

  // Strict AI Bot Turn Execution: ONLY runs on Host when activePlayer.isBot === true
  useEffect(() => {
    if (!sync.isHost || c4.phase !== 'playing' || c4.winnerId || c4.isDraw) return;
    if (!activePlayer || activePlayer.isBot !== true) return;

    const botId = activePlayer.id;
    const botPiece = (turnIndex % Math.max(1, participants.length)) + 1;

    const timer = setTimeout(() => {
      const curState = stateRef.current;
      const curC4 = curState.connect4;
      if (curC4.phase !== 'playing' || curC4.winnerId || curC4.isDraw) return;
      const curBoard =
        curC4.board && curC4.board.length === (curC4.rows ?? 6)
          ? cloneBoard(curC4.board)
          : Array.from({ length: curC4.rows ?? 6 }, () =>
              Array(curC4.cols ?? 7).fill(0)
            );
      const col = chooseBestColumn(
        curBoard,
        botPiece,
        curC4.complexity ?? 'tactical'
      );
      if (col !== -1) {
        syncRef.current.dispatchGameAction({
          type: 'C4_DROP',
          playerId: botId,
          col,
        });
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [
    sync.isHost,
    c4.phase,
    c4.winnerId,
    c4.isDraw,
    turnIndex,
    c4.moves,
    activePlayer,
    participants.length,
  ]);

  // Host-Authoritative Engine for Turn-Based Disc Drops & Next Round
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.connect4;
      const allPlayers = Object.values(s.players).sort(
        (a, b) => a.joinedAt - b.joinedAt
      );
      const humans = allPlayers.filter((p) => !p.isBot);
      const activeList = humans.length >= 2 ? humans : allPlayers;

      if (action.type === 'C4_NEXT_ROUND') {
        const nextRound = cur.round + 1;
        const defRows: 6 | 7 = activeList.length >= 3 ? 7 : 6;
        const defCols: 7 | 8 | 9 =
          activeList.length >= 5 ? 9 : activeList.length >= 3 ? 8 : 7;
        const fresh = createInitialConnectFourState(
          nextRound,
          action.complexity ?? cur.complexity ?? 'tactical',
          action.rows ?? (manualSizeRef.current ? cur.rows : defRows),
          action.cols ?? (manualSizeRef.current ? cur.cols : defCols)
        );
        sync.dispatchGameAction({ type: 'C4_SYNC', connect4: fresh });
        return;
      }

      if (action.type === 'C4_DROP') {
        if (cur.phase !== 'playing' || cur.winnerId || cur.isDraw) return;
        if (activeList.length === 0) return;

        const curTurn = cur.turnIndex ?? 0;
        const expected = activeList[curTurn % activeList.length];
        if (!expected || expected.id !== action.playerId) return;

        const rCount = cur.rows ?? 6;
        const cCount = cur.cols ?? 7;
        if (action.col < 0 || action.col >= cCount) return;

        const board =
          cur.board && cur.board.length === rCount && cur.board[0]?.length === cCount
            ? cloneBoard(cur.board)
            : Array.from({ length: rCount }, () => Array(cCount).fill(0));

        const dropRow = getDropRow(board, action.col);
        if (dropRow === -1) return;

        const piece = (curTurn % activeList.length) + 1;
        board[dropRow][action.col] = piece;

        const win = findFourInRow(board, piece);
        const boardFull = !win && board[0].every((cell) => cell !== 0);
        const nextMoves = (cur.moves ?? 0) + 1;
        const nextPlayers = { ...s.players };
        const nextLog = [...cur.log];

        let winnerId: string | undefined;
        let winningCells: [number, number][] | undefined;

        if (win) {
          winnerId = expected.id;
          winningCells = win;
          if (nextPlayers[winnerId]) {
            nextPlayers[winnerId] = {
              ...nextPlayers[winnerId],
              score: nextPlayers[winnerId].score + 150,
            };
          }
          nextLog.push(`${expected.name} connected 4!`);
          audioEngine.playCombo();
        } else if (boardFull) {
          nextLog.push('Board full — Draw game!');
        } else {
          nextLog.push(`${expected.name} dropped in Col ${action.col + 1}.`);
        }

        const nextTurnIndex =
          win || boardFull ? curTurn : (curTurn + 1) % activeList.length;

        const nextState: ConnectFourState = {
          ...cur,
          phase: win || boardFull ? 'gameover' : 'playing',
          board,
          turnIndex: nextTurnIndex,
          moves: nextMoves,
          lastMove: [dropRow, action.col],
          isDraw: boardFull,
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

  const handleColumnClick = (col: number) => {
    if (!isMyTurn) return;
    if (getDropRow(sharedBoard, col) === -1) return;
    audioEngine.playUiPop(520);
    sync.dispatchGameAction({
      type: 'C4_DROP',
      playerId: sync.selfId,
      col,
    });
  };

  const isWinningCell = (r: number, c: number) =>
    Boolean(activeWinningLine?.some(([wr, wc]) => wr === r && wc === c));

  const statusPrompt = c4.winnerId
    ? `${(sync.roomState.players[c4.winnerId]?.name ?? 'WINNER').toUpperCase()} CONNECTED 4!`
    : c4.isDraw
    ? 'BOARD FULL — DRAW GAME!'
    : isMyTurn
    ? `YOUR TURN — SELECT COLUMN [1–${cols}]`
    : activePlayer
    ? `WAITING FOR ${activePlayer.name.toUpperCase()}...`
    : 'WAITING FOR PLAYERS...';

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-3">
      {/* Header + Controls + Active Players Strip */}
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
            {sync.isHost && humanPlayers.length <= 1 && (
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
          {participants.map((p, idx) => {
            const pColor = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
            const isTurn = c4.phase === 'playing' && activePlayer?.id === p.id;
            const isWin = c4.winnerId === p.id;

            return (
              <div
                key={p.id}
                className={`flex shrink-0 items-center gap-2 px-2.5 py-1.5 ${
                  isWin || isTurn ? 'retro-lcd' : 'retro-well'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-[#0A0C0B]"
                  style={{ backgroundColor: pColor }}
                />
                <div className="min-w-[68px]">
                  <span className="block max-w-[90px] truncate text-[11px] font-semibold">
                    {p.name}
                  </span>
                  <span className="font-pixel text-[8px] uppercase opacity-80">
                    {isWin ? 'WINNER' : isTurn ? 'ACTIVE TURN' : p.isBot ? 'CPU' : 'READY'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Classic Cobalt Molded-Plastic Arcade Drop Frame */}
      <div className="retro-panel relative w-full max-w-[min(94vw,calc(100dvh-295px)*1.2,560px)] overflow-hidden sm:max-w-[min(78vw,calc(100dvh-270px)*1.2,600px)]">
        <div className="p-2.5 sm:p-3">
          <div className="retro-lcd mb-2 flex items-center justify-between gap-2 px-2.5 py-1 text-[11px]">
            <span
              className={`truncate font-pixel text-[10px] uppercase ${
                isMyTurn ? 'text-[#8CE070]' : 'text-[#E5A93B]'
              }`}
            >
              ► {statusPrompt}
            </span>
            <span className="shrink-0 font-pixel text-[9px]">{totalMoves} MOVES</span>
          </div>

          <div
            className="grid gap-1.5 border-b-4 border-l-2 border-r-4 border-t-2 border-b-[#12263F] border-l-[#3C6FA8] border-r-[#12263F] border-t-[#3C6FA8] bg-[#244B7A] p-2 sm:gap-2 sm:p-3"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }, (_, col) => {
              const canDrop = isMyTurn && getDropRow(sharedBoard, col) !== -1;

              return (
                <button
                  key={`col-${col}`}
                  type="button"
                  disabled={!canDrop}
                  onMouseEnter={() => canDrop && setHoveredCol(col)}
                  onMouseLeave={() => setHoveredCol(null)}
                  onClick={() => handleColumnClick(col)}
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
                    const cell = sharedBoard[row]?.[col] ?? 0;
                    const isWin = isWinningCell(row, col);
                    const isFresh =
                      c4.lastMove?.[0] === row && c4.lastMove?.[1] === col;
                    const isGhost =
                      canDrop &&
                      hoveredCol === col &&
                      row === getDropRow(sharedBoard, col);
                    const mySlot =
                      (participants.findIndex((p) => p.id === sync.selfId) + 1) || 1;
                    const fill =
                      cell > 0
                        ? PLAYER_PIGMENTS[(cell - 1) % PLAYER_PIGMENTS.length]
                        : isGhost
                        ? PLAYER_PIGMENTS[(mySlot - 1) % PLAYER_PIGMENTS.length]
                        : '#121513';

                    return (
                      <div
                        key={`${row}-${col}`}
                        className={`relative flex aspect-square w-full items-center justify-center rounded-full border-2 ${
                          isWin
                            ? 'animate-pulse border-[#ECE8DD] ring-2 ring-[#ECE8DD]'
                            : cell === 0 && !isGhost
                            ? 'border-[#12263F]'
                            : 'border-[#101216]'
                        } ${isGhost ? 'opacity-45' : ''}`}
                        style={{
                          backgroundColor: fill,
                          transform: isFresh ? 'scale(1.04)' : 'scale(1)',
                          transition: 'transform 180ms steps(4, end)',
                        }}
                      >
                        {isFresh && cell > 0 && (
                          <span className="h-2 w-2 rounded-full bg-[#ECE8DD] ring-1 ring-[#101216]" />
                        )}
                      </div>
                    );
                  })}
                </button>
              );
            })}
          </div>

          {c4.phase === 'gameover' && (c4.winnerId || c4.isDraw) && (
            <div className="retro-well mt-2.5 flex items-center justify-between px-3 py-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#E5A93B]" />
                <span className="font-pixel text-[10px] uppercase text-[#8CE070]">
                  {c4.winnerId
                    ? `${sync.roomState.players[c4.winnerId]?.name ?? 'Winner'} WINS R${c4.round} (+150 PTS)`
                    : `R${c4.round} DRAW — BOARD FULL`}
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
