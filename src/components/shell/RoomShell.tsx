'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  HelpCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import { GAME_CATALOG, GAME_QUICK_RULES, getGameById, type GameCatalogEntry } from '@/config/games';
import { generateRoomCode } from '@/lib/webrtc';
import { audioEngine } from '@/lib/audio';
import {
  TURN_DURATION_SECONDS,
  computeRemainingTurnSeconds,
  getActiveTurnIndex,
} from '@/lib/roomHud';
import { EmojiBurst } from './EmojiBurst';
import { Avatar } from './Avatar';
import { GameLibraryModal } from './GameLibraryModal';
const CartridgeLoading = () => (
  <div className="retro-lcd mx-auto my-8 max-w-md px-4 py-3 text-center font-pixel text-[10px] uppercase text-[#8CE070]">
    LOADING CARTRIDGE...
  </div>
);

const SnakesLadders = dynamic(
  () => import('@/components/games/SnakesLadders').then((m) => m.SnakesLadders),
  { ssr: false, loading: CartridgeLoading }
);
const LudoBlitz = dynamic(
  () => import('@/components/games/LudoBlitz').then((m) => m.LudoBlitz),
  { ssr: false, loading: CartridgeLoading }
);
const UnoBlitz = dynamic(
  () => import('@/components/games/UnoBlitz').then((m) => m.UnoBlitz),
  { ssr: false, loading: CartridgeLoading }
);
const DotsBoxes = dynamic(
  () => import('@/components/games/DotsBoxes').then((m) => m.DotsBoxes),
  { ssr: false, loading: CartridgeLoading }
);
const ConnectFourSprint = dynamic(
  () => import('@/components/games/ConnectFourSprint').then((m) => m.ConnectFourSprint),
  { ssr: false, loading: CartridgeLoading }
);
const NotebookBingo = dynamic(
  () => import('@/components/games/NotebookBingo').then((m) => m.NotebookBingo),
  { ssr: false, loading: CartridgeLoading }
);
const SosGame = dynamic(
  () => import('@/components/games/SosGame').then((m) => m.SosGame),
  { ssr: false, loading: CartridgeLoading }
);
const DonkeyCards = dynamic(
  () => import('@/components/games/DonkeyCards').then((m) => m.DonkeyCards),
  { ssr: false, loading: CartridgeLoading }
);
const MahabharataChits = dynamic(
  () => import('@/components/games/MahabharataChits').then((m) => m.MahabharataChits),
  { ssr: false, loading: CartridgeLoading }
);

interface RoomShellProps {
  sync: RoomSyncContext;
}

const QUICK_REACTIONS = ['NICE', 'UNLUCKY', 'WAIT', 'GG'];

