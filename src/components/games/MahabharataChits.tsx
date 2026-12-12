'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Hand, Plus, RotateCcw, Trophy } from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import type { MahabharataWarrior } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface MahabharataChitsProps {
  sync: RoomSyncContext;
}

const WARRIORS: MahabharataWarrior[] = ['KRISHNA', 'ARJUNA', 'KARNA', 'BHISHMA', 'ABHIMANYU'];

const WARRIOR_META: Record<
  MahabharataWarrior,
  { color: string; title: string; subtitle: string }
> = {
  KRISHNA: { color: '#E5A93B', title: 'KRISHNA', subtitle: 'Chakra' },
  ARJUNA: { color: '#3B82F6', title: 'ARJUNA', subtitle: 'Gandiva' },
  KARNA: { color: '#EF4444', title: 'KARNA', subtitle: 'Kavacha' },
  BHISHMA: { color: '#22C55E', title: 'BHISHMA', subtitle: 'Crown' },
  ABHIMANYU: { color: '#A855F7', title: 'ABHIMANYU', subtitle: 'Vyuha' },
};

function WarriorEmblem({ warrior, color }: { warrior: MahabharataWarrior; color: string }) {
  if (warrior === 'KRISHNA') {
    // Sudarshana Chakra
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke={color} strokeWidth="2">
        <circle cx="12" cy="12" r="7" />
        <circle cx="12" cy="12" r="2.5" fill={color} />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M5 19l2-2" />
      </svg>
    );
  }
  if (warrior === 'ARJUNA') {
    // Gandiva Bow & Arrow
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke={color} strokeWidth="2">
        <path d="M7 4c6 3 6 13 0 16" />
        <line x1="7" y1="4" x2="7" y2="20" strokeWidth="1.2" />
        <line x1="4" y1="12" x2="20" y2="12" />
        <polyline points="16,9 20,12 16,15" />
      </svg>
    );
  }
  if (warrior === 'KARNA') {
    // Kavacha Sun
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke={color} strokeWidth="2">
        <circle cx="12" cy="12" r="5" fill={color} fillOpacity="0.25" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M4.9 19.1L7 17" />
      </svg>
    );
  }
  if (warrior === 'BHISHMA') {
    // Crown / Shield
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke={color} strokeWidth="2">
        <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z" />
        <path d="M9 12h6M12 9v6" />
      </svg>
    );
  }
  // ABHIMANYU - Chakravyuha spiral
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke={color} strokeWidth="2">
      <circle cx="12" cy="12" r="8" strokeDasharray="36 14" />
      <circle cx="12" cy="12" r="4.5" strokeDasharray="20 8" />
      <circle cx="12" cy="12" r="1.5" fill={color} />
    </svg>
  );
}

function getPlacementPoints(playerCount: number): number[] {
  if (playerCount <= 3) return [1000, 800, 400];
  if (playerCount === 4) return [1000, 800, 600, 200];
  return [1000, 800, 600, 400, 0];
}

function dealChits(
  playerIds: string[],
  chitsPerSet: 4 | 5 | 6
): Record<string, MahabharataWarrior[]> {
  const count = Math.min(5, Math.max(3, playerIds.length));
  const activeWarriors = WARRIORS.slice(0, count);

  for (let attempt = 0; attempt < 6; attempt++) {
    const deck: MahabharataWarrior[] = [];
    activeWarriors.forEach((w) => {
      for (let i = 0; i < chitsPerSet; i++) deck.push(w);
    });
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const hands: Record<string, MahabharataWarrior[]> = {};
    playerIds.forEach((pid, idx) => {
      hands[pid] = deck.slice(idx * chitsPerSet, (idx + 1) * chitsPerSet);
    });
    const allFull = playerIds.every((pid) => hands[pid]?.length === chitsPerSet);
    const someonePreMatched = playerIds.some((pid) => findMatchedWarrior(hands[pid], chitsPerSet) !== null);
    if (allFull && !someonePreMatched) return hands;
  }

  const fallback: Record<string, MahabharataWarrior[]> = {};
  playerIds.forEach((pid, idx) => {
    fallback[pid] = Array.from({ length: chitsPerSet }, (_, k) => activeWarriors[(idx + k) % count]);
  });
  return fallback;
}

