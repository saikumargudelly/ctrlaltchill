'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Dices,
  GitFork,
  Layers,
  MessageSquare,
  Plus,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { RoomSyncContext } from '@/hooks/useRoomSync';
import type { ActiveGame } from '@/types/game';
import { audioEngine } from '@/lib/audio';
import { EmojiBurst } from './EmojiBurst';
import { SnakesLadders } from '@/components/games/SnakesLadders';
import { LudoBlitz } from '@/components/games/LudoBlitz';
import { UnoBlitz } from '@/components/games/UnoBlitz';

interface RoomShellProps {
  sync: RoomSyncContext;
}

const GAME_TABS: { id: ActiveGame; label: string; icon: typeof Dices }[] = [
  { id: 'snakes', label: 'Snakes & Ladders', icon: GitFork },
  { id: 'ludo', label: 'Ludo', icon: Dices },
  { id: 'uno', label: 'UNO', icon: Layers },
];

const PLAYER_PIGMENTS = ['#D9534F', '#3D9970', '#D49A3A', '#4A77B5', '#8C7AE6'];
const QUICK_REACTIONS = ['Nice', 'Unlucky', 'Wait', 'GG'];

export function RoomShell({ sync }: RoomShellProps) {
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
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
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      audioEngine.playUiPop(660);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
    }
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

  const activeTurnIdx =
    sync.roomState.activeGame === 'snakes'
      ? sync.roomState.snakes.turnIndex
      : sync.roomState.activeGame === 'ludo'
      ? sync.roomState.ludo.turnIndex
      : sync.roomState.uno.turnIndex;
  const activeTurnId =
    sync.playerList[activeTurnIdx % Math.max(1, sync.playerList.length)]?.id;

  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col overflow-x-hidden bg-[#131416] text-[#F4F4F5] lg:h-dvh lg:overflow-hidden">
      <EmojiBurst reactions={sync.reactions} />

      {/* Slim Architectural Header */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#131416]/95 px-3 py-2 backdrop-blur-md sm:h-[52px] sm:flex-nowrap sm:px-4 sm:py-0">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold tracking-tight text-[#F4F4F5]">
            Unwind
          </span>
          <span
            className={`h-2 w-2 rounded-full ${
              sync.isConnected ? 'bg-[#3D9970]' : 'bg-[#D49A3A]'
            }`}
            title={sync.isConnected ? 'Connected' : 'Connecting'}
          />
        </div>

        {/* Clean Segmented Pill Switcher */}
        <nav className="order-3 grid w-full grid-cols-3 gap-1 rounded-lg border border-white/[0.06] bg-[#1B1C20] p-1 sm:order-none sm:flex sm:w-auto sm:items-center">
          {GAME_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = sync.roomState.activeGame === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  audioEngine.playUiPop(540);
                  sync.dispatchGameAction({ type: 'SWITCH_GAME', game: tab.id });
                }}
                className={`flex shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:py-1 ${
                  active
                    ? 'bg-[#2C2E35] text-[#F4F4F5] shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 stroke-[1.5]" />
                {tab.id === 'snakes' ? (
                  <>
                    <span className="sm:hidden">Snakes</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </>
                ) : (
                  <span>{tab.label}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Room Code & Audio Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={copyCode}
            className="flex min-h-[36px] items-center gap-1.5 rounded-md border border-white/[0.06] bg-[#1B1C20] px-2.5 py-1 font-mono text-xs font-medium text-zinc-300 transition hover:bg-[#24262B] sm:min-h-0"
            title="Copy room invite link"
          >
            <span>{sync.roomCode}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 stroke-[1.5] text-[#3D9970]" />
            ) : (
              <Copy className="h-3.5 w-3.5 stroke-[1.5] text-zinc-400" />
            )}
          </button>

          <button
            onClick={toggleMute}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-white/[0.06] bg-[#1B1C20] p-1.5 text-zinc-400 transition hover:bg-[#24262B] hover:text-zinc-200 sm:min-h-0 sm:min-w-0"
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 stroke-[1.5]" />
            ) : (
              <Volume2 className="h-4 w-4 stroke-[1.5]" />
            )}
          </button>

          <button
            onClick={() => {
              setDrawerOpen((o) => {
                const next = !o;
                if (next) setHasUnread(false);
                return next;
              });
            }}
            className="relative flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-white/[0.06] bg-[#1B1C20] p-1.5 text-zinc-400 transition hover:bg-[#24262B] lg:hidden"
            aria-label="Toggle chat"
          >
            <MessageSquare className="h-4 w-4 stroke-[1.5]" />
            {hasUnread && !drawerOpen && (
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#D49A3A]" />
            )}
          </button>
        </div>
      </header>

      {/* Frameless Hairline-Divided Workspace */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Left Rail (220px slim on desktop, horizontal strip on mobile/tablet) */}
        <aside className="flex shrink-0 flex-row items-center gap-2 overflow-x-auto border-b border-white/[0.06] px-3 py-1.5 lg:w-[220px] lg:flex-col lg:items-stretch lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-4">
          <div className="hidden items-center justify-between px-1.5 pb-1 lg:flex">
            <span className="text-xs font-medium text-zinc-400">
              Active players ({sync.playerList.length}/5)
            </span>
          </div>

          <div className="flex flex-row gap-1.5 lg:flex-col">
            {sync.playerList.map((p, idx) => {
              const isTurn = p.id === activeTurnId;
              const isRoomHost = p.id === sync.roomState.hostId;
              const pigment = PLAYER_PIGMENTS[idx % PLAYER_PIGMENTS.length];
              return (
                <div
                  key={p.id}
                  className={`flex min-w-[140px] items-center gap-2.5 rounded-lg px-2 py-1.5 transition lg:min-w-0 ${
                    isTurn ? 'bg-[#1B1C20]' : 'hover:bg-[#1B1C20]/60'
                  }`}
                >
                  {/* Circular Monogram Avatar */}
                  <div
                    style={{ backgroundColor: pigment }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-[#131416]"
                  >
                    {p.name.slice(0, 2).toUpperCase()}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {p.name}
                      </span>
                      {isRoomHost && (
                        <Crown className="h-3 w-3 shrink-0 stroke-[1.5] text-[#D49A3A]" />
                      )}
                      {playerBadges[p.id] && (
                        <span className="shrink-0 rounded-full border border-white/[0.1] bg-[#24262B] px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#ECEAE4]">
                          {playerBadges[p.id].label}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                      <span className="font-mono">{p.score} pts</span>
                      {p.isBot && <span>Bot</span>}
                    </div>
                  </div>

                  {isTurn && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-[#3D9970]"
                      title="Current turn"
                    />
                  )}

                  {sync.isHost && p.isBot && (
                    <button
                      onClick={() => sync.removeBot(p.id)}
                      className="rounded p-0.5 text-zinc-500 transition hover:text-zinc-200"
                      title="Remove bot"
                      aria-label={`Remove ${p.name}`}
                    >
                      <X className="h-3.5 w-3.5 stroke-[1.5]" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {sync.isHost && sync.playerList.length < 5 && (
            <button
              onClick={() => {
                audioEngine.playUiPop(600);
                sync.addBot();
              }}
              className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:bg-[#1B1C20] hover:text-zinc-200"
            >
              <Plus className="h-3.5 w-3.5 stroke-[1.5]" />
              <span>Add bot</span>
            </button>
          )}

          {/* Compact Inline Quick Reactions */}
          <div className="mt-auto hidden border-t border-white/[0.06] pt-3 lg:block">
            <p className="px-1.5 text-[11px] font-medium text-zinc-500">Quick note</p>
            <div className="mt-1.5 flex flex-wrap gap-1 px-1">
              {QUICK_REACTIONS.map((label) => (
                <button
                  key={label}
                  onClick={() => sync.sendReaction(label)}
                  className="rounded-md bg-[#1B1C20] px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-[#24262B]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Center Stage (Generous Breathing Room) */}
        <main className="relative min-w-0 flex-1 overflow-y-auto p-2.5 pb-4 sm:p-4 sm:pb-6 lg:px-8 lg:py-5">
          {sync.roomState.activeGame === 'snakes' && <SnakesLadders sync={sync} />}
          {sync.roomState.activeGame === 'ludo' && <LudoBlitz sync={sync} />}
          {sync.roomState.activeGame === 'uno' && <UnoBlitz sync={sync} />}
        </main>

        {/* Mobile/Tablet Backdrop for Chat Drawer */}
        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] lg:hidden"
          />
        )}

        {/* Right Rail (260px on desktop, slide-up drawer on mobile/tablet) */}
        <aside
          className={`${
            drawerOpen ? 'flex' : 'hidden'
          } fixed inset-x-0 bottom-0 z-40 h-[58dvh] w-full shrink-0 flex-col rounded-t-2xl border-t border-white/[0.1] bg-[#131416] shadow-2xl lg:static lg:z-auto lg:flex lg:h-auto lg:w-[260px] lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none`}
        >
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <span className="text-xs font-medium text-zinc-400">Table chat</span>
            <button
              onClick={() => setDrawerOpen(false)}
              className="rounded p-1 text-zinc-400 hover:text-zinc-200 lg:hidden"
              aria-label="Close chat"
            >
              <X className="h-4 w-4 stroke-[1.5]" />
            </button>
          </div>

          {/* Quick Reactions inside mobile/tablet drawer */}
          <div className="flex flex-wrap gap-1.5 border-b border-white/[0.06] px-4 py-2 lg:hidden">
            {QUICK_REACTIONS.map((label) => (
              <button
                key={label}
                onClick={() => sync.sendReaction(label)}
                className="min-h-[34px] rounded-md bg-[#1B1C20] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-[#24262B]"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
            {sync.messages.map((m) =>
              m.system ? (
                <p key={m.id} className="text-[11px] leading-relaxed text-zinc-500">
                  {m.text}
                </p>
              ) : (
                <div key={m.id} className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-200">
                      {m.senderName}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-600">
                      {new Date(m.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="break-words text-xs leading-relaxed text-zinc-400">
                    {m.text}
                  </p>
                </div>
              )
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="border-t border-white/[0.06] p-3">
            <div className="flex items-center gap-1.5 rounded-lg bg-[#1B1C20] px-2.5 py-1.5 border border-white/[0.06] focus-within:border-white/20">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Write a message..."
                maxLength={280}
                className="w-full bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none"
              />
              <button
                type="submit"
                className="rounded p-1 text-zinc-400 transition hover:text-zinc-100"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5 stroke-[1.5]" />
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
