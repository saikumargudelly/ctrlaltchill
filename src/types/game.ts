export type ActiveGame =
  | 'snakes'
  | 'ludo'
  | 'uno'
  | 'dots'
  | 'connect4'
  | 'bingo'
  | 'sos'
  | 'donkey'
  | 'mahabharata';

export type AvatarId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Player {
  id: string;
  name: string;
  avatar: AvatarId;
  joinedAt: number;
  score: number;
  isBot?: boolean;
  ready?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  avatar: AvatarId;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface EmojiReaction {
  id: string;
  senderId: string;
  senderName: string;
  emoji: string;
  x: number;
  timestamp: number;
}

// --- GAME 1: SNAKES & LADDERS: SHIFTING 100 ---
export type SabotageCard = 'drop_snake' | 'swap_seats' | 'loaded_3';

export interface SnakesJump {
  from: number;
  to: number;
  temp?: boolean;
}

export interface SnakesState {
  positions: Record<string, number>; // playerId -> 1..100
  turnIndex: number;
  lastRoll: number;
  consecutiveSixes: number;
  globalTurns: number;
  ladders: SnakesJump[];
  snakes: SnakesJump[];
  sabotageTiles: number[];
  cards: Record<string, SabotageCard | null>;
  loadedBonus: Record<string, boolean>;
  winnerId?: string;
  shiftBanner?: string;
  log: string[];
}

// --- GAME 2: LUDO BLITZ (2-5 PLAYERS) ---
export interface LudoToken {
  // -1 = in base, 0..(armCount*12-1) = outer ring step from player's start,
  // 100..104 = home stretch, 105 = finished in crown vault
  progress: number;
  shielded: boolean;
}

export interface LudoState {
  turnIndex: number;
  lastRoll: number;
  mustSelectToken: boolean;
  bonusRoll: boolean;
  tokenCount: 2 | 4;
  tokens: Record<string, LudoToken[]>;
  winnerId?: string;
  portalBanner?: string;
  log: string[];
}

// --- GAME 3: UNO: NO MERCY EDITION ---
export type UnoColor = 'crimson' | 'emerald' | 'cobalt' | 'amber' | 'wild';
export type UnoActiveColor = 'crimson' | 'emerald' | 'cobalt' | 'amber';
export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'SKIP'
  | 'REVERSE'
  | '+2'
  | 'WILD'
  | '+4'
  | 'SWAP'
  | 'DROP_COLOR';

export interface UnoCard {
  id: string;
  color: UnoColor;
  value: UnoValue;
}

export interface UnoState {
  phase: 'lobby' | 'playing' | 'gameover';
  deck: UnoCard[];
  discardPile: UnoCard[];
  hands: Record<string, UnoCard[]>;
  activeColor: UnoActiveColor;
  direction: 1 | -1;
  turnIndex: number;
  drawStack: number;
  unoSafe: Record<string, boolean>;
  unoVulnerableId: string | null;
  unoWindowEndsAt: number;
  winnerId?: string;
  log: string[];
}

// --- GAME 4: DOTS & BOXES ---
export interface DotsBoxesState {
  gridSize: 6 | 8 | 10; // 6x6 (25 boxes), 8x8 (49 boxes), or 10x10 (81 boxes)
  hEdges: Record<string, string>; // "r-c" -> playerId
  vEdges: Record<string, string>; // "r-c" -> playerId
  boxes: Record<string, string>; // "r-c" -> playerId
  turnIndex: number;
  lastEdge?: { kind: 'h' | 'v'; r: number; c: number; playerId: string };
  winnerId?: string;
  log: string[];
}

// --- GAME 5: CONNECT 4 SPRINT ---
export type ConnectFourComplexity = 'casual' | 'tactical' | 'master';

export interface ConnectFourPlayerProgress {
  board: number[][]; // rows x cols: 0 = empty, 1 = racer disc, 2 = board defender disc
  streak: number; // longest 1..4
  moves: number;
  lastMove?: [number, number];
}

export interface ConnectFourState {
  phase: 'playing' | 'gameover';
  seed: number;
  round: number;
  complexity: ConnectFourComplexity;
  rows: 6 | 7;
  cols: 7 | 8 | 9;
  board?: number[][];
  turnIndex?: number;
  moves?: number;
  lastMove?: [number, number];
  isDraw?: boolean;
  progress: Record<string, ConnectFourPlayerProgress>;
  winnerId?: string;
  winningCells?: [number, number][];
  log: string[];
}

// --- GAME 6: NOTEBOOK BINGO (5x5) ---
export interface BingoState {
  grids: Record<string, number[]>; // playerId -> 25 numbers (1..25)
  called: number[];
  turnIndex: number;
  winnerIds: string[];
  log: string[];
}

// --- GAME 7: SOS GRID ---
export interface SosLine {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  playerId: string;
}

export interface SosState {
  gridSize: 6 | 8;
  board: Record<string, 'S' | 'O'>; // "r-c" -> 'S' | 'O'
  lines: SosLine[];
  scores: Record<string, number>;
  turnIndex: number;
  winnerId?: string;
  log: string[];
}

// --- GAME 8: DONKEY / GADIDHA / BHABHI ---
export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export interface PlayingCard {
  id: string;
  suit: Suit;
  rank: number; // 2..14 (14 = Ace)
}

export interface DonkeyTrickPlay {
  playerId: string;
  card: PlayingCard;
}

export interface DonkeyState {
  phase: 'lobby' | 'playing' | 'gameover';
  hands: Record<string, PlayingCard[]>;
  trick: DonkeyTrickPlay[];
  ledSuit: Suit | null;
  turnOrder: string[]; // active players still holding cards (or in current trick)
  turnIndex: number;
  safeIds: string[];
  donkeyId?: string;
  thullaBanner?: string;
  log: string[];
}

// --- GAME 9: MAHABHARATA CHITS (4/5/6-CHIT PASSING & CENTER SLAM) ---
export type MahabharataWarrior =
  | 'KRISHNA'
  | 'ARJUNA'
  | 'KARNA'
  | 'BHISHMA'
  | 'ABHIMANYU';

export interface MahabharataState {
  phase: 'passing' | 'slamming' | 'roundover' | 'gameover';
  round: number;
  maxRounds: number;
  chitsPerSet: 4 | 5 | 6;
  hands: Record<string, MahabharataWarrior[]>;
  turnIndex: number;
  lastPassedTo?: string;
  matchedPlayerId?: string;
  matchedWarrior?: MahabharataWarrior;
  slamOrder: string[];
  roundPoints: Record<string, number>;
  totalScores: Record<string, number>;
  log: string[];
}

export interface RoomState {
  activeGame: ActiveGame;
  hostId: string;
  turnStartedAt?: number;
  players: Record<string, Player>;
  snakes: SnakesState;
  ludo: LudoState;
  uno: UnoState;
  dots: DotsBoxesState;
  connect4: ConnectFourState;
  bingo: BingoState;
  sos: SosState;
  donkey: DonkeyState;
  mahabharata: MahabharataState;
}

export type PresencePayload = {
  player: Player;
};

export type GameActionPayload =
  | { type: 'SWITCH_GAME'; game: ActiveGame }
  // Snakes & Ladders
  | { type: 'SNAKES_ROLL'; playerId: string }
  | { type: 'SNAKES_PLAY_CARD'; playerId: string; card: SabotageCard; targetId?: string }
  | { type: 'SNAKES_RESET' }
  | { type: 'SNAKES_SYNC'; snakes: SnakesState; players?: Record<string, Player> }
  // Ludo Blitz
  | { type: 'LUDO_ROLL'; playerId: string }
  | { type: 'LUDO_MOVE_TOKEN'; playerId: string; tokenIndex: number }
  | { type: 'LUDO_SET_MODE'; tokenCount: 2 | 4 }
  | { type: 'LUDO_RESET' }
  | { type: 'LUDO_SYNC'; ludo: LudoState; players?: Record<string, Player> }
  // UNO: No Mercy
  | { type: 'UNO_START' }
  | { type: 'UNO_PLAY_CARD'; playerId: string; cardId: string; chosenColor?: UnoActiveColor; swapTargetId?: string }
  | { type: 'UNO_DRAW'; playerId: string }
  | { type: 'UNO_CALL'; playerId: string }
  | { type: 'UNO_CATCH'; catcherId: string; targetId: string }
  | { type: 'UNO_SYNC'; uno: UnoState; players?: Record<string, Player> }
  // Dots & Boxes
  | { type: 'DOTS_EDGE'; playerId: string; kind: 'h' | 'v'; r: number; c: number }
  | { type: 'DOTS_RESET'; gridSize?: 6 | 8 | 10 }
  | { type: 'DOTS_SYNC'; dots: DotsBoxesState; players?: Record<string, Player> }
  // Connect 4 Sprint
  | { type: 'C4_DROP'; playerId: string; col: number }
  | {
      type: 'C4_PROGRESS';
      playerId: string;
      round: number;
      board: number[][];
      streak: number;
      moves: number;
      lastMove?: [number, number];
      winningCells?: [number, number][];
    }
  | {
      type: 'C4_NEXT_ROUND';
      complexity?: ConnectFourComplexity;
      rows?: 6 | 7;
      cols?: 7 | 8 | 9;
    }
  | { type: 'C4_SYNC'; connect4: ConnectFourState; players?: Record<string, Player> }
  // Notebook Bingo
  | { type: 'BINGO_CALL'; playerId: string; num: number }
  | { type: 'BINGO_SHUFFLE'; playerId: string; grid: number[] }
  | { type: 'BINGO_RESET' }
  | { type: 'BINGO_SYNC'; bingo: BingoState; players?: Record<string, Player> }
  // SOS Grid
  | { type: 'SOS_PLACE'; playerId: string; r: number; c: number; letter: 'S' | 'O' }
  | { type: 'SOS_RESET'; gridSize?: 6 | 8 }
  | { type: 'SOS_SYNC'; sos: SosState; players?: Record<string, Player> }
  // Donkey / Gadidha
  | { type: 'DONKEY_START' }
  | { type: 'DONKEY_PLAY'; playerId: string; cardId: string }
  | { type: 'DONKEY_SYNC'; donkey: DonkeyState; players?: Record<string, Player> }
  // Mahabharata Chits
  | { type: 'MAHA_SET_CHITS'; chitsPerSet: 4 | 5 | 6 }
  | { type: 'MAHA_PASS'; playerId: string; chitIndex: number }
  | { type: 'MAHA_SLAM'; playerId: string }
  | { type: 'MAHA_NEXT_ROUND' }
  | { type: 'MAHA_SYNC'; mahabharata: MahabharataState; players?: Record<string, Player> };
