'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Layers,
  Play,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import type { UnoActiveColor, UnoCard, UnoColor, UnoState, UnoValue } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface UnoBlitzProps {
  sync: RoomSyncContext;
}

const COLOR_HEX: Record<UnoColor, string> = {
  crimson: '#C93B3B',
  emerald: '#2E8B57',
  cobalt: '#2B6CB0',
  amber: '#D99B26',
  wild: '#262930',
};

const ACTIVE_COLORS: UnoActiveColor[] = ['crimson', 'emerald', 'cobalt', 'amber'];

function build108Deck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let uid = 1;
  const push = (color: UnoColor, value: UnoValue, count = 1) => {
    for (let i = 0; i < count; i++) {
      deck.push({ id: `u-${uid++}-${color}-${value}`, color, value });
    }
  };

  ACTIVE_COLORS.forEach((c) => {
    push(c, '0', 1);
    (['1', '2', '3', '4', '5', '6', '7', '8', '9'] as UnoValue[]).forEach((n) => push(c, n, 2));
    push(c, 'SKIP', 2);
    push(c, 'REVERSE', 2);
    push(c, '+2', 2);
  });
  push('wild', 'WILD', 4);
  push('wild', '+4', 4);
  push('wild', 'SWAP', 2);
  push('wild', 'DROP_COLOR', 2);

  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function cardGlyph(v: UnoValue): string {
  if (v === 'SKIP') return '⊘';
  if (v === 'REVERSE') return '⇄';
  if (v === 'SWAP') return '⇵';
  if (v === 'DROP_COLOR') return '⇟';
  if (v === 'WILD') return '✦';
  return v;
}

function cardLabel(v: UnoValue): string {
  if (v === 'SWAP') return 'SWAP';
  if (v === 'DROP_COLOR') return 'DROP';
  if (v === 'WILD') return 'WILD';
  return v;
}

function canPlayCard(card: UnoCard, top: UnoCard | undefined, activeColor: UnoActiveColor, drawStack: number): boolean {
  if (drawStack > 0) {
    return card.value === '+2' || card.value === '+4';
  }
  if (!top) return true;
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === top.value) return true;
  return false;
}

const CARD_FACES: Record<UnoColor, string> = {
  crimson: '#C93B3B',
  emerald: '#2E8B57',
  cobalt: '#2B6CB0',
  amber: '#D99B26',
  wild: '#262930',
};

function EditorialCard({
  card,
  playable,
  dimmed,
  tiltable = false,
  fanAngle = 0,
  fanLift = 0,
  overlapMargin,
  onClick,
}: {
  card: UnoCard;
  playable: boolean;
  dimmed: boolean;
  tiltable?: boolean;
  fanAngle?: number;
  fanLift?: number;
  overlapMargin?: string;
  onClick?: () => void;
}) {
  const isWild = card.color === 'wild';
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!tiltable) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 24,
      ry: (px - 0.5) * 24,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    if (!tiltable) return;
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  return (
    <button
      type="button"
      aria-disabled={!playable}
      onClick={() => {
        if (playable) onClick?.();
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        marginLeft: overlapMargin,
        zIndex: tilt.active ? 50 : undefined,
        background: '#ECE8DD',
        transform: tilt.active
          ? `translateY(-16px) scale(1.06)`
          : `rotate(${fanAngle}deg) translateY(${fanLift}px)`,
        transition: 'transform 140ms steps(4, end)',
      }}
      className={`relative flex h-[78px] w-[54px] shrink-0 overflow-hidden rounded-[3px] border-2 border-[#101216] p-[2px] text-left shadow-[2px_2px_0_#101216] sm:h-[98px] sm:w-[68px] sm:p-[3px] md:h-[112px] md:w-[78px] ${
        playable
          ? 'cursor-pointer ring-1 ring-[#E5A93B]'
          : dimmed
          ? 'cursor-not-allowed brightness-[0.65] saturate-[0.75]'
          : 'cursor-default'
      }`}
    >
      {/* Solid Flat Retro Card Face */}
      <div
        style={{ backgroundColor: CARD_FACES[card.color] }}
        className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[1px] border border-[#101216] p-1 sm:p-1.5"
      >
        <span className="relative z-10 font-pixel text-[9px] font-bold leading-none text-[#ECE8DD] drop-shadow-[1px_1px_0_#101216] sm:text-[11px]">
          {cardGlyph(card.value)}
        </span>

        {/* Retro Central Badge */}
        <div className="relative z-10 flex items-center justify-center self-center">
          <div className="flex h-7 w-6 items-center justify-center rounded-[2px] border-2 border-[#ECE8DD]/60 bg-[#101216]/35 sm:h-9 sm:w-8 md:h-10 md:w-9">
            <span
              className="font-pixel text-xs font-bold sm:text-base md:text-lg"
              style={{
                color: isWild ? '#E5A93B' : '#ECE8DD',
                textShadow: '1px 1px 0 #101216',
              }}
            >
              {cardGlyph(card.value)}
            </span>
          </div>
        </div>

        <div className="relative z-10 flex items-end justify-between">
          {(card.value === 'SWAP' || card.value === 'DROP_COLOR' || card.value === 'WILD') ? (
            <span className="font-pixel text-[6px] tracking-wider text-[#ECE8DD] sm:text-[7px]">
              {cardLabel(card.value)}
            </span>
          ) : (
            <span />
          )}
          <span className="font-pixel text-[9px] font-bold leading-none text-[#ECE8DD] drop-shadow-[1px_1px_0_#101216] sm:text-[11px]">
            {cardGlyph(card.value)}
          </span>
        </div>
      </div>
    </button>
  );
}

