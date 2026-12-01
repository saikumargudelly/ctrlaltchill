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
  crimson: '#D9534F',
  emerald: '#3D9970',
  cobalt: '#4A77B5',
  amber: '#D49A3A',
  wild: '#24262B',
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
  crimson: 'linear-gradient(155deg, #D9534F 0%, #B8423E 100%)',
  emerald: 'linear-gradient(155deg, #3D9970 0%, #2F7A59 100%)',
  cobalt: 'linear-gradient(155deg, #4A77B5 0%, #385D91 100%)',
  amber: 'linear-gradient(155deg, #D49A3A 0%, #B57F27 100%)',
  wild: 'linear-gradient(155deg, #2C2E35 0%, #1E2025 100%)',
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
        background: '#ECEAE4',
        transform: tilt.active
          ? `perspective(600px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) rotate(0deg) scale(1.06) translateY(-18px)`
          : `rotate(${fanAngle}deg) translateY(${fanLift}px)`,
        transition: tilt.active
          ? 'transform 60ms ease-out'
          : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={`relative flex h-[78px] w-[54px] shrink-0 overflow-hidden rounded-[8px] p-[2.5px] text-left shadow-[0_8px_20px_rgba(0,0,0,0.42)] sm:h-[98px] sm:w-[68px] sm:rounded-[9px] sm:p-[3px] md:h-[112px] md:w-[78px] md:rounded-[10px] md:p-[3.5px] ${
        playable
          ? 'cursor-pointer ring-1 ring-[#ECEAE4]/80'
          : dimmed
          ? 'cursor-not-allowed brightness-[0.6] saturate-[0.75]'
          : 'cursor-default'
      }`}
    >
      {/* Matte Pigment Inner Face */}
      <div
        style={{ background: CARD_FACES[card.color] }}
        className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[6px] p-1 sm:rounded-[7px] sm:p-1.5"
      >
        {/* Subtle paper sheen */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: tilt.active
              ? `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 60%)`
              : 'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0) 48%)',
          }}
        />

        <span className="relative z-10 text-[10px] font-bold leading-none tracking-tight text-[#ECEAE4] sm:text-xs">
          {cardGlyph(card.value)}
        </span>

        {/* Swiss Geometric Center Emblem */}
        <div className="relative z-10 flex items-center justify-center self-center">
          <div className="flex h-7 w-6 -rotate-12 items-center justify-center rounded-[50%] border border-[#ECEAE4]/35 bg-[#131416]/20 sm:h-9 sm:w-8 md:h-11 md:w-9">
            <span
              className="rotate-12 text-sm font-bold tracking-tight sm:text-lg md:text-xl"
              style={{ color: isWild ? '#D49A3A' : '#ECEAE4' }}
            >
              {cardGlyph(card.value)}
            </span>
          </div>
        </div>

        <div className="relative z-10 flex items-end justify-between">
          {(card.value === 'SWAP' || card.value === 'DROP_COLOR' || card.value === 'WILD') ? (
            <span className="text-[6px] font-semibold tracking-wider text-[#ECEAE4]/85 sm:text-[7.5px]">
              {cardLabel(card.value)}
            </span>
          ) : (
            <span />
          )}
          <span className="text-[10px] font-bold leading-none tracking-tight text-[#ECEAE4] sm:text-xs">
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
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#1B1C20] px-3 py-2 sm:px-4 sm:py-2.5">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <Layers className="h-4 w-4 shrink-0 text-[#D9534F]" strokeWidth={1.5} />
          <div>
            <h2 className="text-[13px] font-semibold text-[#F4F4F5] sm:text-[14px]">
              UNO: No Mercy
            </h2>
            <p className="hidden text-[12px] text-[#71717A] sm:block">
              Stack +2/+4 penalties, swap hands, drop color, call UNO in 2.5s
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {uno.drawStack > 0 && (
            <span className="rounded-md bg-[#D9534F]/15 px-2.5 py-1 font-mono text-[12px] font-semibold text-[#D9534F]">
              Stack +{uno.drawStack}
            </span>
          )}
          {uno.phase !== 'playing' && (
            <button
              onClick={() => {
                audioEngine.playCardSnap();
                sync.dispatchGameAction({ type: 'UNO_START' });
              }}
              className="flex items-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3.5 py-2 text-[13px] font-medium text-[#131416] transition hover:bg-white"
            >
              {uno.phase === 'gameover' ? (
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.75} />
              )}
              {uno.phase === 'gameover' ? 'Deal rematch' : 'Deal 108-card deck'}
            </button>
          )}
        </div>
      </div>

      {/* Turn Status Line */}
      {uno.phase === 'playing' && (
        <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#1B1C20] px-3.5 py-2 text-[13px]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isMyTurn ? 'bg-[#3D9970]' : 'bg-[#71717A]'
              }`}
            />
            <span className={isMyTurn ? 'font-medium text-[#F4F4F5]' : 'text-[#A1A1AA]'}>
              {isMyTurn
                ? 'Your turn — play a card or draw'
                : activePlayer?.isBot
                ? `${activePlayer.name} is thinking...`
                : `Waiting for ${activePlayer?.name ?? '...'}`}
            </span>
          </div>
          <span className="text-[12px] text-[#71717A]">
            Active color:{' '}
            <span className="font-medium capitalize" style={{ color: COLOR_HEX[uno.activeColor] }}>
              {uno.activeColor}
            </span>
          </span>
        </div>
      )}

      {/* Matte Slate Table */}
      <div
        className={`relative flex min-h-[175px] flex-col items-center justify-between rounded-xl border bg-[#1B1C20] p-3 shadow-[0_16px_40px_rgba(0,0,0,0.45)] sm:min-h-[230px] sm:p-4 ${
          isMyTurn ? 'border-white/[0.14]' : 'border-white/[0.06]'
        }`}
      >
        {/* Opponents Row */}
        <div className="flex w-full flex-wrap items-center justify-center gap-3">
          {sync.playerList.map((p) => {
            const count = (uno.hands[p.id] ?? []).length;
            const isTurn = uno.phase === 'playing' && activePlayer?.id === p.id;
            const isSafe = uno.unoSafe[p.id];
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                  isTurn
                    ? 'border-white/[0.18] bg-[#24262B]'
                    : 'border-white/[0.06] bg-[#131416]/50'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium text-[#F4F4F5]">{p.name}</span>
                    {isSafe && count === 1 && (
                      <ShieldCheck className="h-3.5 w-3.5 text-[#3D9970]" strokeWidth={1.75} />
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[#71717A]">
                    {count} card{count === 1 ? '' : 's'}
                  </span>
                </div>
                {/* Fanned face-down card backs */}
                <div className="flex -space-x-2">
                  {Array.from({ length: Math.min(4, count) }, (_, idx) => (
                    <div
                      key={idx}
                      style={{ transform: `rotate(${(idx - 1.5) * 6}deg)` }}
                      className="h-7 w-5 rounded border border-white/[0.12] bg-[#24262B]"
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Center Draw Pile + Fanned Discard Pile + Direction */}
        {uno.phase === 'playing' && (
          <div className="relative my-2 flex items-center justify-center gap-4 sm:my-3 sm:gap-8">
            {/* Stacked Draw Deck */}
            <button
              type="button"
              disabled={!isMyTurn}
              onClick={() => {
                audioEngine.playCardSnap();
                sync.dispatchGameAction({ type: 'UNO_DRAW', playerId: sync.selfId });
              }}
              style={{
                boxShadow:
                  '2px 2px 0 #24262B, 4px 4px 0 #131416, 0 10px 20px rgba(0,0,0,0.45)',
              }}
              className={`relative flex h-[78px] w-[54px] flex-col items-center justify-center overflow-hidden rounded-[8px] border-[2.5px] border-[#ECEAE4] bg-[#24262B] text-[11px] font-semibold text-[#F4F4F5] transition sm:h-[98px] sm:w-[68px] sm:rounded-[9px] sm:border-[3px] sm:text-xs md:h-[112px] md:w-[78px] md:rounded-[10px] ${
                isMyTurn
                  ? 'cursor-pointer hover:-translate-y-1'
                  : 'cursor-not-allowed opacity-60'
              }`}
            >
              <div className="pointer-events-none absolute inset-1.5 rounded-[5px] border border-white/[0.12]" />
              <span className="relative z-10 tracking-wide">
                {uno.drawStack > 0 ? `+${uno.drawStack}` : 'Draw'}
              </span>
              <span className="relative z-10 mt-1 font-mono text-[11px] text-[#71717A]">
                {uno.deck.length}
              </span>
            </button>

            {/* Active Color Ring & Discard Stack */}
            <div
              className="relative flex items-center justify-center rounded-2xl p-3.5 transition-all"
              style={{
                border: `2px solid ${COLOR_HEX[uno.activeColor]}`,
                backgroundColor: 'rgba(19, 20, 22, 0.45)',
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
                <div className="absolute inset-0 z-30 grid grid-cols-2 grid-rows-2 gap-1.5 rounded-2xl bg-[#131416]/90 p-2 backdrop-blur-sm">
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
                      className="rounded-lg text-[11px] font-semibold capitalize text-[#ECEAE4] transition hover:opacity-90"
                    >
                      {col}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Direction Indicator */}
            <div className="flex flex-col items-center gap-1 text-[#71717A]">
              {uno.direction === 1 ? (
                <RotateCw className="h-5 w-5 text-[#A1A1AA]" strokeWidth={1.5} />
              ) : (
                <RotateCcw className="h-5 w-5 text-[#A1A1AA]" strokeWidth={1.5} />
              )}
              <span className="text-[11px] font-medium">
                {uno.direction === 1 ? 'Clockwise' : 'Counter'}
              </span>
            </div>
          </div>
        )}

        {/* Swap Hands Opponent Picker */}
        {pendingSwapCard && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#131416] px-4 py-2.5">
            <span className="text-[12px] font-medium text-[#A1A1AA]">
              Swap hands with:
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
                  className="rounded-lg bg-[#F4F4F5] px-3 py-1 text-[12px] font-medium text-[#131416] hover:bg-white"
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
              className="rounded-lg bg-[#3D9970] px-4 py-2 text-[13px] font-medium text-[#ECEAE4] transition hover:opacity-90"
            >
              Call UNO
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
              className="flex items-center gap-1.5 rounded-lg bg-[#D9534F] px-4 py-2 text-[13px] font-medium text-[#ECEAE4] transition hover:opacity-90"
            >
              <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
              Catch {sync.roomState.players[uno.unoVulnerableId!]?.name}
            </button>
          )}
        </div>

        {/* Game Over Overlay */}
        {uno.phase === 'gameover' && (
          <div className="my-6 flex flex-col items-center text-center">
            <Trophy className="h-9 w-9 text-[#D49A3A]" strokeWidth={1.5} />
            <h3 className="mt-2 text-xl font-semibold text-[#F4F4F5]">
              {sync.roomState.players[uno.winnerId ?? '']?.name ?? 'Winner'} wins UNO
            </h3>
            <p className="mt-1 text-[12px] text-[#3D9970]">+200 pts awarded</p>
          </div>
        )}

        {/* Latest Log Line */}
        <div className="mt-2 text-[12px] text-[#71717A]">
          {uno.log[uno.log.length - 1]}
        </div>
      </div>

      {/* Local Player's Overlapping Curved Card Fan */}
      {uno.phase === 'playing' && (
        <div className="w-full min-w-0 rounded-xl border border-white/[0.06] bg-[#1B1C20] p-3 sm:p-3.5">
          <div className="mb-1.5 flex items-center justify-between sm:mb-2">
            <span className="text-[13px] font-medium text-[#A1A1AA]">
              Your hand (<span className="font-mono">{myHand.length}</span>)
            </span>
            <span className={`text-[12px] ${isMyTurn ? 'font-medium text-[#F4F4F5]' : 'text-[#71717A]'}`}>
              {isMyTurn ? 'Your turn' : `Waiting for ${activePlayer?.name ?? '...'}`}
            </span>
          </div>
          <div className="flex w-full max-w-full items-end justify-center overflow-x-auto px-2 pb-1 pt-5 sm:px-4 sm:pb-1.5 sm:pt-6">
            {myHand.map((card, idx) => {
              const playable =
                isMyTurn && canPlayCard(card, topDiscard, uno.activeColor, uno.drawStack);
              const mid = (myHand.length - 1) / 2;
              const offset = mid > 0 ? (idx - mid) / mid : 0; // -1 .. +1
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
