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

export function getGameById(id: ActiveGame): GameCatalogEntry {
  return GAME_CATALOG.find((g) => g.id === id) ?? GAME_CATALOG[0];
}
