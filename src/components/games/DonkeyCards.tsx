'use client';

import { useEffect, useRef } from 'react';
import { Play, RotateCcw, ShieldCheck, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import type { DonkeyState, PlayingCard, Suit } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface DonkeyCardsProps {
  sync: RoomSyncContext;
}

const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};
const SUIT_COLOR: Record<Suit, string> = {
  spades: '#181A1F',
  clubs: '#181A1F',
  hearts: '#C93B3B',
  diamonds: '#C93B3B',
};

function rankLabel(rank: number): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

function build52Deck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function sortHand(hand: PlayingCard[]): PlayingCard[] {
  const order: Record<Suit, number> = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };
  return [...hand].sort((a, b) =>
    a.suit === b.suit ? b.rank - a.rank : order[a.suit] - order[b.suit]
  );
}

function canPlayDonkeyCard(
  card: PlayingCard,
  hand: PlayingCard[],
  ledSuit: Suit | null
): boolean {
  if (!ledSuit) return true;
  const hasLed = hand.some((c) => c.suit === ledSuit);
  return hasLed ? card.suit === ledSuit : true;
}

function pickDonkeyBotCard(
  hand: PlayingCard[],
  ledSuit: Suit | null,
  trick: { playerId: string; card: PlayingCard }[]
): PlayingCard {
  if (!ledSuit) {
    // Opening or clean lead: play Ace of Spades if held, else highest safe card
    const aceSpades = hand.find((c) => c.suit === 'spades' && c.rank === 14);
    if (aceSpades) return aceSpades;
    return [...hand].sort((a, b) => b.rank - a.rank)[0];
  }

  const matching = hand.filter((c) => c.suit === ledSuit).sort((a, b) => a.rank - b.rank);
  if (matching.length > 0) {
    const currentHigh = Math.max(
      ...trick.filter((t) => t.card.suit === ledSuit).map((t) => t.card.rank),
      0
    );
    const under = matching.filter((c) => c.rank < currentHigh);
    if (under.length > 0) return under[under.length - 1];
    return matching[0];
  }

  // Void in ledSuit: dump highest rank from longest off-suit (THULLA!)
  const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  hand.forEach((c) => suitCounts[c.suit]++);
  return [...hand].sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    return suitCounts[b.suit] - suitCounts[a.suit];
  })[0];
}

function RetroPlayingCard({
  card,
  playable,
  highlightAce,
  overlapMargin,
  onClick,
}: {
  card: PlayingCard;
  playable: boolean;
  highlightAce?: boolean;
  overlapMargin?: string;
  onClick?: () => void;
}) {
  const sym = SUIT_SYMBOL[card.suit];
  const color = SUIT_COLOR[card.suit];

  return (
    <button
      type="button"
      aria-disabled={!playable}
      onClick={() => {
        if (playable) onClick?.();
      }}
      style={{
        marginLeft: overlapMargin,
      }}
      className={`relative flex h-[76px] w-[52px] shrink-0 flex-col justify-between overflow-hidden rounded-[3px] border-2 border-[#101216] bg-[#ECE8DD] p-1 text-left shadow-[2px_2px_0_#101216] transition-transform sm:h-[94px] sm:w-[64px] sm:p-1.5 ${
        playable
          ? 'cursor-pointer hover:-translate-y-3'
          : 'cursor-not-allowed brightness-[0.68]'
      } ${highlightAce ? 'ring-2 ring-[#E5A93B]' : ''}`}
    >
      <div className="flex flex-col leading-none" style={{ color }}>
        <span className="font-pixel text-[10px] font-bold sm:text-xs">{rankLabel(card.rank)}</span>
        <span className="text-[10px] sm:text-xs">{sym}</span>
      </div>
      <span
        className="self-center text-lg leading-none sm:text-2xl"
        style={{ color }}
      >
        {sym}
      </span>
      <div className="flex flex-col items-end leading-none" style={{ color }}>
        <span className="font-pixel text-[10px] font-bold sm:text-xs">{rankLabel(card.rank)}</span>
      </div>
    </button>
  );
}