function findMatchedWarrior(
  hand: MahabharataWarrior[] | undefined,
  chitsPerSet: number
): MahabharataWarrior | null {
  if (!hand || hand.length < chitsPerSet) return null;
  const counts: Partial<Record<MahabharataWarrior, number>> = {};
  for (const w of hand) {
    counts[w] = (counts[w] ?? 0) + 1;
    if ((counts[w] ?? 0) >= chitsPerSet) return w;
  }
  return null;
}

function pickBotPassIndex(
  hand: MahabharataWarrior[],
  lastReceived?: MahabharataWarrior
): number {
  const counts: Partial<Record<MahabharataWarrior, number>> = {};
  hand.forEach((w) => {
    counts[w] = (counts[w] ?? 0) + 1;
  });
  const warriors = Object.keys(counts) as MahabharataWarrior[];
  const maxCount = Math.max(...warriors.map((w) => counts[w] ?? 1));
  const topTied = warriors.filter((w) => (counts[w] ?? 1) === maxCount);
  const target = topTied[Math.floor(Math.random() * topTied.length)];

  const oddIndices = hand
    .map((w, idx) => (w !== target ? idx : -1))
    .filter((idx) => idx !== -1);

  if (oddIndices.length > 0) {
    const nonEchoIndices = lastReceived
      ? oddIndices.filter((idx) => hand[idx] !== lastReceived)
      : oddIndices;
    const pool = nonEchoIndices.length > 0 ? nonEchoIndices : oddIndices;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return Math.floor(Math.random() * hand.length);
}

export function MahabharataChits({ sync }: MahabharataChitsProps) {
  const maha = sync.roomState.mahabharata;
  const stateRef = useRef(sync.roomState);
  stateRef.current = sync.roomState;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const [selectedChitIdx, setSelectedChitIdx] = useState<number | null>(null);
  const lastReceivedRef = useRef<Record<string, MahabharataWarrior>>({});

  const activePlayers = useMemo(() => sync.playerList.slice(0, 5), [sync.playerList]);
  const chitsPerSet: 4 | 5 | 6 = maha.chitsPerSet ?? 4;
  const hasEnoughPlayers = activePlayers.length >= 4;
  const hasHandsDealt =
    Object.keys(maha.hands).length >= activePlayers.length &&
    activePlayers.length >= 3 &&
    activePlayers.every((p) => (maha.hands[p.id]?.length ?? 0) > 0);

  const passEligiblePlayers = useMemo(() => {
    const withChits = activePlayers.filter((p) => (maha.hands[p.id]?.length ?? 0) > 0);
    return withChits.length > 0 ? withChits : activePlayers;
  }, [activePlayers, maha.hands]);

  const activePasser =
    passEligiblePlayers[maha.turnIndex % Math.max(1, passEligiblePlayers.length)];
  const activePasserId = activePasser?.id;
  const isMyPassTurn = maha.phase === 'passing' && activePasserId === sync.selfId;

  const myHand = useMemo(
    () => maha.hands[sync.selfId] ?? [],
    [maha.hands, sync.selfId]
  );
  const myMatch = findMatchedWarrior(myHand, chitsPerSet);
  const iHaveSlammed = maha.slamOrder.includes(sync.selfId);

  const myCounts = useMemo(() => {
    const map: Partial<Record<MahabharataWarrior, number>> = {};
    myHand.forEach((w) => {
      map[w] = (map[w] ?? 0) + 1;
    });
    return map;
  }, [myHand]);

  // Clear selection when turn changes
  useEffect(() => {
    setSelectedChitIdx(null);
  }, [maha.turnIndex, maha.phase, maha.round, chitsPerSet]);

  // Auto-fill up to 4 participants with AI Bots so 1-3P rooms never deadlock
  useEffect(() => {
    if (!sync.isHost) return;
    if (sync.playerList.length >= 4) return;
    const missing = 4 - sync.playerList.length;
    for (let i = 0; i < missing; i++) {
      sync.addBot();
    }
  }, [sync.isHost, sync.playerList.length, sync]);

  // Auto-deal chits on Host once >= 4 participants are present (or re-deal on any roster mismatch before slam)
  useEffect(() => {
    if (!sync.isHost || !hasEnoughPlayers) return;
    const handKeys = Object.keys(maha.hands);
    const rosterMismatch =
      handKeys.length !== activePlayers.length ||
      activePlayers.some((p) => !maha.hands[p.id] || maha.hands[p.id].length === 0) ||
      handKeys.some((id) => !activePlayers.some((p) => p.id === id));
    if (!rosterMismatch) return;
    if (maha.phase === 'passing' && maha.slamOrder.length > 0) return;

    const ids = activePlayers.map((p) => p.id);
    const hands = dealChits(ids, chitsPerSet);
    sync.dispatchGameAction({
      type: 'MAHA_SYNC',
      mahabharata: {
        ...maha,
        phase: 'passing',
        hands,
        turnIndex: 0,
        slamOrder: [],
        matchedPlayerId: undefined,
        matchedWarrior: undefined,
        roundPoints: {},
        log: [`Round ${maha.round}: ${chitsPerSet} chits/set dealt to ${ids.length} players. Pass chits clockwise!`],
      },
    });
  }, [sync.isHost, hasEnoughPlayers, hasHandsDealt, activePlayers, chitsPerSet, maha, sync]);

  // AI Bot Passing & Match Slamming (Phase 1)
  useEffect(() => {
    if (!sync.isHost || !hasHandsDealt || maha.phase !== 'passing') return;

    // 1. Check if any AI bot already has chitsPerSet matching chits -> Slam after 650ms!
    const botWithMatch = activePlayers.find(
      (p) => p.isBot && findMatchedWarrior(maha.hands[p.id], chitsPerSet) !== null
    );
    if (botWithMatch) {
      const slamTimer = setTimeout(() => {
        syncRef.current.dispatchGameAction({
          type: 'MAHA_SLAM',
          playerId: botWithMatch.id,
        });
      }, 650);
      return () => clearTimeout(slamTimer);
    }

    // 2. Otherwise if active passer is an AI bot, pass lowest-frequency chit clockwise after 650ms
    if (activePasser?.isBot && activePasserId) {
      const passTimer = setTimeout(() => {
        const curHand = stateRef.current.mahabharata.hands[activePasserId] ?? [];
        if (curHand.length === 0) return;
        const idx = pickBotPassIndex(curHand, lastReceivedRef.current[activePasserId]);
        syncRef.current.dispatchGameAction({
          type: 'MAHA_PASS',
          playerId: activePasserId,
          chitIndex: idx,
        });
      }, 650);
      return () => clearTimeout(passTimer);
    }
  }, [
    sync.isHost,
    hasHandsDealt,
    maha.phase,
    maha.turnIndex,
    maha.hands,
    chitsPerSet,
    activePlayers,
    activePasser,
    activePasserId,
  ]);

  // AI Bot Staggered Reflex Slam & 4s AFK Auto-Close (Phase 2: 'slamming')
  useEffect(() => {
    if (!sync.isHost || maha.phase !== 'slamming') return;

    const remainingBots = activePlayers.filter(
      (p) => p.isBot && !maha.slamOrder.includes(p.id)
    );
    const timers: ReturnType<typeof setTimeout>[] = [];

    remainingBots.forEach((bot) => {
      const delay = 550 + Math.floor(Math.random() * 800);
      const t = setTimeout(() => {
        syncRef.current.dispatchGameAction({
          type: 'MAHA_SLAM',
          playerId: bot.id,
        });
      }, delay);
      timers.push(t);
    });

    // 4-second auto-close safety for any AFK human players
    const afkTimer = setTimeout(() => {
      const curState = stateRef.current;
      const curMaha = curState.mahabharata;
      if (curMaha.phase !== 'slamming') return;
      const players = Object.values(curState.players)
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .slice(0, 5);
      const missing = players.filter((p) => !curMaha.slamOrder.includes(p.id));
      missing.forEach((p) => {
        syncRef.current.dispatchGameAction({
          type: 'MAHA_SLAM',
          playerId: p.id,
        });
      });
    }, 4000);
    timers.push(afkTimer);

    return () => timers.forEach(clearTimeout);
  }, [sync.isHost, maha.phase, maha.round, activePlayers, maha.slamOrder]);

  // Host-Authoritative Engine
  useEffect(() => {
    if (!sync.isHost) return;
    const unsub = sync.subscribeGameAction((action) => {
      const s = stateRef.current;
      const cur = s.mahabharata;
      const players = Object.values(s.players)
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .slice(0, 5);
      if (players.length < 3) return;

      if (action.type === 'MAHA_SET_CHITS') {
        const ids = players.map((p) => p.id);
        const hands = dealChits(ids, action.chitsPerSet);
        sync.dispatchGameAction({
          type: 'MAHA_SYNC',
          mahabharata: {
            ...cur,
            phase: 'passing',
            chitsPerSet: action.chitsPerSet,
            hands,
            turnIndex: 0,
            lastPassedTo: undefined,
            matchedPlayerId: undefined,
            matchedWarrior: undefined,
            slamOrder: [],
            roundPoints: {},
            log: [`Set size changed to ${action.chitsPerSet} chits. Re-dealt Round ${cur.round}.`],
          },
        });
        return;
      }

      if (action.type === 'MAHA_NEXT_ROUND') {
        const resetMatch = cur.round >= cur.maxRounds;
        const nextRound = resetMatch ? 1 : cur.round + 1;
        const ids = players.map((p) => p.id);
        const hands = dealChits(ids, cur.chitsPerSet);
        sync.dispatchGameAction({
          type: 'MAHA_SYNC',
          mahabharata: {
            phase: 'passing',
            round: nextRound,
            maxRounds: 5,
            chitsPerSet: cur.chitsPerSet,
            hands,
            turnIndex: 0,
            slamOrder: [],
            roundPoints: {},
            totalScores: resetMatch ? {} : cur.totalScores,
            log: [`Round ${nextRound}: ${cur.chitsPerSet} chits/set dealt.`],
          },
        });
        return;
      }

      if (action.type === 'MAHA_PASS') {
        if (cur.phase !== 'passing') return;
        const eligible = players.filter((p) => (cur.hands[p.id]?.length ?? 0) > 0);
        if (eligible.length < 3) return;
        const expected = eligible[cur.turnIndex % eligible.length];
        if (!expected || expected.id !== action.playerId) return;

        const senderHand = [...(cur.hands[action.playerId] ?? [])];
        if (action.chitIndex < 0 || action.chitIndex >= senderHand.length) return;
        const [passedChit] = senderHand.splice(action.chitIndex, 1);

        const nextIdx = (cur.turnIndex + 1) % eligible.length;
        const receiver = eligible[nextIdx];
        lastReceivedRef.current[receiver.id] = passedChit;
        const receiverHand = [...(cur.hands[receiver.id] ?? []), passedChit];

        const nextHands = {
          ...cur.hands,
          [action.playerId]: senderHand,
          [receiver.id]: receiverHand,
        };

        sync.dispatchGameAction({
          type: 'MAHA_SYNC',
          mahabharata: {
            ...cur,
            hands: nextHands,
            turnIndex: nextIdx,
            lastPassedTo: receiver.id,
            log: [...cur.log.slice(-8), `${expected.name} passed a chit to ${receiver.name}.`],
          },
        });
        return;
      }

      if (action.type === 'MAHA_SLAM') {
        if (cur.phase !== 'passing' && cur.phase !== 'slamming') return;
        if (cur.slamOrder.includes(action.playerId)) return;

        const pName = s.players[action.playerId]?.name ?? 'Player';
        const isFirst = cur.slamOrder.length === 0;
        let matchedWarrior = cur.matchedWarrior;
        let matchedPlayerId = cur.matchedPlayerId;

        if (isFirst) {
          const found = findMatchedWarrior(cur.hands[action.playerId], cur.chitsPerSet);
          if (!found) return; // First slam requires a valid N-of-a-kind match
          matchedWarrior = found;
          matchedPlayerId = action.playerId;
        }

        const nextSlamOrder = [...cur.slamOrder, action.playerId];
        const allSlammed = nextSlamOrder.length >= players.length;

        if (!allSlammed) {
          sync.dispatchGameAction({
            type: 'MAHA_SYNC',
            mahabharata: {
              ...cur,
              phase: 'slamming',
              matchedPlayerId,
              matchedWarrior,
              slamOrder: nextSlamOrder,
              log: [
                ...cur.log.slice(-8),
                isFirst
                  ? `SET SLAMMED! ${pName} matched ${cur.chitsPerSet}× ${matchedWarrior}!`
                  : `${pName} slammed #${nextSlamOrder.length}!`,
              ],
            },
          });
          return;
        }

        // All players slammed -> compute placement points
        const ptsTable = getPlacementPoints(players.length);
        const roundPoints: Record<string, number> = {};
        const nextTotals = { ...cur.totalScores };

        nextSlamOrder.forEach((pid, rank) => {
          const pts = ptsTable[rank] ?? 0;
          roundPoints[pid] = pts;
          nextTotals[pid] = (nextTotals[pid] ?? 0) + pts;
        });

        const isMatchOver = cur.round >= cur.maxRounds;
        const nextPlayers = { ...s.players };
        if (isMatchOver) {
          const leader = [...players].sort(
            (a, b) => (nextTotals[b.id] ?? 0) - (nextTotals[a.id] ?? 0)
          )[0];
          if (leader && nextPlayers[leader.id]) {
            nextPlayers[leader.id] = {
              ...nextPlayers[leader.id],
              score: nextPlayers[leader.id].score + 150,
            };
          }
        }

        sync.dispatchGameAction({
          type: 'MAHA_SYNC',
          mahabharata: {
            ...cur,
            phase: isMatchOver ? 'gameover' : 'roundover',
            matchedPlayerId,
            matchedWarrior,
            slamOrder: nextSlamOrder,
            roundPoints,
            totalScores: nextTotals,
            log: [
              ...cur.log.slice(-8),
              `Round ${cur.round} complete! 1st: ${s.players[nextSlamOrder[0]]?.name ?? 'Player'}.`,
            ],
          },
          players: isMatchOver ? nextPlayers : undefined,
        });
      }
    });
    return unsub;
  }, [sync]);

  const fillBotsToFour = () => {
    const needed = Math.max(0, 4 - sync.playerList.length);
    for (let i = 0; i < needed; i++) sync.addBot();
  };

  const handlePass = () => {
    if (!isMyPassTurn || selectedChitIdx === null) return;
    audioEngine.playCardSnap();
    sync.dispatchGameAction({
      type: 'MAHA_PASS',
      playerId: sync.selfId,
      chitIndex: selectedChitIdx,
    });
    setSelectedChitIdx(null);
  };

  const handleSlam = () => {
    if (iHaveSlammed) return;
    if (maha.phase === 'passing' && !myMatch) return;
    audioEngine.playSmash(0.8);
    sync.dispatchGameAction({
      type: 'MAHA_SLAM',
      playerId: sync.selfId,
    });
  };

  const sortedStandings = [...activePlayers].sort(
    (a, b) => (maha.totalScores[b.id] ?? 0) - (maha.totalScores[a.id] ?? 0)
  );

  const handColsClass =
    myHand.length <= 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : myHand.length === 5
      ? 'grid-cols-3 sm:grid-cols-5'
      : 'grid-cols-3 sm:grid-cols-6';

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center gap-3 lg:flex-row lg:items-start lg:gap-5">
      {/* Left: Arena + Hand */}
      <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex min-h-6 flex-wrap items-center justify-between gap-2 px-2.5 py-1">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              MAHABHARATA_CHITS // R{maha.round}/{maha.maxRounds}
            </span>

            {/* Configurable Chits Per Set (4 | 5 | 6) */}
            <div className="flex items-center gap-1.5">
              <span className="font-pixel text-[8px] uppercase text-[#9BB7D4]">
                CHITS/SET:
              </span>
              {([4, 5, 6] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  disabled={!sync.isHost}
                  onClick={() => {
                    audioEngine.playUiPop(540);
                    sync.dispatchGameAction({ type: 'MAHA_SET_CHITS', chitsPerSet: cnt });
                  }}
                  className={`px-1.5 py-0.5 font-pixel text-[9px] ${
                    chitsPerSet === cnt
                      ? 'retro-btn-amber font-bold'
                      : 'retro-btn text-[#C2C7D0] disabled:opacity-60'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>

          <div className="p-2.5 sm:p-3">
            {!hasEnoughPlayers ? (
              <div className="retro-well flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="font-pixel text-xs uppercase text-[#E5A93B]">
                  MINIMUM 3 PLAYERS REQUIRED ({sync.playerList.length}/3)
                </p>
                <p className="text-xs text-[#9DA5B4]">
                  Fill seats with AI bots or invite friends to start passing chits.
                </p>
                {sync.isHost && (
                  <button
                    type="button"
                    onClick={fillBotsToFour}
                    className="retro-btn-amber flex items-center gap-1.5 px-4 py-2 font-pixel text-[10px] uppercase"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    FILL SEATS TO 4P
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Backlit LCD Status Strip */}
                <div className="retro-lcd mb-2.5 flex items-center justify-between px-2.5 py-1.5 text-[11px]">
                  <span className="truncate font-pixel text-[10px] uppercase">
                    ►{' '}
                    {maha.phase === 'slamming'
                      ? '⚠ SET SLAMMED! TAP CENTER PILE NOW!'
                      : maha.phase === 'passing'
                      ? isMyPassTurn
                        ? 'YOUR TURN — SELECT A CHIT & PASS CLOCKWISE'
                        : `${(activePasser?.name ?? '...').toUpperCase()} PASSING...`
                      : `ROUND ${maha.round} COMPLETE`}
                  </span>
                </div>

                {/* Center Arena */}
                <div className="retro-well flex flex-col items-center justify-center gap-3 p-3 sm:p-4">
                  {/* Players Ring Status */}
                  <div className="flex w-full flex-wrap items-center justify-center gap-1.5">
                    {activePlayers.map((p) => {
                      const isPasser = maha.phase === 'passing' && p.id === activePasserId;
                      const received = maha.lastPassedTo === p.id && maha.phase === 'passing';
                      const slamPos = maha.slamOrder.indexOf(p.id);
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center gap-1.5 px-2 py-1 text-[11px] ${
                            isPasser
                              ? 'retro-lcd'
                              : received
                              ? 'border border-[#E5A93B] bg-[#2D2817] text-[#E5A93B]'
                              : 'retro-panel text-[#C2C7D0]'
                          }`}
                        >
                          <span className="font-semibold">{p.name}</span>
                          <span className="font-mono text-[10px] opacity-80">
                            ({(maha.hands[p.id] ?? []).length})
                          </span>
                          {slamPos !== -1 && (
                            <span className="bg-[#1B261E] px-1 font-pixel text-[8px] text-[#8CE070]">
                              #{slamPos + 1}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Center Slam Target / Round Summary */}
                  {maha.phase === 'passing' && myMatch && !iHaveSlammed && (
                    <button
                      type="button"
                      onClick={handleSlam}
                      className="retro-btn-amber flex min-h-[52px] w-full max-w-sm animate-pulse items-center justify-center gap-2 px-5 py-3 font-pixel text-xs font-bold uppercase"
                    >
                      <Hand className="h-4 w-4" />
                      SLAM TO CENTER! ({chitsPerSet}/{chitsPerSet} {myMatch})
                    </button>
                  )}

                  {maha.phase === 'slamming' && !iHaveSlammed && (
                    <button
                      type="button"
                      onClick={handleSlam}
                      className="retro-btn-amber flex min-h-[60px] w-full max-w-sm items-center justify-center gap-2 px-5 py-3 font-pixel text-xs font-bold uppercase"
                    >
                      <Hand className="h-5 w-5" />
                      DROP CHITS IN CENTER!
                    </button>
                  )}

                  {maha.phase === 'slamming' && iHaveSlammed && (
                    <div className="retro-lcd px-4 py-2 font-pixel text-[10px] uppercase">
                      LOCKED IN AT #{maha.slamOrder.indexOf(sync.selfId) + 1} — WAITING FOR OTHERS...
                    </div>
                  )}

                  {(maha.phase === 'roundover' || maha.phase === 'gameover') && (
                    <div className="w-full space-y-2 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Trophy className="h-5 w-5 text-[#E5A93B]" />
                        <span className="font-pixel text-xs uppercase text-[#8CE070]">
                          {sync.roomState.players[maha.matchedPlayerId ?? '']?.name ?? 'Winner'} MATCHED{' '}
                          {chitsPerSet}× {maha.matchedWarrior}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {maha.slamOrder.map((pid, idx) => (
                          <span
                            key={pid}
                            className="retro-panel px-2 py-1 font-mono text-[11px]"
                          >
                            #{idx + 1} {sync.roomState.players[pid]?.name ?? 'Player'}:{' '}
                            <strong className="text-[#E5A93B]">
                              +{maha.roundPoints[pid] ?? 0}
                            </strong>
                          </span>
                        ))}
                      </div>
                      {sync.isHost && (
                        <button
                          type="button"
                          onClick={() => sync.dispatchGameAction({ type: 'MAHA_NEXT_ROUND' })}
                          className="retro-btn-amber mt-1 inline-flex items-center gap-1.5 px-4 py-2 font-pixel text-[10px] uppercase"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {maha.phase === 'gameover' ? 'NEW 5-ROUND MATCH' : 'NEXT ROUND'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Bottom Player Hand Tray */}
        {hasEnoughPlayers && myHand.length > 0 && (
          <div className="retro-panel overflow-hidden">
            <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
              <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
                YOUR_CHITS ({myHand.length})
              </span>
              {isMyPassTurn && (
                <button
                  type="button"
                  disabled={selectedChitIdx === null}
                  onClick={handlePass}
                  className={`flex items-center gap-1 px-2 py-0.5 font-pixel text-[9px] uppercase ${
                    selectedChitIdx !== null
                      ? 'retro-btn-amber font-bold'
                      : 'retro-btn opacity-50'
                  }`}
                >
                  <span>PASS CHIT</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className={`grid gap-2 p-2.5 ${handColsClass}`}>
              {myHand.map((warrior, idx) => {
                const meta = WARRIOR_META[warrior];
                const isSelected = selectedChitIdx === idx;
                const count = myCounts[warrior] ?? 1;

                return (
                  <button
                    key={`${warrior}-${idx}`}
                    type="button"
                    disabled={!isMyPassTurn}
                    onClick={() => {
                      if (!isMyPassTurn) return;
                      audioEngine.playUiPop(540);
                      setSelectedChitIdx((prev) => (prev === idx ? null : idx));
                    }}
                    className={`flex flex-col items-center justify-between border-2 p-2 text-center transition ${
                      isSelected
                        ? ' -translate-y-1 border-[#E5A93B] bg-[#FFF8E7] text-[#14120E]'
                        : 'border-[#101216] bg-[#ECE8DD] text-[#14120E]'
                    } ${isMyPassTurn ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <div className="flex w-full items-center justify-between border-b border-[#101216]/20 pb-1">
                      <span
                        className="font-pixel text-[8px] font-bold"
                        style={{ color: meta.color }}
                      >
                        {count}/{chitsPerSet}
                      </span>
                      <span className="font-mono text-[8px] text-[#525866]">
                        {meta.subtitle}
                      </span>
                    </div>
                    <div className="my-2">
                      <WarriorEmblem warrior={warrior} color={meta.color} />
                    </div>
                    <span className="font-pixel text-[8px] font-bold tracking-tight">
                      {meta.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right: 5-Round Cumulative Leaderboard */}
      <div className="flex w-full shrink-0 flex-col gap-3 lg:w-[260px]">
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              WARRIOR_STANDINGS
            </span>
            <span className="font-pixel text-[9px] text-[#E5A93B]">
              R{maha.round}/{maha.maxRounds}
            </span>
          </div>
          <div className="space-y-1.5 p-2.5">
            {sortedStandings.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center justify-between px-2.5 py-1.5 ${
                  idx === 0 ? 'retro-lcd' : 'retro-well'
                }`}
              >
                <span className="truncate text-xs font-semibold">
                  {idx + 1}. {p.name}
                </span>
                <span className="ml-2 font-pixel text-xs font-bold">
                  {maha.totalScores[p.id] ?? 0}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
