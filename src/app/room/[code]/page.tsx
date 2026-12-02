'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { useRoomSync } from '@/hooks/useRoomSync';
import { RoomShell } from '@/components/shell/RoomShell';
import { Avatar, MARVEL_AVATARS } from '@/components/shell/Avatar';
import { GAMES } from '@/config/games';
import { audioEngine } from '@/lib/audio';
import type { ActiveGame, AvatarId } from '@/types/game';

const AVATAR_IDS: AvatarId[] = [0, 1, 2, 3, 4, 5, 6, 7];

function RoomMount({
  code,
  name,
  avatar,
  isCreator,
  initialGame,
}: {
  code: string;
  name: string;
  avatar: AvatarId;
  isCreator: boolean;
  initialGame: ActiveGame;
}) {
  const sync = useRoomSync(code, name, avatar, isCreator, initialGame);
  return <RoomShell sync={sync} />;
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params?.code ?? 'CHILL').trim().toUpperCase();

  const [ready, setReady] = useState(false);
  const [confirmedProfile, setConfirmedProfile] = useState<{
    name: string;
    avatar: AvatarId;
    isCreator: boolean;
    initialGame: ActiveGame;
  } | null>(null);

  const [draftName, setDraftName] = useState('');
  const [draftAvatar, setDraftAvatar] = useState<AvatarId>(0);
  const [placeholderName] = useState(
    () => `Guest${Math.floor(100 + Math.random() * 899)}`
  );

  useEffect(() => {
    let isCreator = false;
    let savedName = '';
    let savedAvatar: AvatarId = 0;
    let initialGame: ActiveGame = 'snakes';

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const paramGame = urlParams.get('game');
      const storedBootGame = sessionStorage.getItem(`bootGame:${code}`);
      const candidateGame = paramGame ?? storedBootGame;
      if (candidateGame && GAMES.some((g) => g.id === candidateGame)) {
        initialGame = candidateGame as ActiveGame;
        sessionStorage.setItem(`bootGame:${code}`, initialGame);
      }

      if (urlParams.get('host') === '1') {
        sessionStorage.setItem(`isRoomCreator:${code}`, 'true');
        localStorage.setItem('unwind_host_room', code);
      }
      if (urlParams.has('host') || urlParams.has('game')) {
        window.history.replaceState(null, '', `/room/${code}`);
      }

      isCreator =
        sessionStorage.getItem(`isRoomCreator:${code}`) === 'true' ||
        localStorage.getItem('unwind_host_room') === code;

      const lsName = localStorage.getItem('unwind_nickname');
      const lsAvatar = localStorage.getItem('unwind_avatar');
      if (lsName) savedName = lsName;
      if (lsAvatar !== null) {
        const parsed = Number(lsAvatar);
        if (parsed >= 0 && parsed <= 7) savedAvatar = parsed as AvatarId;
      }

      const rawSessionProfile = sessionStorage.getItem('unwind_player_profile');
      if (rawSessionProfile) {
        const parsed = JSON.parse(rawSessionProfile) as {
          name?: string;
          avatar?: AvatarId;
          hasConfirmedProfile?: boolean;
        };
        if (parsed?.hasConfirmedProfile && parsed.name) {
          setConfirmedProfile({
            name: parsed.name,
            avatar:
              typeof parsed.avatar === 'number' && parsed.avatar >= 0 && parsed.avatar <= 7
                ? parsed.avatar
                : savedAvatar,
            isCreator,
            initialGame,
          });
          setReady(true);
          return;
        }
      }

      if (isCreator) {
        setConfirmedProfile({
          name: savedName || `Host${Math.floor(100 + Math.random() * 899)}`,
          avatar: savedAvatar,
          isCreator: true,
          initialGame,
        });
        setReady(true);
        return;
      }
    } catch {
      // Ignore storage errors
    }

    setDraftName(savedName);
    setDraftAvatar(savedAvatar);
    setReady(true);
  }, [code]);

  const handleEnterRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draftName.trim() || placeholderName;
    try {
      localStorage.setItem('unwind_nickname', clean);
      localStorage.setItem('unwind_avatar', String(draftAvatar));
      sessionStorage.setItem(
        'unwind_player_profile',
        JSON.stringify({ name: clean, avatar: draftAvatar, hasConfirmedProfile: true })
      );
    } catch {
      // Ignore storage errors
    }
    audioEngine.playCombo();
    setConfirmedProfile({
      name: clean,
      avatar: draftAvatar,
      isCreator: false,
      initialGame: 'snakes',
    });
  };

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#181A1F] font-mono text-xs text-[#8CE070]">
        INITIALIZING ROOM [{code}]...
      </div>
    );
  }

  if (!confirmedProfile) {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center overflow-x-hidden px-3 py-6 text-[#E6E8EC]">
        <div className="retro-panel w-full max-w-md overflow-hidden">
          <div className="retro-titlebar flex h-[26px] items-center justify-between px-2.5">
            <span className="truncate font-pixel text-[10px] uppercase tracking-wider text-[#E6E8EC]">
              JOIN_ROOM.EXE — ROOM {code}
            </span>
            <span className="shrink-0 font-pixel text-[9px] text-[#E5A93B]">
              ● INVITE
            </span>
          </div>

          <form onSubmit={handleEnterRoom} className="space-y-4 p-4 sm:p-5">
            <div className="retro-lcd flex items-center justify-between gap-2 px-3 py-2">
              <div>
                <p className="font-pixel text-xs font-bold tracking-wider text-[#8CE070]">
                  ROOM CODE: {code}
                </p>
                <p className="font-mono text-[11px] text-[#8CE070]/85">
                  SET YOUR ALIAS &amp; AVATAR TO JOIN TABLE
                </p>
              </div>
              <span className="border border-[#354739] bg-[#121513] px-2 py-0.5 font-pixel text-[9px] text-[#E5A93B]">
                P2P
              </span>
            </div>

            <div>
              <label className="block font-pixel text-[10px] uppercase tracking-wider text-[#9DA5B4]">
                PLAYER_ALIAS
              </label>
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={18}
                autoFocus
                placeholder={`e.g. ${placeholderName}`}
                className="retro-well mt-1.5 w-full px-3 py-2.5 font-mono text-sm font-semibold text-[#8CE070] placeholder-[#4B584E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-pixel text-[10px] uppercase tracking-wider text-[#9DA5B4]">
                SELECT_AVATAR
              </label>
              <div className="mt-1.5 grid grid-cols-4 gap-2">
                {AVATAR_IDS.map((id) => {
                  const selected = draftAvatar === id;
                  const label = MARVEL_AVATARS[id].name;
                  return (
                    <button
                      key={id}
                      type="button"
                      title={label}
                      onClick={() => {
                        setDraftAvatar(id);
                        audioEngine.playUiPop(480 + id * 45);
                      }}
                      className={`flex flex-col items-center justify-center gap-1 p-1.5 transition ${
                        selected
                          ? 'retro-btn-active ring-1 ring-[#E5A93B]'
                          : 'retro-btn'
                      }`}
                    >
                      <Avatar id={id} size={36} />
                      <span className="w-full truncate text-center font-pixel text-[7px] uppercase text-[#C2C7D0]">
                        {label.split(' ').pop()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="retro-btn-amber flex min-h-[44px] w-full items-center justify-center gap-2 px-4 py-2.5 font-pixel text-[11px] font-bold uppercase tracking-wide"
            >
              <span>ENTER ROOM</span>
              <ArrowRight className="h-4 w-4 stroke-[2.5]" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <RoomMount
      code={code}
      name={confirmedProfile.name}
      avatar={confirmedProfile.avatar}
      isCreator={confirmedProfile.isCreator}
      initialGame={confirmedProfile.initialGame}
    />
  );
}