export function DonkeyCards({ sync }: DonkeyCardsProps) {
  const donkey = sync.roomState.donkey;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const activePlayerId =
    donkey.phase === 'playing' && donkey.turnOrder.length > 0
      ? donkey.turnOrder[donkey.turnIndex % donkey.turnOrder.length]
      : undefined;
  const activePlayer = activePlayerId ? sync.roomState.players[activePlayerId] : undefined;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isMyTurn = donkey.phase === 'playing' && activePlayerId === sync.selfId;

  // AI Bot Turn Execution
  useEffect(() => {
    if (!sync.isHost || donkey.phase !== 'playing') return;
    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curD = stateRef.current.donkey;
      const hand = curD.hands[activePlayerId] ?? [];
      if (hand.length === 0) return;
      const card = pickDonkeyBotCard(hand, curD.ledSuit, curD.trick);
      syncRef.current.dispatchGameAction({
        type: 'DONKEY_PLAY',
        playerId: activePlayerId,
        cardId: card.id,
      });
    }, 820);

    return () => clearTimeout(timer);
  }, [sync.isHost, donkey.phase, donkey.turnIndex, donkey.trick.length, activePlayerId, activePlayerIsBot]);

  // Host-Authoritative Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.donkey;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length < 2 && action.type === 'DONKEY_START') {
        // Still allow dealing in 1P? Need >=2 players (human + bot)
      }

      if (action.type === 'DONKEY_START') {
        if (players.length === 0) return;
        const deck = build52Deck();
        const hands: Record<string, PlayingCard[]> = {};
        players.forEach((p) => {
          hands[p.id] = [];
        });
        deck.forEach((card, idx) => {
          const pid = players[idx % players.length].id;
          hands[pid].push(card);
        });
        players.forEach((p) => {
          hands[p.id] = sortHand(hands[p.id]);
        });

        const aceHolder =
          players.find((p) =>
            hands[p.id].some((c) => c.suit === 'spades' && c.rank === 14)
          ) ?? players[0];

        const order = players.map((p) => p.id);
        const startIdx = Math.max(0, order.indexOf(aceHolder.id));

        const nextState: DonkeyState = {
          phase: 'playing',
          hands,
          trick: [],
          ledSuit: null,
          turnOrder: order,
          turnIndex: startIdx,
          safeIds: [],
          thullaBanner: undefined,
          log: [`52 cards dealt. ${aceHolder.name} holds ♠A and leads.`],
        };
        sync.dispatchGameAction({ type: 'DONKEY_SYNC', donkey: nextState });
        return;
      }

      if (action.type === 'DONKEY_PLAY') {
        if (cur.phase !== 'playing') return;
        const expectedId = cur.turnOrder[cur.turnIndex % cur.turnOrder.length];
        if (!expectedId || expectedId !== action.playerId) return;

        const hand = [...(cur.hands[action.playerId] ?? [])];
        const cardIdx = hand.findIndex((c) => c.id === action.cardId);
        if (cardIdx === -1) return;
        const card = hand[cardIdx];
        if (!canPlayDonkeyCard(card, hand, cur.ledSuit)) return;

        hand.splice(cardIdx, 1);
        const nextHands = { ...cur.hands, [action.playerId]: hand };
        const nextTrick = [...cur.trick, { playerId: action.playerId, card }];
        const nextLedSuit = cur.ledSuit ?? card.suit;
        const pName = s.players[action.playerId]?.name ?? 'Player';
        const logs = [...cur.log.slice(-10)];

        // Check THULLA (off-suit played when ledSuit already set)
        if (cur.ledSuit && card.suit !== cur.ledSuit) {
          const ledPlays = nextTrick.filter((t) => t.card.suit === cur.ledSuit);
          const highestLed = ledPlays.sort((a, b) => b.card.rank - a.card.rank)[0];
          const penaltyId = highestLed.playerId;
          const penaltyName = s.players[penaltyId]?.name ?? 'Player';

          nextHands[penaltyId] = sortHand([
            ...(nextHands[penaltyId] ?? []),
            ...nextTrick.map((t) => t.card),
          ]);

          const nextSafe = [...cur.safeIds];
          const nextOrder = cur.turnOrder.filter((pid) => {
            const hasCards = (nextHands[pid] ?? []).length > 0;
            if (!hasCards && !nextSafe.includes(pid)) nextSafe.push(pid);
            return hasCards;
          });

          const nextPlayers = { ...s.players };
          let phase: DonkeyState['phase'] = 'playing';
          let donkeyId: string | undefined;

          if (nextOrder.length <= 1) {
            phase = 'gameover';
            donkeyId = nextOrder[0];
            nextSafe.forEach((sid) => {
              if (nextPlayers[sid]) {
                nextPlayers[sid] = { ...nextPlayers[sid], score: nextPlayers[sid].score + 100 };
              }
            });
          }

          const nextLeaderIdx = Math.max(0, nextOrder.indexOf(penaltyId));
          logs.push(`THULLA! ${pName} hit ${penaltyName} (+${nextTrick.length} cards).`);

          sync.dispatchGameAction({
            type: 'DONKEY_SYNC',
            donkey: {
              phase,
              hands: nextHands,
              trick: [],
              ledSuit: null,
              turnOrder: nextOrder,
              turnIndex: nextLeaderIdx,
              safeIds: nextSafe,
              donkeyId,
              thullaBanner: `THULLA! ${penaltyName} picked up ${nextTrick.length} cards!`,
              log: logs,
            },
            players: phase === 'gameover' ? nextPlayers : undefined,
          });
          return;
        }

        // Check if trick is complete (every player in turnOrder has played)
        if (nextTrick.length >= cur.turnOrder.length) {
          const highestPlay = [...nextTrick].sort((a, b) => b.card.rank - a.card.rank)[0];
          const nextSafe = [...cur.safeIds];
          const nextOrder = cur.turnOrder.filter((pid) => {
            const hasCards = (nextHands[pid] ?? []).length > 0;
            if (!hasCards && !nextSafe.includes(pid)) nextSafe.push(pid);
            return hasCards;
          });

          const nextPlayers = { ...s.players };
          let phase: DonkeyState['phase'] = 'playing';
          let donkeyId: string | undefined;

          if (nextOrder.length <= 1) {
            phase = 'gameover';
            donkeyId = nextOrder[0];
            nextSafe.forEach((sid) => {
              if (nextPlayers[sid]) {
                nextPlayers[sid] = { ...nextPlayers[sid], score: nextPlayers[sid].score + 100 };
              }
            });
          }

          const leaderIdx = nextOrder.includes(highestPlay.playerId)
            ? nextOrder.indexOf(highestPlay.playerId)
            : 0;
          logs.push(
            `Clean trick! ${s.players[highestPlay.playerId]?.name ?? 'Leader'} leads next.`
          );

          sync.dispatchGameAction({
            type: 'DONKEY_SYNC',
            donkey: {
              phase,
              hands: nextHands,
              trick: [],
              ledSuit: null,
              turnOrder: nextOrder,
              turnIndex: leaderIdx,
              safeIds: nextSafe,
              donkeyId,
              thullaBanner: undefined,
              log: logs,
            },
            players: phase === 'gameover' ? nextPlayers : undefined,
          });
          return;
        }

        // Advance turn within current trick
        logs.push(`${pName} played ${SUIT_SYMBOL[card.suit]}${rankLabel(card.rank)}.`);
        sync.dispatchGameAction({
          type: 'DONKEY_SYNC',
          donkey: {
            ...cur,
            hands: nextHands,
            trick: nextTrick,
            ledSuit: nextLedSuit,
            turnIndex: (cur.turnIndex + 1) % cur.turnOrder.length,
            thullaBanner: undefined,
            log: logs,
          },
        });
      }
    });
    return unsub;
  }, [sync]);

  const myHand = donkey.hands[sync.selfId] ?? [];
  const hasAceSpades = myHand.some((c) => c.suit === 'spades' && c.rank === 14);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 sm:gap-3">
      {/* Main Table Window */}
      <div className="retro-panel overflow-hidden">
        <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
          <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
            DONKEY_GADIDHA_52
          </span>
          <div className="flex items-center gap-2">
            {donkey.phase !== 'playing' && (
              <button
                type="button"
                disabled={sync.playerList.length < 2}
                onClick={() => {
                  audioEngine.playCardSnap();
                  sync.dispatchGameAction({ type: 'DONKEY_START' });
                }}
                className="retro-btn-amber flex items-center gap-1 px-2 py-0.5 font-pixel text-[9px] uppercase disabled:opacity-40"
              >
                {donkey.phase === 'gameover' ? (
                  <RotateCcw className="h-2.5 w-2.5" />
                ) : (
                  <Play className="h-2.5 w-2.5 fill-current" />
                )}
                {sync.playerList.length < 2
                  ? 'ADD BOT FIRST'
                  : donkey.phase === 'gameover'
                  ? 'NEW DEAL'
                  : 'DEAL 52 CARDS'}
              </button>
            )}
          </div>
        </div>

        <div className="p-2.5 sm:p-3">
          {donkey.phase === 'playing' && (
            <div className="retro-lcd mb-2.5 flex items-center justify-between px-2.5 py-1 text-[11px]">
              <span className="truncate font-pixel text-[10px] uppercase">
                ►{' '}
                {donkey.thullaBanner
                  ? donkey.thullaBanner.toUpperCase()
                  : `${activePlayer?.isBot ? 'CPU: ' : ''}${(activePlayer?.name ?? '...').toUpperCase()} — ${
                      isMyTurn
                        ? donkey.ledSuit
                          ? `FOLLOW ${SUIT_SYMBOL[donkey.ledSuit]}`
                          : 'LEAD ANY CARD'
                        : 'THINKING...'
                    }`}
              </span>
              {donkey.ledSuit && (
                <span className="font-pixel text-[9px] text-[#E5A93B]">
                  SUIT: {SUIT_SYMBOL[donkey.ledSuit]}
                </span>
              )}
            </div>
          )}

          <div className="retro-well flex min-h-[175px] flex-col items-center justify-between p-3 sm:min-h-[220px] sm:p-4">
            {/* Player Seat Status */}
            <div className="flex w-full flex-wrap items-center justify-center gap-2">
              {sync.playerList.map((p) => {
                const count = (donkey.hands[p.id] ?? []).length;
                const isSafe = donkey.safeIds.includes(p.id);
                const isTurn = donkey.phase === 'playing' && activePlayerId === p.id;
                const isDonkey = donkey.phase === 'gameover' && donkey.donkeyId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 ${
                      isTurn ? 'retro-lcd' : 'retro-panel'
                    }`}
                  >
                    <span className="text-xs font-semibold">{p.name}</span>
                    {isSafe ? (
                      <span className="flex items-center gap-1 border border-[#354739] bg-[#1B261E] px-1.5 py-0.5 font-pixel text-[8px] text-[#8CE070]">
                        <ShieldCheck className="h-2.5 w-2.5" />
                        SAFE
                      </span>
                    ) : isDonkey ? (
                      <span className="border border-[#7A1F1F] bg-[#3B1717] px-1.5 py-0.5 font-pixel text-[8px] text-[#E85656]">
                        DONKEY
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-[#E5A93B]">
                        {count}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Active Trick Center */}
            {donkey.phase === 'playing' && (
              <div className="my-3 flex flex-wrap items-center justify-center gap-2.5 sm:gap-4">
                {donkey.trick.length === 0 ? (
                  <div className="border-2 border-dashed border-[#343942] px-5 py-4 font-pixel text-[9px] uppercase text-[#6B7280]">
                    LEAD CARD TO START TRICK
                  </div>
                ) : (
                  donkey.trick.map((play) => (
                    <div key={play.card.id} className="flex flex-col items-center gap-1">
                      <RetroPlayingCard card={play.card} playable={false} />
                      <span className="max-w-[60px] truncate font-mono text-[10px] text-[#9DA5B4]">
                        {sync.roomState.players[play.playerId]?.name ?? '...'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {donkey.phase === 'gameover' && (
              <div className="my-4 flex flex-col items-center text-center">
                <Trophy className="h-8 w-8 text-[#E5A93B]" />
                <h3 className="mt-2 font-pixel text-sm uppercase text-[#E85656]">
                  {sync.roomState.players[donkey.donkeyId ?? '']?.name ?? 'Player'} IS THE DONKEY / GADIDHA!
                </h3>
                <p className="mt-1 font-mono text-xs text-[#8CE070]">
                  Escaped players +100 PTS
                </p>
              </div>
            )}

            <div className="font-mono text-[11px] text-[#8CE070]">
              &gt; {donkey.log[donkey.log.length - 1]}
            </div>
          </div>
        </div>
      </div>

      {/* Local Player's Fanned Hand */}
      {donkey.phase === 'playing' && myHand.length > 0 && (
        <div className="retro-panel w-full min-w-0 overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              YOUR_HAND ({myHand.length})
            </span>
            <span className="font-pixel text-[9px] uppercase text-[#E5A93B]">
              {isMyTurn
                ? donkey.ledSuit
                  ? `PLAY ${SUIT_SYMBOL[donkey.ledSuit]}`
                  : 'LEAD ANY CARD'
                : 'WAIT TURN'}
            </span>
          </div>
          <div className="flex w-full max-w-full items-end justify-center overflow-x-auto px-2 pb-2.5 pt-5 sm:px-4 sm:pb-3 sm:pt-6">
            {myHand.map((card, idx) => {
              const playable = isMyTurn && canPlayDonkeyCard(card, myHand, donkey.ledSuit);
              const overlapMargin =
                idx === 0
                  ? undefined
                  : myHand.length <= 6
                  ? 'clamp(-14px, -1.5vw, -6px)'
                  : myHand.length <= 11
                  ? 'clamp(-28px, -3vw, -10px)'
                  : 'clamp(-36px, -4.2vw, -18px)';

              return (
                <RetroPlayingCard
                  key={card.id}
                  card={card}
                  playable={playable}
                  highlightAce={hasAceSpades && card.suit === 'spades' && card.rank === 14}
                  overlapMargin={overlapMargin}
                  onClick={() => {
                    audioEngine.playCardSnap();
                    sync.dispatchGameAction({
                      type: 'DONKEY_PLAY',
                      playerId: sync.selfId,
                      cardId: card.id,
                    });
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