export function RoomShell({ sync }: RoomShellProps) {
  const router = useRouter();
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [hasUnread, setHasUnread] = useState(false);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState(30);
  const [playerBadges, setPlayerBadges] = useState<Record<string, { label: string; id: string }>>({});
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const prevMsgCountRef = useRef<number>(sync.messages.length);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    if (sync.messages.length > prevMsgCountRef.current && !drawerOpen) {
      setHasUnread(true);
    }
    prevMsgCountRef.current = sync.messages.length;
  }, [sync.messages, drawerOpen]);

  useEffect(() => {
    sync.reactions.forEach((r) => {
      if (seenReactionIdsRef.current.has(r.id)) return;
      seenReactionIdsRef.current.add(r.id);
      setPlayerBadges((prev) => ({
        ...prev,
        [r.senderId]: { label: r.emoji, id: r.id },
      }));
      setTimeout(() => {
        setPlayerBadges((prev) => {
          if (prev[r.senderId]?.id !== r.id) return prev;
          const next = { ...prev };
          delete next[r.senderId];
          return next;
        });
      }, 2400);
    });
  }, [sync.reactions]);

  const copyCode = async () => {
    const inviteUrl = `${window.location.origin}/room/${sync.roomCode}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `Join CtrlAltChill Room ${sync.roomCode}`,
          text: `Join my tabletop room (${sync.roomCode}) on CtrlAltChill!`,
          url: inviteUrl,
        });
        audioEngine.playUiPop(660);
        return;
      }
    } catch {
      // User cancelled share or share unavailable — fall back to clipboard
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      audioEngine.playUiPop(660);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
    }
  };

  const handleCreateNewRoom = () => {
    const newCode = generateRoomCode();
    try {
      sessionStorage.setItem(`isRoomCreator:${newCode}`, 'true');
      localStorage.setItem('unwind_host_room', newCode);
    } catch {
      // Ignore storage errors
    }
    audioEngine.playCombo();
    router.push(`/room/${newCode}?host=1`);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioEngine.setMuted(next);
    if (!next) audioEngine.playUiPop(580);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sync.sendChat(chatInput);
    setChatInput('');
  };

  const activeTurnIdx = getActiveTurnIndex(sync.roomState);
  const activeTurnId =
    sync.roomState.activeGame === 'donkey'
      ? sync.roomState.donkey.phase === 'playing' && sync.roomState.donkey.turnOrder.length > 0
        ? sync.roomState.donkey.turnOrder[
            sync.roomState.donkey.turnIndex % sync.roomState.donkey.turnOrder.length
          ]
        : undefined
      : activeTurnIdx >= 0
      ? sync.playerList[activeTurnIdx % Math.max(1, sync.playerList.length)]?.id
      : undefined;

  const activeCartridge = getGameById(sync.roomState.activeGame);
  const activeCartIdx = GAME_CATALOG.findIndex((g) => g.id === activeCartridge.id);
  const activeTurnPlayer = sync.playerList.find((p) => p.id === activeTurnId);
  const localPlayer = sync.playerList.find((p) => p.id === sync.selfId);
  const isLocalReady = Boolean(localPlayer?.ready);

  // Synced 30s Active Turn Countdown Indicator anchored to roomState.turnStartedAt
  useEffect(() => {
    const update = () => {
      setTurnSecondsLeft(computeRemainingTurnSeconds(sync.roomState.turnStartedAt));
    };
    update();
    if (!activeTurnId) return;
    const iv = setInterval(update, 500);
    return () => clearInterval(iv);
  }, [activeTurnId, sync.roomState.turnStartedAt]);

  const { isHost, toggleReady, dispatchGameAction } = sync;

  // Keyboard shortcuts: Alt+G (Game Library), Alt+R (Ready), Alt+[ / Alt+] (Host switch)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement) {
        const tag = e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) {
          return;
        }
      }
      if (!e.altKey || e.ctrlKey || e.metaKey) return;

      if (e.code === 'KeyG') {
        e.preventDefault();
        setLibraryOpen((o) => !o);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        toggleReady();
      } else if (e.code === 'BracketLeft' && isHost) {
        e.preventDefault();
        const prevIdx = (activeCartIdx - 1 + GAME_CATALOG.length) % GAME_CATALOG.length;
        dispatchGameAction({ type: 'SWITCH_GAME', game: GAME_CATALOG[prevIdx].id });
      } else if (e.code === 'BracketRight' && isHost) {
        e.preventDefault();
        const nextIdx = (activeCartIdx + 1) % GAME_CATALOG.length;
        dispatchGameAction({ type: 'SWITCH_GAME', game: GAME_CATALOG[nextIdx].id });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCartIdx, isHost, toggleReady, dispatchGameAction]);

  const stepCartridge = (dir: -1 | 1) => {
    if (!sync.isHost) return;
    const nextIdx = (activeCartIdx + dir + GAME_CATALOG.length) % GAME_CATALOG.length;
    audioEngine.playUiPop(540);
    sync.dispatchGameAction({ type: 'SWITCH_GAME', game: GAME_CATALOG[nextIdx].id });
  };

  const handleRequestGame = (entry: GameCatalogEntry) => {
    sync.sendChat(`[REQUEST] Can we switch to ${entry.title} (${entry.code})?`);
  };

  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col overflow-x-hidden text-[#E6E8EC] lg:h-dvh lg:overflow-hidden">
      <EmojiBurst reactions={sync.reactions} />

      {/* Single-Row Y2K Hardware Console Header */}
      <header className="sticky top-0 z-30 flex h-[48px] flex-nowrap items-center justify-between gap-1.5 border-b-2 border-[#101216] bg-[#262930] px-2 sm:h-[52px] sm:gap-2.5 sm:px-4">
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span className="font-pixel text-[10px] font-bold tracking-wider text-[#E6E8EC] sm:hidden">
            C+A+C
          </span>
          <span className="hidden font-pixel text-[11px] font-bold tracking-wider text-[#E6E8EC] sm:inline md:text-[12px]">
            CTRL+ALT+CHILL
          </span>
          <span
            className={`h-2 w-2 shrink-0 border border-[#0A0C0B] sm:h-2.5 sm:w-2.5 ${
              sync.isHost
                ? sync.signalingStatus === 'ready'
                  ? 'bg-[#8CE070]'
                  : sync.signalingStatus === 'offline'
                  ? 'bg-[#E85656]'
                  : 'bg-[#E5A93B]'
                : sync.connectionStatus === 'connected'
                ? 'bg-[#8CE070]'
                : sync.connectionStatus === 'offline'
                ? 'bg-[#E85656]'
                : 'bg-[#E5A93B]'
            }`}
            title={
              sync.isHost
                ? sync.signalingStatus === 'ready'
                  ? '● ONLINE'
                  : sync.signalingStatus === 'offline'
                  ? '● OFFLINE'
                  : '● SYNCING...'
                : sync.connectionStatus === 'connected'
                ? `Connected (${sync.playerList.length}/5 players)`
                : sync.connectionStatus === 'offline'
                ? 'Room not found or host offline'
                : `Connecting to Room [${sync.roomCode}]...`
            }
          />
          {sync.isHost && (
            <span
              className={`hidden font-mono text-[10px] font-semibold md:inline ${
                sync.signalingStatus === 'ready'
                  ? 'text-[#8CE070]'
                  : sync.signalingStatus === 'offline'
                  ? 'text-[#E85656]'
                  : 'text-[#E5A93B]'
              }`}
            >
              {sync.signalingStatus === 'ready'
                ? '● ONLINE'
                : sync.signalingStatus === 'offline'
                ? '● OFFLINE'
                : '● SYNCING...'}
            </span>
          )}
        </div>

        {/* Center: Compact Hardware Cartridge Slot */}
        <div className="flex min-w-0 items-center gap-1">
          {sync.isHost && (
            <button
              type="button"
              onClick={() => stepCartridge(-1)}
              className="retro-btn flex h-7 w-6 shrink-0 items-center justify-center text-[#C2C7D0] sm:h-8 sm:w-7"
              title="Previous cartridge"
              aria-label="Previous cartridge"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          )}

          <div className="flex min-w-0 items-center gap-1.5 border-b-2 border-l-2 border-r-2 border-t-2 border-b-[#101216] border-l-[#3E434F] border-r-[#101216] border-t-[#3E434F] bg-[#1E2128] px-1.5 py-0.5 sm:gap-2 sm:px-2 sm:py-1">
            <span
              className="hidden border border-[#101216] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#101216] md:inline"
              style={{ backgroundColor: activeCartridge.accentHex }}
            >
              {activeCartridge.code}
            </span>
            <span className="truncate font-pixel text-[9px] font-bold uppercase text-[#E6E8EC] sm:hidden">
              {activeCartridge.shortTitle}
            </span>
            <span className="hidden truncate font-pixel text-[10px] font-bold uppercase text-[#E6E8EC] sm:inline">
              {activeCartridge.title}
            </span>
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiPop(560);
                setLibraryOpen(true);
              }}
              className="retro-btn-amber flex shrink-0 items-center gap-0.5 px-1.5 py-0.5 font-pixel text-[8px] font-bold uppercase sm:px-2 sm:text-[9px]"
            >
              <span className="sm:hidden">GAME</span>
              <span className="hidden sm:inline">SWITCH GAME</span>
              <ChevronDown className="h-3 w-3" />
            </button>
          </div>

          {sync.isHost && (
            <button
              type="button"
              onClick={() => stepCartridge(1)}
              className="retro-btn flex h-7 w-6 shrink-0 items-center justify-center text-[#C2C7D0] sm:h-8 sm:w-7"
              title="Next cartridge"
              aria-label="Next cartridge"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Room Code & Hardware Toggles */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            onClick={copyCode}
            className="retro-btn flex h-7 items-center gap-1 px-1.5 font-mono text-[11px] font-semibold text-[#E6E8EC] sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-xs"
            title="Share or copy room invite link"
          >
            <span>{sync.roomCode}</span>
            {copied ? (
              <span className="flex items-center gap-0.5 font-pixel text-[8px] text-[#8CE070]">
                <Check className="h-3 w-3" />
                <span className="hidden sm:inline">COPIED!</span>
              </span>
            ) : (
              <Copy className="h-3 w-3 text-[#9DA5B4] sm:h-3.5 sm:w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              audioEngine.playUiPop(560);
              setRulesOpen((o) => !o);
            }}
            className={`flex h-7 w-7 items-center justify-center sm:h-8 sm:w-8 ${
              rulesOpen ? 'retro-btn-active text-[#E5A93B]' : 'retro-btn text-[#C2C7D0]'
            }`}
            title="Quick Rules"
            aria-label="Toggle quick rules"
          >
            <HelpCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>

          <button
            onClick={toggleMute}
            className="retro-btn flex h-7 w-7 items-center justify-center text-[#C2C7D0] sm:h-8 sm:w-8"
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!exitConfirm) {
                setExitConfirm(true);
                audioEngine.playUiPop(500);
                setTimeout(() => setExitConfirm(false), 3000);
              } else {
                audioEngine.playUiPop(380);
                void sync.leaveRoom();
              }
            }}
            className={`flex h-7 items-center px-1.5 font-pixel text-[8px] uppercase sm:h-8 sm:px-2 sm:text-[9px] ${
              exitConfirm
                ? 'retro-btn-amber font-bold text-[#14120E]'
                : 'retro-btn text-[#E85656]'
            }`}
            title="Leave room"
          >
            {exitConfirm ? 'CONFIRM?' : 'EXIT'}
          </button>

          <button
            onClick={() => {
              setDrawerOpen((o) => {
                const next = !o;
                if (next) setHasUnread(false);
                return next;
              });
            }}
            className="retro-btn relative flex h-7 w-7 items-center justify-center text-[#C2C7D0] sm:h-8 sm:w-8 lg:hidden"
            aria-label="Toggle chat"
          >
            <MessageSquare className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            {hasUnread && !drawerOpen && (
              <span className="absolute right-0.5 top-0.5 h-2 w-2 bg-[#E5A93B]" />
            )}
          </button>
        </div>
      </header>

      <GameLibraryModal
        open={libraryOpen}
        activeGame={sync.roomState.activeGame}
        isHost={sync.isHost}
        onClose={() => setLibraryOpen(false)}
        onSelectGame={(game) => sync.dispatchGameAction({ type: 'SWITCH_GAME', game })}
        onRequestGame={handleRequestGame}
      />

      {/* Main Chiseled Hardware Workspace */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Left Panel: ACTIVE PLAYERS */}
        <aside className="flex shrink-0 flex-row items-center gap-2 overflow-x-auto border-b-2 border-[#101216] bg-[#262930] px-2.5 py-1.5 lg:w-[228px] lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-y-auto lg:border-b-0 lg:border-r-2 lg:p-0">
          {/* 24px Classic Title Bar (Desktop) */}
          <div className="retro-titlebar hidden h-6 items-center justify-between px-2.5 lg:flex">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              ACTIVE PLAYERS ({sync.playerList.length}/5)
            </span>
            <span
              className={`font-pixel text-[9px] ${
                sync.connectionStatus === 'connected'
                  ? 'text-[#8CE070]'
                  : sync.connectionStatus === 'offline'
                  ? 'text-[#E85656]'
                  : 'text-[#E5A93B]'
              }`}
            >
              {sync.connectionStatus === 'connected'
                ? '● LIVE'
                : sync.connectionStatus === 'offline'
                ? '● OFFLINE'
                : '● SYNCING'}
            </span>
          </div>

          {/* Recessed LCD Connection Telemetry Strip (Desktop) */}
          <div className="retro-lcd mx-2.5 mt-2 hidden px-2 py-1 font-mono text-[10px] lg:block">
            {sync.isHost ? (
              sync.signalingStatus === 'ready' ? (
                <span className="text-[#8CE070]">
                  ● NET: ONLINE ({sync.playerList.length}/5)
                </span>
              ) : sync.signalingStatus === 'offline' ? (
                <span className="text-[#E85656]">NET: SIGNALING OFFLINE</span>
              ) : (
                <span className="text-[#E5A93B]">NET: SIGNALING RETRY...</span>
              )
            ) : sync.connectionStatus === 'connected' ? (
              <span className="text-[#8CE070]">
                ● CONNECTED ({sync.playerList.length}/5 PLAYERS)
              </span>
            ) : sync.connectionStatus === 'offline' ? (
              <span className="text-[#E85656]">HOST OFFLINE OR INVALID CODE</span>
            ) : (
              <span className="text-[#E5A93B]">
                CONNECTING TO HOST [{sync.roomCode}]...
              </span>
            )}
          </div>

          <div className="flex flex-row gap-1.5 lg:flex-col lg:p-2.5">
            {sync.playerList.map((p) => {
              const isTurn = p.id === activeTurnId;
              const isRoomHost = p.id === sync.roomState.hostId;
              return (
                <div
                  key={p.id}
                  className={`flex min-w-[140px] items-center gap-2 px-2 py-1.5 lg:min-w-0 ${
                    isTurn ? 'retro-lcd' : 'retro-well'
                  }`}
                >
                  <Avatar id={p.avatar} size={26} />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-semibold">
                        {p.name}
                      </span>
                      {isRoomHost && (
                        <Crown className="h-3 w-3 shrink-0 text-[#E5A93B]" />
                      )}
                      {playerBadges[p.id] && (
                        <span className="shrink-0 border border-[#525866] bg-[#2E323B] px-1 py-0.5 font-pixel text-[8px] leading-none text-[#E5A93B]">
                          {playerBadges[p.id].label}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] opacity-80">
                      <span className="font-mono">{p.score} PTS</span>
                      {p.isBot ? (
                        <span className="font-pixel text-[8px] text-[#9BB7D4]">CPU</span>
                      ) : (
                        <span
                          className={`font-pixel text-[8px] ${
                            p.ready ? 'text-[#8CE070]' : 'text-[#E5A93B]'
                          }`}
                        >
                          {p.ready ? 'READY' : 'WAIT'}
                        </span>
                      )}
                    </div>
                  </div>

                  {sync.isHost && p.id !== sync.selfId && (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiPop(420);
                        setToastNotice(`REMOVED ${p.name.toUpperCase()}`);
                        setTimeout(() => setToastNotice(null), 2500);
                        void sync.kickPlayer(p.id);
                      }}
                      className="retro-btn flex h-5 w-5 shrink-0 items-center justify-center text-[#9DA5B4] hover:text-[#E85656]"
                      title={`Remove ${p.name}`}
                      aria-label={`Remove ${p.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {sync.isHost && sync.playerList.length < 5 && (
            <div className="shrink-0 lg:px-2.5 lg:pb-2.5">
              <button
                onClick={() => {
                  audioEngine.playUiPop(600);
                  sync.addBot();
                }}
                className="retro-btn flex items-center justify-center gap-1.5 px-2.5 py-1.5 font-pixel text-[10px] uppercase lg:w-full"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>ADD BOT</span>
              </button>
            </div>
          )}

          {/* Quick Reactions (Desktop) */}
          <div className="mt-auto hidden border-t-2 border-[#101216] p-2.5 lg:block">
            <p className="mb-1.5 font-pixel text-[9px] uppercase text-[#9DA5B4]">
              QUICK MACROS
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_REACTIONS.map((label) => (
                <button
                  key={label}
                  onClick={() => sync.sendReaction(label)}
                  className="retro-btn px-2 py-1 font-pixel text-[9px] uppercase text-[#E6E8EC]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Center Stage */}
        <main className="relative min-w-0 flex-1 overflow-y-auto p-2.5 pb-4 sm:p-4 sm:pb-6 lg:px-6 lg:py-4">
          {/* Live Turn & Readiness HUD */}
          <div
            className={`retro-panel mb-3 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 ${
              activeTurnPlayer?.id === sync.selfId ? 'border-[#8CE070]' : ''
            }`}
          >
            <div className="flex min-w-0 items-center gap-2" aria-live="polite">
              {activeTurnPlayer ? (
                <>
                  <Avatar id={activeTurnPlayer.avatar} size={22} />
                  {activeTurnPlayer.id === sync.selfId ? (
                    <span className="truncate font-pixel text-[9px] font-bold uppercase text-[#8CE070]">
                      ● YOUR TURN
                    </span>
                  ) : (
                    <span className="truncate font-pixel text-[9px] uppercase text-[#E5A93B]">
                      ⏳ WAITING: {activeTurnPlayer.name}
                    </span>
                  )}
                </>
              ) : (
                <span className="font-pixel text-[9px] uppercase text-[#9DA5B4]">
                  {activeCartridge.code} • {activeCartridge.title}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeTurnPlayer && (
                <div className="flex items-center gap-1.5">
                  <div className="h-2 w-16 overflow-hidden border border-[#101216] bg-[#121513] sm:w-24">
                    <div
                      className={`h-full transition-all duration-500 ${
                        turnSecondsLeft <= 5
                          ? 'bg-[#E85656]'
                          : turnSecondsLeft <= 10
                          ? 'bg-[#E5A93B]'
                          : 'bg-[#8CE070]'
                      }`}
                      style={{ width: `${(turnSecondsLeft / TURN_DURATION_SECONDS) * 100}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      turnSecondsLeft <= 5
                        ? 'text-[#E85656]'
                        : turnSecondsLeft <= 10
                        ? 'text-[#E5A93B]'
                        : 'text-[#8CE070]'
                    }`}
                  >
                    00:{String(turnSecondsLeft).padStart(2, '0')}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={sync.toggleReady}
                aria-pressed={isLocalReady}
                aria-label={isLocalReady ? 'Mark as waiting' : 'Mark as ready'}
                title="Toggle readiness (Alt+R)"
                className={`px-2 py-0.5 font-pixel text-[8px] uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B] ${
                  isLocalReady
                    ? 'retro-lcd text-[#8CE070]'
                    : 'retro-btn text-[#E5A93B]'
                }`}
              >
                {isLocalReady ? 'READY ✓' : 'MARK READY'}
              </button>
            </div>
          </div>

          {sync.kickedNotice && (
            <div className="retro-lcd mb-3 border-[#E85656] px-3 py-2 font-pixel text-[10px] uppercase text-[#E85656]">
              ⚠ {sync.kickedNotice} — REDIRECTING...
            </div>
          )}

          {toastNotice && (
            <div className="retro-lcd mb-3 border-[#E5A93B] px-3 py-1.5 font-pixel text-[9px] uppercase text-[#E5A93B]">
              ● {toastNotice}
            </div>
          )}

          {rulesOpen && (
            <div className="retro-lcd mb-3 space-y-1.5 border-[#E5A93B] p-2.5">
              <div className="flex items-center justify-between">
                <span className="font-pixel text-[9px] uppercase text-[#E5A93B]">
                  {activeCartridge.code} — {activeCartridge.title} RULES
                </span>
                <button
                  type="button"
                  onClick={() => setRulesOpen(false)}
                  className="font-pixel text-[9px] text-[#9DA5B4] hover:text-[#E6E8EC]"
                >
                  [X]
                </button>
              </div>
              <ul className="list-disc space-y-1 pl-4 font-mono text-[11px] text-[#8CE070]">
                {GAME_QUICK_RULES[activeCartridge.id].map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>
          )}

          {!sync.isHost && sync.connectionStatus === 'connecting' && (
            <div className="retro-lcd mb-3 flex items-center justify-between gap-2 px-3 py-2 font-mono text-xs text-[#E5A93B]">
              <span>CONNECTING TO HOST [{sync.roomCode}]...</span>
              <span className="font-pixel text-[9px] uppercase">HANDSHAKE</span>
            </div>
          )}

          {!sync.isHost && sync.connectionStatus === 'offline' ? (
            <div className="flex min-h-[340px] items-center justify-center p-4">
              <div className="retro-panel w-full max-w-md overflow-hidden">
                <div className="retro-titlebar flex h-[26px] items-center justify-between px-2.5">
                  <span className="font-pixel text-[10px] uppercase tracking-wider text-[#E6E8EC]">
                    NET_ERR.EXE — ROOM {sync.roomCode}
                  </span>
                  <span className="font-pixel text-[9px] text-[#E85656]">● OFFLINE</span>
                </div>
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="retro-lcd flex items-start gap-2.5 px-3 py-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E85656]" />
                    <div className="space-y-1">
                      <p className="font-pixel text-[11px] font-bold uppercase text-[#E85656]">
                        ROOM NOT FOUND OR HOST OFFLINE
                      </p>
                      <p className="font-mono text-[11px] text-[#8CE070]/85">
                        Could not find an active Host for Room [{sync.roomCode}]. Ask your friend to verify their tab is open, or claim host below.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={sync.retryConnection}
                        className="retro-btn flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 font-pixel text-[10px] uppercase text-[#E6E8EC]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>RETRY</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateNewRoom}
                        className="retro-btn-amber flex min-h-[40px] items-center justify-center gap-1.5 px-3 py-2 font-pixel text-[10px] font-bold uppercase"
                      >
                        <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                        <span>CREATE NEW ROOM</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playCombo();
                        sync.claimHost();
                      }}
                      className="retro-btn flex min-h-[40px] w-full items-center justify-center gap-1.5 px-3 py-2 font-pixel text-[10px] uppercase text-[#8CE070]"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      <span>CLAIM HOST FOR THIS ROOM</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {sync.roomState.activeGame === 'snakes' && <SnakesLadders sync={sync} />}
              {sync.roomState.activeGame === 'ludo' && <LudoBlitz sync={sync} />}
              {sync.roomState.activeGame === 'uno' && <UnoBlitz sync={sync} />}
              {sync.roomState.activeGame === 'dots' && <DotsBoxes sync={sync} />}
              {sync.roomState.activeGame === 'connect4' && <ConnectFourSprint sync={sync} />}
              {sync.roomState.activeGame === 'bingo' && <NotebookBingo sync={sync} />}
              {sync.roomState.activeGame === 'sos' && <SosGame sync={sync} />}
              {sync.roomState.activeGame === 'donkey' && <DonkeyCards sync={sync} />}
              {sync.roomState.activeGame === 'mahabharata' && <MahabharataChits sync={sync} />}
            </>
          )}
        </main>

        {/* Mobile/Tablet Backdrop */}
        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          />
        )}

        {/* Right Panel: COMMS // CHAT */}
        <aside
          className={`${
            drawerOpen ? 'flex' : 'hidden'
          } fixed inset-x-0 bottom-0 z-40 h-[58dvh] w-full shrink-0 flex-col border-t-2 border-[#3E434F] bg-[#262930] lg:static lg:z-auto lg:flex lg:h-auto lg:w-[264px] lg:border-l-2 lg:border-t-0 lg:border-[#101216]`}
        >
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[10px] uppercase text-[#E6E8EC]">
              COMMS // CHAT
            </span>
            <button
              onClick={() => setDrawerOpen(false)}
              className="text-[#E6E8EC] lg:hidden"
              aria-label="Close chat"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 border-b-2 border-[#101216] p-2 lg:hidden">
            {QUICK_REACTIONS.map((label) => (
              <button
                key={label}
                onClick={() => sync.sendReaction(label)}
                className="retro-btn min-h-[32px] px-2 py-1 font-pixel text-[9px] uppercase"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="retro-well m-2 flex-1 space-y-2 overflow-y-auto p-2.5">
            {sync.messages.map((m) =>
              m.system ? (
                <p key={m.id} className="text-[11px] leading-snug text-[#8CE070]">
                  [SYS] {m.text}
                </p>
              ) : (
                <div key={m.id} className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[#E5A93B]">
                      {m.senderName}
                    </span>
                    <span className="font-mono text-[10px] text-[#6B7280]">
                      {new Date(m.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="break-words text-xs leading-snug text-[#E6E8EC]">
                    {m.text}
                  </p>
                </div>
              )
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="border-t-2 border-[#101216] p-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type message..."
                maxLength={280}
                className="retro-well min-w-0 flex-1 px-2.5 py-1.5 text-xs text-[#E6E8EC] placeholder-[#6B7280] focus:outline-none"
              />
              <button
                type="submit"
                className="retro-btn flex h-8 w-8 shrink-0 items-center justify-center text-[#E6E8EC]"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