export function UnoBlitz({ sync }: UnoBlitzProps) {
  const uno = sync.roomState.uno;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [pendingSwapCard, setPendingSwapCard] = useState<UnoCard | null>(null);

  const activePlayer = sync.playerList[uno.turnIndex % Math.max(1, sync.playerList.length)];
  const activePlayerId = activePlayer?.id;
  const activePlayerIsBot = Boolean(activePlayer?.isBot);
  const isMyTurn = uno.phase === 'playing' && activePlayerId === sync.selfId;
  const topDiscard = uno.discardPile[uno.discardPile.length - 1];
  const myHand = uno.hands[sync.selfId] ?? [];

  // Soft two-tone chime when local player's turn starts
  const prevTurnIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      uno.phase === 'playing' &&
      activePlayerId &&
      prevTurnIdRef.current !== activePlayerId &&
      activePlayerId === sync.selfId
    ) {
      audioEngine.playTurnAlert();
    }
    prevTurnIdRef.current = activePlayerId;
  }, [uno.phase, activePlayerId, sync.selfId]);

  // Host-Driven Automated AI Bot Turns (800ms delay, stable primitive deps)
  useEffect(() => {
    if (!sync.isHost || uno.phase !== 'playing') return;

    if (uno.unoVulnerableId && Date.now() < uno.unoWindowEndsAt) {
      const vulnPlayer = stateRef.current.players[uno.unoVulnerableId];
      if (
        vulnPlayer?.isBot &&
        !stateRef.current.uno.unoSafe[vulnPlayer.id] &&
        Math.random() < 0.65
      ) {
        const callTimer = setTimeout(() => {
          syncRef.current.dispatchGameAction({ type: 'UNO_CALL', playerId: vulnPlayer.id });
        }, 550);
        return () => clearTimeout(callTimer);
      }
    }

    if (!activePlayerIsBot || !activePlayerId) return;

    const timer = setTimeout(() => {
      const curUno = stateRef.current.uno;
      const curSync = syncRef.current;
      const botId = activePlayerId;
      const hand = curUno.hands[botId] ?? [];
      const top = curUno.discardPile[curUno.discardPile.length - 1];
      const playable = hand.filter((c) => canPlayCard(c, top, curUno.activeColor, curUno.drawStack));

      if (playable.length === 0) {
        curSync.dispatchGameAction({ type: 'UNO_DRAW', playerId: botId });
        return;
      }

      const counts: Record<UnoActiveColor, number> = { crimson: 0, emerald: 0, cobalt: 0, amber: 0 };
      hand.forEach((c) => {
        if (c.color !== 'wild') counts[c.color]++;
      });

      const seenCounts: Record<UnoActiveColor, number> = { crimson: 0, emerald: 0, cobalt: 0, amber: 0 };
      curUno.discardPile.forEach((c) => {
        if (c.color !== 'wild') seenCounts[c.color]++;
      });

      const bestColor = (Object.keys(counts) as UnoActiveColor[]).sort((a, b) => {
        const scoreA = counts[a] * 3 + Math.max(0, 25 - seenCounts[a] - counts[a]) * 0.25;
        const scoreB = counts[b] * 3 + Math.max(0, 25 - seenCounts[b] - counts[b]) * 0.25;
        return scoreB - scoreA;
      })[0];

      const pList = curSync.playerList;
      const myIdx = pList.findIndex((p) => p.id === botId);
      const nextIdx =
        myIdx >= 0 ? (myIdx + curUno.direction + pList.length) % pList.length : 0;
      const nextPlayerCards = curUno.hands[pList[nextIdx]?.id ?? '']?.length ?? 7;

      const opp = pList
        .filter((p) => p.id !== botId)
        .sort((a, b) => (curUno.hands[a.id]?.length ?? 7) - (curUno.hands[b.id]?.length ?? 7))[0];
      const minOppCards = opp ? (curUno.hands[opp.id]?.length ?? 7) : 7;

      const scoreCard = (c: UnoCard): number => {
        if (curUno.drawStack > 0) {
          return c.value === '+2' ? 100 : c.value === '+4' ? 80 : 0;
        }
        if (nextPlayerCards <= 2) {
          if (c.value === '+4') return 95;
          if (c.value === '+2') return 90;
          if (c.value === 'SKIP') return 85;
          if (c.value === 'SWAP' && minOppCards <= 2) return 88;
          if (c.value === 'REVERSE' && pList.length === 2) return 82;
        }
        if (c.value === 'DROP_COLOR' && c.color === bestColor && counts[bestColor] >= 2) return 75;
        if (c.color === bestColor) return 65;
        if (c.color !== 'wild') return 50 + (counts[c.color] ?? 0) * 3;
        if (c.value === 'SWAP') return minOppCards < hand.length - 1 ? 60 : 10;
        if (c.value === 'WILD') return 25;
        if (c.value === '+4') return 15;
        return 30;
      };

      const chosen = [...playable].sort((a, b) => scoreCard(b) - scoreCard(a))[0];

      curSync.dispatchGameAction({
        type: 'UNO_PLAY_CARD',
        playerId: botId,
        cardId: chosen.id,
        chosenColor: chosen.color === 'wild' ? bestColor : undefined,
        swapTargetId: chosen.value === 'SWAP' ? opp?.id : undefined,
      });
    }, 800);

    return () => clearTimeout(timer);
  }, [
    sync.isHost,
    uno.phase,
    uno.turnIndex,
    activePlayerId,
    activePlayerIsBot,
    uno.unoVulnerableId,
    uno.unoWindowEndsAt,
  ]);

  // Host-Authoritative UNO Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.uno;
      const players = Object.values(s.players).sort((a, b) => a.joinedAt - b.joinedAt);
      if (players.length === 0) return;

      const drawCards = (deck: UnoCard[], discard: UnoCard[], count: number) => {
        let d = [...deck];
        let disc = [...discard];
        const drawn: UnoCard[] = [];
        for (let i = 0; i < count; i++) {
          if (d.length === 0 && disc.length > 1) {
            const top = disc[disc.length - 1];
            const recycled = disc.slice(0, -1);
            // Unbiased Fisher-Yates shuffle on discard recycle
            for (let k = recycled.length - 1; k > 0; k--) {
              const j = Math.floor(Math.random() * (k + 1));
              [recycled[k], recycled[j]] = [recycled[j], recycled[k]];
            }
            d = recycled;
            disc = [top];
          }
          const card = d.pop();
          if (card) drawn.push(card);
        }
        return { drawn, deck: d, discard: disc };
      };

      if (action.type === 'UNO_START') {
        const deck = build108Deck();
        let firstIdx = deck.findIndex(
          (c) => c.color !== 'wild' && !['SKIP', 'REVERSE', '+2'].includes(c.value)
        );
        if (firstIdx === -1) firstIdx = 0;
        const [firstCard] = deck.splice(firstIdx, 1);
        const openColor: UnoActiveColor = firstCard.color === 'wild' ? 'crimson' : firstCard.color;

        const hands: Record<string, UnoCard[]> = {};
        players.forEach((p) => {
          const hand = deck.splice(0, 7);
          // Fair opening hand guarantee: cap wilds at 2 and ensure >= 1 playable card
          let wildCount = hand.filter((c) => c.color === 'wild').length;
          while (wildCount > 2) {
            const wIdx = hand.findIndex((c) => c.color === 'wild');
            const swapIdx = deck.findIndex((c) => c.color !== 'wild');
            if (wIdx === -1 || swapIdx === -1) break;
            const [replacement] = deck.splice(swapIdx, 1, hand[wIdx]);
            hand[wIdx] = replacement;
            wildCount--;
          }
          const hasPlayable = hand.some((c) => canPlayCard(c, firstCard, openColor, 0));
          if (!hasPlayable) {
            const matchIdx = deck.findIndex((c) => canPlayCard(c, firstCard, openColor, 0));
            if (matchIdx !== -1) {
              const [replacement] = deck.splice(matchIdx, 1, hand[0]);
              hand[0] = replacement;
            }
          }
          hands[p.id] = hand;
        });

        const next: UnoState = {
          phase: 'playing',
          deck,
          discardPile: [firstCard],
          hands,
          activeColor: firstCard.color === 'wild' ? 'crimson' : firstCard.color,
          direction: 1,
          turnIndex: 0,
          drawStack: 0,
          unoSafe: {},
          unoVulnerableId: null,
          unoWindowEndsAt: 0,
          log: ['108-card No Mercy deck dealt (7 cards each).'],
        };
        sync.dispatchGameAction({ type: 'UNO_SYNC', uno: next });
        return;
      }

      if (action.type === 'UNO_CALL') {
        if (cur.phase !== 'playing') return;
        const pName = s.players[action.playerId]?.name ?? 'Player';
        sync.dispatchGameAction({
          type: 'UNO_SYNC',
          uno: {
            ...cur,
            unoSafe: { ...cur.unoSafe, [action.playerId]: true },
            unoVulnerableId: cur.unoVulnerableId === action.playerId ? null : cur.unoVulnerableId,
            log: [...cur.log.slice(-12), `🛡️ ${pName} called UNO! SAFE!`],
          },
        });
        return;
      }

      if (action.type === 'UNO_CATCH') {
        if (cur.phase !== 'playing' || !cur.unoVulnerableId) return;
        if (cur.unoSafe[cur.unoVulnerableId]) return;
        const targetId = cur.unoVulnerableId;
        const { drawn, deck, discard } = drawCards(cur.deck, cur.discardPile, 2);
        const nextHands = {
          ...cur.hands,
          [targetId]: [...(cur.hands[targetId] ?? []), ...drawn],
        };
        const tName = s.players[targetId]?.name ?? 'Player';
        const cName = s.players[action.catcherId]?.name ?? 'Someone';
        sync.dispatchGameAction({
          type: 'UNO_SYNC',
          uno: {
            ...cur,
            deck,
            discardPile: discard,
            hands: nextHands,
            unoVulnerableId: null,
            log: [...cur.log.slice(-12), `🚨 ${cName} CAUGHT ${tName}! (+2 penalty cards)`],
          },
        });
        return;
      }

      if (action.type === 'UNO_DRAW') {
        if (cur.phase !== 'playing') return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;

        const count = cur.drawStack > 0 ? cur.drawStack : 1;
        const { drawn, deck, discard } = drawCards(cur.deck, cur.discardPile, count);
        const nextHands = {
          ...cur.hands,
          [action.playerId]: [...(cur.hands[action.playerId] ?? []), ...drawn],
        };
        const nextTurn = (cur.turnIndex + cur.direction + players.length) % players.length;

        sync.dispatchGameAction({
          type: 'UNO_SYNC',
          uno: {
            ...cur,
            deck,
            discardPile: discard,
            hands: nextHands,
            drawStack: 0,
            unoSafe: { ...cur.unoSafe, [action.playerId]: false },
            turnIndex: nextTurn,
            log: [
              ...cur.log.slice(-12),
              `${expected.name} drew ${count} card${count > 1 ? 's' : ''}.`,
            ],
          },
        });
        return;
      }

      if (action.type === 'UNO_PLAY_CARD') {
        if (cur.phase !== 'playing') return;
        const expected = players[cur.turnIndex % players.length];
        if (!expected || expected.id !== action.playerId) return;

        const hand = [...(cur.hands[action.playerId] ?? [])];
        const cardIdx = hand.findIndex((c) => c.id === action.cardId);
        if (cardIdx === -1) return;
        const card = hand[cardIdx];
        const top = cur.discardPile[cur.discardPile.length - 1];
        if (!canPlayCard(card, top, cur.activeColor, cur.drawStack)) return;

        hand.splice(cardIdx, 1);
        let nextDiscard = [...cur.discardPile, card];
        const nextHands = { ...cur.hands, [action.playerId]: hand };
        let nextColor: UnoActiveColor =
          card.color === 'wild' ? action.chosenColor ?? 'crimson' : card.color;
        let nextDir = cur.direction;
        let stepCount = 1;
        let nextStack = cur.drawStack;
        const logs = [...cur.log.slice(-12)];

        if (card.value === 'DROP_COLOR') {
          const matching = hand.filter((c) => c.color === cur.activeColor);
          const remaining = hand.filter((c) => c.color !== cur.activeColor);
          nextHands[action.playerId] = remaining;
          nextDiscard = [...nextDiscard, ...matching];
          nextColor = cur.activeColor;
          logs.push(`⇟ ${expected.name} played DROP COLOR (${matching.length + 1} cards)!`);
        } else if (card.value === 'SWAP' && action.swapTargetId && nextHands[action.swapTargetId]) {
          const targetHand = [...nextHands[action.swapTargetId]];
          nextHands[action.swapTargetId] = nextHands[action.playerId];
          nextHands[action.playerId] = targetHand;
          logs.push(
            `⇄👤 ${expected.name} SWAPPED HANDS with ${s.players[action.swapTargetId]?.name}!`
          );
        } else if (card.value === 'SKIP') {
          stepCount = 2;
          logs.push(`⊘ ${expected.name} played SKIP!`);
        } else if (card.value === 'REVERSE') {
          if (players.length === 2) {
            stepCount = 2;
          } else {
            nextDir = (cur.direction * -1) as 1 | -1;
          }
          logs.push(`⇄ ${expected.name} reversed direction!`);
        } else if (card.value === '+2') {
          nextStack += 2;
          logs.push(`+2 ${expected.name} stacked penalty to +${nextStack}!`);
        } else if (card.value === '+4') {
          nextStack += 4;
          logs.push(`+4 ${expected.name} stacked WILD +4 to +${nextStack}!`);
        } else {
          logs.push(`${expected.name} played ${card.color.toUpperCase()} ${cardLabel(card.value)}.`);
        }

        const myFinalCount = (nextHands[action.playerId] ?? []).length;
        const nextPlayers = { ...s.players };
        let phase: UnoState['phase'] = 'playing';
        let winnerId = cur.winnerId;

        if (myFinalCount === 0) {
          phase = 'gameover';
          winnerId = action.playerId;
          if (nextPlayers[action.playerId]) {
            nextPlayers[action.playerId] = {
              ...nextPlayers[action.playerId],
              score: nextPlayers[action.playerId].score + 200,
            };
          }
          logs.push(`🏆 ${expected.name} emptied their hand & won UNO!`);
        }

        let unoVulnerableId = cur.unoVulnerableId;
        let unoWindowEndsAt = cur.unoWindowEndsAt;
        if (myFinalCount === 1) {
          unoVulnerableId = action.playerId;
          unoWindowEndsAt = Date.now() + 2500;
        } else if (unoVulnerableId === action.playerId) {
          unoVulnerableId = null;
        }

        const nextTurn =
          (cur.turnIndex + nextDir * stepCount + players.length * 4) % players.length;

        sync.dispatchGameAction({
          type: 'UNO_SYNC',
          uno: {
            ...cur,
            phase,
            discardPile: nextDiscard,
            hands: nextHands,
            activeColor: nextColor,
            direction: nextDir,
            turnIndex: nextTurn,
            drawStack: nextStack,
            unoVulnerableId,
            unoWindowEndsAt,
            winnerId,
            log: logs,
          },
          players: nextPlayers,
        });
      }
    });
    return unsub;
  }, [sync]);

  const handleCardClick = (card: UnoCard) => {
    if (!isMyTurn) return;
    if (!canPlayCard(card, topDiscard, uno.activeColor, uno.drawStack)) return;

    if (card.color === 'wild' && (card.value === 'WILD' || card.value === '+4')) {
      setPendingWildCard(card);
      return;
    }
    if (card.value === 'SWAP') {
      setPendingSwapCard(card);
      return;
    }
    audioEngine.playCardSnap();
    sync.dispatchGameAction({
      type: 'UNO_PLAY_CARD',
      playerId: sync.selfId,
      cardId: card.id,
    });
  };

  const showUnoCall =
    uno.phase === 'playing' &&
    uno.unoVulnerableId === sync.selfId &&
    !uno.unoSafe[sync.selfId] &&
    Date.now() < uno.unoWindowEndsAt;

  const showCatchBtn =
    uno.phase === 'playing' &&
    uno.unoVulnerableId &&
    uno.unoVulnerableId !== sync.selfId &&
    !uno.unoSafe[uno.unoVulnerableId] &&
    Date.now() < uno.unoWindowEndsAt;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 sm:gap-3">
      {/* Main UNO Hardware Window */}
      <div className="retro-panel overflow-hidden">
        <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
          <span className="flex items-center gap-1.5 font-pixel text-[10px] uppercase text-[#E6E8EC]">
            <Layers className="h-3 w-3 text-[#E5A93B]" />
            UNO_NO_MERCY
          </span>
          <div className="flex items-center gap-2">
            {uno.drawStack > 0 && (
              <span className="font-pixel text-[9px] text-[#E85656]">
                STACK +{uno.drawStack}
              </span>
            )}
            {uno.phase !== 'playing' && (
              <button
                onClick={() => {
                  audioEngine.playCardSnap();
                  sync.dispatchGameAction({ type: 'UNO_START' });
                }}
                className="retro-btn-amber flex items-center gap-1 px-2 py-0.5 font-pixel text-[9px] uppercase"
              >
                {uno.phase === 'gameover' ? (
                  <RotateCcw className="h-2.5 w-2.5" />
                ) : (
                  <Play className="h-2.5 w-2.5 fill-current" />
                )}
                {uno.phase === 'gameover' ? 'REMATCH' : 'DEAL DECK'}
              </button>
            )}
          </div>
        </div>

        <div className="p-2.5 sm:p-3">
          {/* Backlit LCD Turn Status Strip */}
          {uno.phase === 'playing' && (
            <div className="retro-lcd mb-2.5 flex items-center justify-between px-2.5 py-1 text-[11px]">
              <span className="truncate font-pixel text-[10px] uppercase">
                ► {activePlayer?.isBot ? 'CPU: ' : ''}
                {(activePlayer?.name ?? '...').toUpperCase()} —{' '}
                {isMyTurn ? 'PLAY OR DRAW' : activePlayer?.isBot ? 'THINKING...' : 'WAIT'}
              </span>
              <span className="font-pixel text-[9px] uppercase">
                CLR:{' '}
                <span style={{ color: COLOR_HEX[uno.activeColor] }}>
                  {uno.activeColor}
                </span>
              </span>
            </div>
          )}

          {/* Recessed Table Surface */}
          <div className="retro-well relative flex min-h-[175px] flex-col items-center justify-between p-3 sm:min-h-[225px] sm:p-4">
            {/* Opponents Row */}
            <div className="flex w-full flex-wrap items-center justify-center gap-2">
              {sync.playerList.map((p) => {
                const count = (uno.hands[p.id] ?? []).length;
                const isTurn = uno.phase === 'playing' && activePlayer?.id === p.id;
                const isSafe = uno.unoSafe[p.id];
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 ${
                      isTurn ? 'retro-lcd' : 'retro-panel'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-semibold">{p.name}</span>
                        {isSafe && count === 1 && (
                          <ShieldCheck className="h-3.5 w-3.5 text-[#8CE070]" />
                        )}
                      </div>
                      <span className="font-mono text-[10px] opacity-80">
                        {count} CARD{count === 1 ? '' : 'S'}
                      </span>
                    </div>
                    <div className="flex -space-x-2">
                      {Array.from({ length: Math.min(4, count) }, (_, idx) => (
                        <div
                          key={idx}
                          style={{ transform: `rotate(${(idx - 1.5) * 6}deg)` }}
                          className="h-6 w-4 border border-[#101216] bg-[#2E323B]"
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Center Draw Pile + Discard Pile + Direction */}
            {uno.phase === 'playing' && (
              <div className="relative my-2 flex items-center justify-center gap-4 sm:my-3 sm:gap-8">
                {/* Chunky Draw Deck */}
                <button
                  type="button"
                  disabled={!isMyTurn}
                  onClick={() => {
                    audioEngine.playCardSnap();
                    sync.dispatchGameAction({ type: 'UNO_DRAW', playerId: sync.selfId });
                  }}
                  style={{
                    boxShadow: '2px 2px 0 #101216, 4px 4px 0 #2E323B, 5px 5px 0 #101216',
                  }}
                  className={`relative flex h-[78px] w-[54px] flex-col items-center justify-center overflow-hidden rounded-[3px] border-2 border-[#ECE8DD] bg-[#262930] font-pixel text-[10px] text-[#ECE8DD] sm:h-[98px] sm:w-[68px] md:h-[112px] md:w-[78px] ${
                    isMyTurn
                      ? 'cursor-pointer hover:-translate-y-0.5'
                      : 'cursor-not-allowed opacity-60'
                  }`}
                >
                  <div className="pointer-events-none absolute inset-1 border border-[#525866]" />
                  <span className="relative z-10">
                    {uno.drawStack > 0 ? `+${uno.drawStack}` : 'DRAW'}
                  </span>
                  <span className="relative z-10 mt-1 font-mono text-[10px] text-[#E5A93B]">
                    {uno.deck.length}
                  </span>
                </button>

                {/* Active Color Frame & Discard Stack */}
                <div
                  className="relative flex items-center justify-center rounded-[3px] bg-[#181A1F] p-3"
                  style={{
                    border: `2px solid ${COLOR_HEX[uno.activeColor]}`,
                  }}
                >
                  {uno.discardPile.slice(-6, -1).map((c, i) => {
                    const angles = [-12, 10, -6, 13, -4];
                    return (
                      <div
                        key={c.id}
                        style={{
                          transform: `rotate(${angles[i % angles.length]}deg)`,
                        }}
                        className="pointer-events-none absolute opacity-70"
                      >
                        <EditorialCard card={c} playable={false} dimmed={false} />
                      </div>
                    );
                  })}
                  {topDiscard && (
                    <div className="relative z-10">
                      <EditorialCard card={topDiscard} playable={false} dimmed={false} />
                    </div>
                  )}

                  {/* 4-Quadrant Wild Color Picker */}
                  {pendingWildCard && (
                    <div className="retro-panel absolute inset-0 z-30 grid grid-cols-2 grid-rows-2 gap-1.5 p-2">
                      {ACTIVE_COLORS.map((col) => (
                        <button
                          key={col}
                          onClick={() => {
                            const c = pendingWildCard;
                            setPendingWildCard(null);
                            audioEngine.playCardSnap();
                            sync.dispatchGameAction({
                              type: 'UNO_PLAY_CARD',
                              playerId: sync.selfId,
                              cardId: c.id,
                              chosenColor: col,
                            });
                          }}
                          style={{ backgroundColor: COLOR_HEX[col] }}
                          className="border-2 border-[#101216] font-pixel text-[9px] uppercase text-[#ECE8DD]"
                        >
                          {col}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Direction Indicator */}
                <div className="flex flex-col items-center gap-1 text-[#9DA5B4]">
                  {uno.direction === 1 ? (
                    <RotateCw className="h-5 w-5 text-[#E5A93B]" />
                  ) : (
                    <RotateCcw className="h-5 w-5 text-[#E5A93B]" />
                  )}
                  <span className="font-pixel text-[9px] uppercase">
                    {uno.direction === 1 ? 'CW' : 'CCW'}
                  </span>
                </div>
              </div>
            )}

            {/* Swap Hands Opponent Picker */}
            {pendingSwapCard && (
              <div className="retro-panel mb-2 flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="font-pixel text-[10px] uppercase text-[#E5A93B]">
                  SWAP WITH:
                </span>
                {sync.playerList
                  .filter((p) => p.id !== sync.selfId)
                  .map((opp) => (
                    <button
                      key={opp.id}
                      onClick={() => {
                        const c = pendingSwapCard;
                        setPendingSwapCard(null);
                        audioEngine.playCardSnap();
                        sync.dispatchGameAction({
                          type: 'UNO_PLAY_CARD',
                          playerId: sync.selfId,
                          cardId: c.id,
                          swapTargetId: opp.id,
                        });
                      }}
                      className="retro-btn-amber px-2.5 py-1 font-pixel text-[9px] uppercase"
                    >
                      {opp.name} ({(uno.hands[opp.id] ?? []).length})
                    </button>
                  ))}
              </div>
            )}

            {/* UNO Callout / Catch Buttons */}
            <div className="flex items-center gap-3">
              {showUnoCall && (
                <button
                  onClick={() => {
                    audioEngine.playCombo();
                    sync.dispatchGameAction({ type: 'UNO_CALL', playerId: sync.selfId });
                  }}
                  className="retro-btn-amber px-4 py-1.5 font-pixel text-[10px] uppercase"
                >
                  CALL UNO!
                </button>
              )}
              {showCatchBtn && (
                <button
                  onClick={() => {
                    audioEngine.playSmash(0.6);
                    sync.dispatchGameAction({
                      type: 'UNO_CATCH',
                      catcherId: sync.selfId,
                      targetId: uno.unoVulnerableId!,
                    });
                  }}
                  className="retro-btn flex items-center gap-1.5 bg-[#C93B3B] px-3 py-1.5 font-pixel text-[10px] uppercase text-[#ECE8DD]"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  CATCH {sync.roomState.players[uno.unoVulnerableId!]?.name}
                </button>
              )}
            </div>

            {uno.phase === 'gameover' && (
              <div className="my-4 flex flex-col items-center text-center">
                <Trophy className="h-8 w-8 text-[#E5A93B]" />
                <h3 className="mt-2 font-pixel text-sm uppercase text-[#8CE070]">
                  {sync.roomState.players[uno.winnerId ?? '']?.name ?? 'Winner'} WINS UNO
                </h3>
                <p className="mt-1 font-mono text-xs text-[#E5A93B]">+200 PTS</p>
              </div>
            )}

            <div className="mt-2 font-mono text-[11px] text-[#8CE070]">
              &gt; {uno.log[uno.log.length - 1]}
            </div>
          </div>
        </div>
      </div>

      {/* Local Player's Chunky Fanned Deck */}
      {uno.phase === 'playing' && (
        <div className="retro-panel w-full min-w-0 overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              PLAYER_HAND ({myHand.length})
            </span>
            <span className="font-pixel text-[9px] uppercase text-[#E5A93B]">
              {isMyTurn ? 'YOUR TURN' : `WAIT: ${activePlayer?.name ?? '...'}`}
            </span>
          </div>
          <div className="flex w-full max-w-full items-end justify-center overflow-x-auto px-2 pb-2.5 pt-5 sm:px-4 sm:pb-3 sm:pt-6">
            {myHand.map((card, idx) => {
              const playable =
                isMyTurn && canPlayCard(card, topDiscard, uno.activeColor, uno.drawStack);
              const mid = (myHand.length - 1) / 2;
              const offset = mid > 0 ? (idx - mid) / mid : 0;
              const fanAngle = offset * Math.min(6.5, myHand.length * 0.9);
              const fanLift = Math.abs(offset) * 7;
              const overlapMargin =
                idx === 0
                  ? undefined
                  : myHand.length <= 5
                  ? 'clamp(-18px, -2vw, -8px)'
                  : myHand.length <= 10
                  ? 'clamp(-34px, -3.5vw, -12px)'
                  : 'clamp(-38px, -4.4vw, -18px)';

              return (
                <EditorialCard
                  key={card.id}
                  card={card}
                  playable={playable}
                  dimmed={!playable}
                  tiltable={true}
                  fanAngle={fanAngle}
                  fanLift={fanLift}
                  overlapMargin={overlapMargin}
                  onClick={() => handleCardClick(card)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
