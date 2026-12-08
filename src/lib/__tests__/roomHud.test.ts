import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TURN_DURATION_SECONDS,
  computeRemainingTurnSeconds,
  getActiveTurnIndex,
  togglePlayerReady,
} from '../roomHud';
import type { Player, RoomState } from '../../types/game';

describe('roomHud helpers', () => {
  it('togglePlayerReady toggles readiness immutably', () => {
    const base: Player = {
      id: 'p1',
      name: 'Alice',
      avatar: 0,
      joinedAt: 1000,
      score: 0,
    };

    const ready = togglePlayerReady(base);
    assert.equal(ready.ready, true);
    assert.equal(base.ready, undefined);

    const waiting = togglePlayerReady(ready);
    assert.equal(waiting.ready, false);
  });

  it('getActiveTurnIndex resolves connect4 and phase-gated games', () => {
    const state = {
      activeGame: 'connect4',
      connect4: { turnIndex: 3 },
      snakes: { turnIndex: 1 },
      ludo: { turnIndex: 0 },
      uno: { turnIndex: 2 },
      dots: { turnIndex: 1 },
      bingo: { turnIndex: 0 },
      sos: { turnIndex: 4 },
      mahabharata: { phase: 'slamming', turnIndex: 2 },
      donkey: { phase: 'playing', turnIndex: 1 },
    } as unknown as RoomState;

    assert.equal(getActiveTurnIndex(state), 3);

    state.connect4.turnIndex = undefined;
    assert.equal(getActiveTurnIndex(state), 0);

    state.activeGame = 'mahabharata';
    assert.equal(getActiveTurnIndex(state), -1);

    state.activeGame = 'donkey';
    assert.equal(getActiveTurnIndex(state), 1);
  });

  it('computeRemainingTurnSeconds calculates synced countdown and clamps to [0, 30]', () => {
    assert.equal(computeRemainingTurnSeconds(undefined, 10_000), TURN_DURATION_SECONDS);
    assert.equal(computeRemainingTurnSeconds(10_000, 10_000), 30);
    assert.equal(computeRemainingTurnSeconds(10_000, 22_900), 18);
    assert.equal(computeRemainingTurnSeconds(10_000, 40_000), 0);
    assert.equal(computeRemainingTurnSeconds(10_000, 55_000), 0);
    assert.equal(computeRemainingTurnSeconds(20_000, 10_000), 30);
  });
});
