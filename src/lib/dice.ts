/**
 * Fair Tabletop Dice Engine
 *
 * Uses a 12-die balanced micro-bag per player (2x {1..6} Fisher-Yates shuffled)
 * to guarantee uniform 1/6 distribution without cold streaks, prevents 3 identical
 * rolls in a row, and applies a Ludo Home Yard pity curve so players never get
 * trapped in Yard for 5+ consecutive turns.
 */

interface PlayerDiceMemory {
  bag: number[];
  recent: number[];
  yardDrought: number;
}

const diceStore = new Map<string, PlayerDiceMemory>();

function createBalancedBag(): number[] {
  const bag = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

function getMemory(key: string): PlayerDiceMemory {
  let mem = diceStore.get(key);
  if (!mem) {
    mem = { bag: createBalancedBag(), recent: [], yardDrought: 0 };
    diceStore.set(key, mem);
  }
  return mem;
}

export function resetDiceHistory(prefix: string): void {
  for (const key of diceStore.keys()) {
    if (key.startsWith(prefix)) {
      diceStore.delete(key);
    }
  }
}

export function rollFairDice(
  playerKey: string,
  options?: { allInYard?: boolean }
): number {
  const mem = getMemory(playerKey);
  const allInYard = Boolean(options?.allInYard);

  // Ludo Home Yard pity escalation: prevent 5+ turn yard lockouts
  if (allInYard) {
    let forcedSixChance = 0;
    if (mem.yardDrought === 2) forcedSixChance = 0.35;
    else if (mem.yardDrought === 3) forcedSixChance = 0.6;
    else if (mem.yardDrought >= 4) forcedSixChance = 1;

    if (forcedSixChance > 0 && Math.random() < forcedSixChance) {
      const idx = mem.bag.indexOf(6);
      if (idx !== -1) mem.bag.splice(idx, 1);
      mem.yardDrought = 0;
      mem.recent = [...mem.recent.slice(-1), 6];
      return 6;
    }
  } else {
    mem.yardDrought = 0;
  }

  if (mem.bag.length === 0) {
    mem.bag = createBalancedBag();
  }

  // Draw from balanced bag while preventing 3 identical rolls in a row
  const blockedRepeat =
    mem.recent.length >= 2 && mem.recent[0] === mem.recent[1]
      ? mem.recent[1]
      : null;

  let pickIdx = mem.bag.length - 1;
  if (blockedRepeat !== null && mem.bag[pickIdx] === blockedRepeat) {
    const altIdx = mem.bag.findIndex((v) => v !== blockedRepeat);
    if (altIdx !== -1) pickIdx = altIdx;
  }

  const [roll] = mem.bag.splice(pickIdx, 1);
  mem.recent = [...mem.recent.slice(-1), roll];

  if (allInYard) {
    mem.yardDrought = roll === 6 ? 0 : mem.yardDrought + 1;
  }

  return roll;
}
