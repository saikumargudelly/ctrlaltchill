'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Dices, GitFork, Grid2x2, LayoutGrid, Layers, Plus } from 'lucide-react';
import { Avatar } from '@/components/shell/Avatar';
import { generateRoomCode } from '@/lib/webrtc';
import { audioEngine } from '@/lib/audio';
import type { AvatarId } from '@/types/game';

const AVATAR_IDS: AvatarId[] = [0, 1, 2, 3, 4, 5, 6, 7];

const SUITE_GAMES = [
  { name: 'Snakes & Ladders', desc: '10×10 grid + tactical cards', icon: GitFork, color: '#8CE070' },
  { name: 'Ludo 98', desc: 'Classic 15×15 boxed arena', icon: Dices, color: '#E5A93B' },
  { name: 'UNO: No Mercy', desc: '108-card stack & swap', icon: Layers, color: '#C93B3B' },
  { name: 'Dots & Boxes', desc: '6×6 to 10×10 chain capture', icon: Grid2x2, color: '#2B6CB0' },
  { name: 'Connect 4 Sprint', desc: 'Simultaneous seeded race', icon: LayoutGrid, color: '#2E8B57' },
];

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
      sessionStorage.setItem(
        'unwind_player_profile',
        JSON.stringify({ name: clean, avatar, hasConfirmedProfile: true })
      );
    } catch {
      // Ignore storage access errors
    }
    return clean;
  };

  const handleCreateRoom = () => {
    persistProfile();
    audioEngine.playCombo();
    const code = generateRoomCode();
    try {
      sessionStorage.setItem(`isRoomCreator:${code}`, 'true');
      localStorage.setItem('unwind_host_room', code);
    } catch {
      // Ignore storage access errors
    }
    router.push(`/room/${code}?host=1`);
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 4) {
      setError('ERR: ENTER 4-CHAR ROOM CODE (E.G. X9K2)');
      return;
    }
    setError('');
    persistProfile();
    try {
      sessionStorage.removeItem(`isRoomCreator:${cleaned}`);
      if (localStorage.getItem('unwind_host_room') === cleaned) {
        localStorage.removeItem('unwind_host_room');
      }
    } catch {
      // Ignore storage access errors
    }
    audioEngine.playUiPop(620);
    router.push(`/room/${cleaned}`);
  };

  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col items-center justify-center overflow-x-hidden px-3 py-6 text-[#E6E8EC] sm:px-4 sm:py-10">
      <div className="w-full max-w-xl space-y-4">
        {/* Classic Y2K Hardware Launcher Window */}
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-[26px] items-center justify-between px-2.5">
            <span className="truncate font-pixel text-[10px] uppercase tracking-wider text-[#E6E8EC]">
              CTRLALTCHILL.EXE — PLAYER SETUP
            </span>
            <span className="shrink-0 font-pixel text-[9px] text-[#8CE070]">
              ● READY
            </span>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            {/* Recessed LCD Header Strip */}
            <div className="retro-lcd flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div>
                <h1 className="font-pixel text-sm font-bold tracking-wider text-[#8CE070] sm:text-base">
                  CTRL+ALT+CHILL // 98
                </h1>
                <p className="font-mono text-[11px] text-[#8CE070]/85">
                  ZERO-SIGNUP P2P TABLETOP SUITE • 2–5 PLAYERS
                </p>
              </div>
              <span className="border border-[#354739] bg-[#121513] px-2 py-0.5 font-pixel text-[9px] text-[#E5A93B]">
                5 GAMES
              </span>
            </div>

            {/* Nickname Input */}
            <div>
              <label className="block font-pixel text-[10px] uppercase tracking-wider text-[#9DA5B4]">
                PLAYER_ALIAS
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={18}
                placeholder="e.g. Guest742"
                className="retro-well mt-1.5 w-full px-3 py-2.5 font-mono text-sm font-semibold text-[#8CE070] placeholder-[#4B584E] focus:outline-none"
              />
            </div>

            {/* 8-Preset Chiseled Avatar Swatches */}
            <div>
              <label className="block font-pixel text-[10px] uppercase tracking-wider text-[#9DA5B4]">
                SELECT_AVATAR
              </label>
              <div className="mt-1.5 grid grid-cols-4 gap-2 sm:grid-cols-8">
                {AVATAR_IDS.map((id) => {
                  const selected = avatar === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setAvatar(id);
                        audioEngine.playUiPop(480 + id * 45);
                      }}
                      className={`flex items-center justify-center p-1.5 transition ${
                        selected
                          ? 'retro-btn-active ring-1 ring-[#E5A93B]'
                          : 'retro-btn'
                      }`}
                    >
                      <Avatar id={id} size={38} />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Create Room / Join Room */}
            <div className="grid gap-3 border-t-2 border-[#101216] pt-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleCreateRoom}
                className="retro-btn-amber flex min-h-[44px] items-center justify-center gap-2 px-4 py-2.5 font-pixel text-[11px] font-bold uppercase tracking-wide"
              >
                <Plus className="h-4 w-4 stroke-[2.5]" />
                CREATE ROOM
              </button>

              <form onSubmit={handleJoinRoom} className="flex gap-1.5">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={4}
                  placeholder="CODE"
                  className="retro-well w-full px-3 text-center font-mono text-sm font-bold uppercase tracking-widest text-[#F4B844] placeholder-[#52462D] focus:outline-none"
                />
                <button
                  type="submit"
                  className="retro-btn flex min-h-[44px] shrink-0 items-center justify-center gap-1 px-3.5 font-pixel text-[10px] uppercase"
                  aria-label="Join Room"
                >
                  <span>JOIN</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>

            {error && (
              <div className="retro-well px-3 py-1.5 font-pixel text-[9px] text-[#E85656]">
                {error}
              </div>
            )}
          </div>
        </div>

        {/* Installed Cartridges Preview */}
        <div className="retro-panel overflow-hidden">
          <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
            <span className="font-pixel text-[9px] uppercase text-[#E6E8EC]">
              INSTALLED_CARTRIDGES
            </span>
            <span className="font-mono text-[10px] text-[#9BB7D4]">P2P_READY</span>
          </div>
          <div className="grid gap-2 p-2.5 sm:grid-cols-2">
            {SUITE_GAMES.map((g) => {
              const Icon = g.icon;
              return (
                <div key={g.name} className="retro-well flex items-center gap-2.5 px-2.5 py-2">
                  <Icon className="h-4 w-4 shrink-0" style={{ color: g.color }} />
                  <div className="min-w-0">
                    <p className="truncate font-pixel text-[10px] text-[#E6E8EC]">{g.name}</p>
                    <p className="truncate text-[11px] text-[#8C93A0]">{g.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
