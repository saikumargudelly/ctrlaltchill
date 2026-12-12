import type { ActiveGame } from '@/types/game';

export type GameCategory = 'Board' | 'Cards' | 'Strategy' | 'Arcade';

export interface GameCatalogEntry {
  id: ActiveGame;
  code: string;
  title: string;
  shortTitle: string;
  category: GameCategory;
  playersLabel: string;
  accentHex: string;
  shortTagline: string;
}

export const GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: 'snakes',
    code: 'CART-01',
    title: 'Snakes & Ladders',
    shortTitle: 'Snakes',
    category: 'Board',
    playersLabel: '2–5P',
    accentHex: '#2E8B57',
    shortTagline: '10×10 classic climb with tactical cards and Ludo knockbacks.',
  },
  {
    id: 'ludo',
    code: 'CART-02',
    title: 'Ludo',
    shortTitle: 'Ludo',
    category: 'Board',
    playersLabel: '2–5P',
    accentHex: '#C98A1E',
    shortTagline: '15×15 boxed arena with safe stars and Home Yard roll-6 deployment.',
  },
  {
    id: 'uno',
    code: 'CART-03',
    title: 'UNO',
    shortTitle: 'UNO',
    category: 'Cards',
    playersLabel: '2–5P',
    accentHex: '#C93B3B',
    shortTagline: '108-card No Mercy deck with +2/+4 stacking and hand swaps.',
  },
  {
    id: 'dots',
    code: 'CART-04',
    title: 'Dots & Boxes',
    shortTitle: 'Dots',
    category: 'Strategy',
    playersLabel: '2–5P',
    accentHex: '#2B6CB0',
    shortTagline: 'Claim edges, trigger chain-reaction captures, and earn bonus turns.',
  },
  {
    id: 'connect4',
    code: 'CART-05',
    title: 'Connect 4 Sprint',
    shortTitle: 'Connect 4',
    category: 'Arcade',
    playersLabel: '2–5P SYNC',
    accentHex: '#805AD5',
    shortTagline: 'Simultaneous seeded 7×6 race — first player to connect 4 wins.',
  },
  {
    id: 'bingo',
    code: 'CART-06',
    title: 'Notebook Bingo',
    shortTitle: 'Bingo',
    category: 'Board',
    playersLabel: '2–5P',
    accentHex: '#2E8B57',
    shortTagline: '5×5 number grid race to spell B-I-N-G-O.',
  },
  {
    id: 'sos',
    code: 'CART-07',
    title: 'SOS Grid',
    shortTitle: 'SOS',
    category: 'Strategy',
    playersLabel: '2–5P',
    accentHex: '#D99B26',
    shortTagline: 'Place S or O to chain lines and earn bonus turns.',
  },
  {
    id: 'donkey',
    code: 'CART-08',
    title: 'Donkey / Gadidha',
    shortTitle: 'Donkey',
    category: 'Cards',
    playersLabel: '2–5P',
    accentHex: '#C93B3B',
    shortTagline: 'Classic Gadidha · Bhabhi · Kazhudha suit-shedding card battle.',
  },
  {
    id: 'mahabharata',
    code: 'CART-09',
    title: 'Mahabharata Chits',
    shortTitle: 'Chits',
    category: 'Strategy',
    playersLabel: '3–5P',
    accentHex: '#E5A93B',
    shortTagline: 'Pass folded chits, match a Mahabharata warrior & slam the center first.',
  },
];

export const GAMES = GAME_CATALOG;

export const GAME_QUICK_RULES: Record<ActiveGame, [string, string, string]> = {
  snakes: [
    'Roll dice to climb 1 → 100 along the zig-zag board.',
    'Ladders boost you up; snakes slide you down. 6 grants a bonus roll (3 sixes forfeit).',
    'Exact roll required to land on 100 — overshoots hold your square.',
  ],
  ludo: [
    'Roll a 6 to deploy a pawn from Yard onto your colored start square.',
    '8 ★ star/start squares are safe. Capturing an opponent or reaching Home grants +1 bonus roll.',
    'Exact dice count required to enter Home (step 57).',
  ],
  uno: [
    'Match the top discard card by color, number, or symbol (or play a Wild).',
    'In 2P mode, Reverse acts as Skip. +2 and +4 stack penalties onto the next player.',
    'First player to empty their hand wins immediately!',
  ],
  dots: [
    'Click any unclaimed edge between dots to draw a line.',
    'Completing the 4th side of a box claims it (+1 pt) and grants an immediate bonus turn.',
    'Most claimed boxes when the grid is full wins.',
  ],
  connect4: [
    'Take turns dropping colored discs into any open column.',
    'Discs fall to the lowest available row under gravity.',
    'First player to connect 4 discs horizontally, vertically, or diagonally wins!',
  ],
  bingo: [
    'Take turns calling any uncalled number (1–25) — it marks across all boards.',
    'Complete 5 horizontal, vertical, or diagonal lines to cut B-I-N-G-O.',
    'First player to complete 5 lines wins the round!',
  ],
  sos: [
    'Select [S] or [O] and stamp any empty cell on the grid.',
    'Forming S-O-S in any of the 8 directions scores +1 pt and grants a bonus turn.',
    'Highest score when the grid is full wins.',
  ],
  donkey: [
    'Ace of Spades (♠A) leads Trick 1. You must follow the led suit if you hold it.',
    'Playing off-suit triggers THULLA! The highest led-suit player picks up the trick.',
    'Empty your hand to become SAFE — the last player holding cards is the DONKEY.',
  ],
  mahabharata: [
    'Pass 1 unwanted chit clockwise each turn to collect a full set of matching warrior chits.',
    'The moment you hold a full set, hit [SLAM TO CENTER!] to start the reflex race.',
    'Remaining players race to slam their chits for 2nd–5th place points!',
  ],
};

export function getGameById(id: ActiveGame): GameCatalogEntry {
  return GAME_CATALOG.find((g) => g.id === id) ?? GAME_CATALOG[0];
}
