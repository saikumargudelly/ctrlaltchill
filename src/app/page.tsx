'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Dices, Flame, GitFork, Layers, Plus } from 'lucide-react';
import { Avatar } from '@/components/shell/Avatar';
import { generateRoomCode } from '@/lib/webrtc';
import { audioEngine } from '@/lib/audio';
import type { AvatarId } from '@/types/game';

const AVATAR_IDS: AvatarId[] = [0, 1, 2, 3, 4, 5, 6, 7];

export default function LandingPage() {
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [avatar, setAvatar] = useState<AvatarId>(0);
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const savedName = localStorage.getItem('unwind_nickname');
      const savedAvatar = localStorage.getItem('unwind_avatar');
      if (savedName) setNickname(savedName);
      if (savedAvatar !== null) {
        const parsed = Number(savedAvatar);
        if (parsed >= 0 && parsed <= 7) setAvatar(parsed as AvatarId);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const persistProfile = (): string => {
    const clean = nickname.trim() || `Guest${Math.floor(100 + Math.random() * 899)}`;
    try {
      localStorage.setItem('unwind_nickname', clean);
      localStorage.setItem('unwind_avatar', String(avatar));
    } catch {
      // Ignore storage access errors
    }
    return clean;
  };

  const handleCreateRoom = () => {
    persistProfile();
    audioEngine.playCombo();
    const code = generateRoomCode();
    router.push(`/room/${code}`);
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 4) {
      setError('Enter a 4-character room code (e.g. X9K2).');
      return;
    }
    setError('');
    persistProfile();
    audioEngine.playUiPop(620);
    router.push(`/room/${cleaned}`);
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B0D14] px-4 py-10 text-slate-100">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-amber-500/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-10 h-80 w-80 rounded-full bg-violet-500/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-xl space-y-6">
        {/* Brand Hero */}
        <div className="text-center">
          <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3.5 py-1 text-xs font-bold text-amber-300">
            <Flame className="h-3.5 w-3.5" />
            Zero-Signup • 2–5 Players • Instant P2P
          </div>
          <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">
            UNWIND <span className="text-amber-400">ARCADE</span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Clock out, grab a room code, and decompress with your crew.
          </p>
        </div>

        {/* Setup Card */}
        <div className="rounded-3xl border border-white/10 bg-[#131724]/95 p-6 shadow-2xl backdrop-blur-md">
          {/* Nickname */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Your Alias
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={18}
              placeholder="e.g. BurntOutDev"
              className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm font-semibold text-white placeholder-slate-500 outline-none transition focus:border-amber-400"
            />
          </div>

          {/* 8-Preset Avatar Picker */}
          <div className="mt-5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Pick Your Vibe
            </label>
            <div className="mt-2 grid grid-cols-4 gap-2.5 sm:grid-cols-8">
              {AVATAR_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setAvatar(id);
                    audioEngine.playUiPop(480 + id * 45);
                  }}
                  className={`flex items-center justify-center rounded-2xl p-1.5 transition ${
                    avatar === id
                      ? 'bg-amber-400/20 ring-2 ring-amber-400'
                      : 'bg-white/[0.03] hover:bg-white/10'
                  }`}
                >
                  <Avatar id={id} size={42} />
                </button>
              ))}
            </div>
          </div>

          {/* Create or Join */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleCreateRoom}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-3.5 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-105"
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              Create New Room
            </button>

            <form onSubmit={handleJoinRoom} className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={4}
                placeholder="CODE"
                className="w-full rounded-2xl border border-white/15 bg-slate-950/90 px-3 text-center font-mono text-sm font-black uppercase tracking-widest text-amber-200 placeholder-slate-600 outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="flex shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 px-4 text-white transition hover:bg-white/20"
                aria-label="Join Room"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
          {error && <p className="mt-2 text-center text-xs font-semibold text-rose-400">{error}</p>}
        </div>

        {/* 3 Games Preview Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#27272A] bg-[#141418] p-3.5">
            <GitFork className="h-4 w-4 text-emerald-400" />
            <p className="mt-1.5 text-xs font-bold text-white">Snakes &amp; Ladders</p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Shifting 100 board, Ludo knockbacks &amp; sabotage cards.
            </p>
          </div>
          <div className="rounded-2xl border border-[#27272A] bg-[#141418] p-3.5">
            <Dices className="h-4 w-4 text-amber-400" />
            <p className="mt-1.5 text-xs font-bold text-white">Ludo Blitz</p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Adaptive 2–5P radial arena with Mystery Portals.
            </p>
          </div>
          <div className="rounded-2xl border border-[#27272A] bg-[#141418] p-3.5">
            <Layers className="h-4 w-4 text-rose-400" />
            <p className="mt-1.5 text-xs font-bold text-white">UNO Blitz</p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              No Mercy stacking, Swap Hands &amp; Drop Color chaos.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
