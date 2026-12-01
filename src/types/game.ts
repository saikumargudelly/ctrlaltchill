export type ActiveGame = 'snakes' | 'ludo' | 'uno';

export type AvatarId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Player {
  id: string;
  name: string;
  avatar: AvatarId;
  joinedAt: number;
  score: number;
  isBot?: boolean;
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

export interface RoomState {
  activeGame: ActiveGame;
  hostId: string;
  players: Record<string, Player>;
  snakes: SnakesState;
  ludo: LudoState;
  uno: UnoState;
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
  | { type: 'UNO_SYNC'; uno: UnoState; players?: Record<string, Player> };
