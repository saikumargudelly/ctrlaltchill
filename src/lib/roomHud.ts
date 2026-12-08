import type { Player, RoomState } from '@/types/game';

export const TURN_DURATION_SECONDS = 30;

/**
 * Computes remaining turn seconds from a synced `turnStartedAt` epoch timestamp.
 * Clamped to [0, TURN_DURATION_SECONDS].
 */
export function computeRemainingTurnSeconds(
  turnStartedAt: number | undefined,
  nowMs = Date.now()
): number {
  if (!turnStartedAt || !Number.isFinite(turnStartedAt)) {
    return TURN_DURATION_SECONDS;
  }
  const elapsedSec = Math.floor(Math.max(0, nowMs - turnStartedAt) / 1000);
  return Math.max(0, TURN_DURATION_SECONDS - elapsedSec);
}

/**
 * Returns the active turn index for the currently loaded cartridge, or -1 if
 * the game is not in a turn-based phase.
 */
export function getActiveTurnIndex(roomState: RoomState): number {
  switch (roomState.activeGame) {
    case 'snakes':
      return roomState.snakes.winnerId ? -1 : roomState.snakes.turnIndex;
    case 'ludo':
      return roomState.ludo.winnerId ? -1 : roomState.ludo.turnIndex;
    case 'uno':
      return roomState.uno.winnerId ? -1 : roomState.uno.turnIndex;
    case 'dots':
      return roomState.dots.winnerId ? -1 : roomState.dots.turnIndex;
    case 'connect4':
      return roomState.connect4.phase === 'gameover' || roomState.connect4.winnerId
        ? -1
        : (roomState.connect4.turnIndex ?? 0);
    case 'bingo':
      return roomState.bingo.winnerIds.length > 0 ? -1 : roomState.bingo.turnIndex;
    case 'sos':
      return roomState.sos.winnerId ? -1 : roomState.sos.turnIndex;
    case 'mahabharata':
      return roomState.mahabharata.phase === 'passing'
        ? roomState.mahabharata.turnIndex
        : -1;
    case 'donkey':
      return roomState.donkey.phase === 'playing'
        ? roomState.donkey.turnIndex
        : -1;
    default:
      return -1;
  }
}

/**
 * Returns a new Player object with `ready` toggled.
 */
export function togglePlayerReady(player: Player): Player {
  return {
    ...player,
    ready: !player.ready,
  };
}
