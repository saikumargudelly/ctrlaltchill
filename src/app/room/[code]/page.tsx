'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useRoomSync } from '@/hooks/useRoomSync';
import { RoomShell } from '@/components/shell/RoomShell';
import type { AvatarId } from '@/types/game';

function RoomMount({ code, name, avatar }: { code: string; name: string; avatar: AvatarId }) {
  const sync = useRoomSync(code, name, avatar);
  return <RoomShell sync={sync} />;
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = (params?.code ?? 'CHILL').toUpperCase();

  const [profile, setProfile] = useState<{ name: string; avatar: AvatarId } | null>(null);

  useEffect(() => {
    let name = `Guest${Math.floor(100 + Math.random() * 899)}`;
    let avatar: AvatarId = 0;
    try {
      const savedName = localStorage.getItem('unwind_nickname');
      const savedAvatar = localStorage.getItem('unwind_avatar');
      if (savedName) name = savedName;
      if (savedAvatar !== null) {
        const parsed = Number(savedAvatar);
        if (parsed >= 0 && parsed <= 7) avatar = parsed as AvatarId;
      }
    } catch {
      // Ignore storage errors
    }
    setProfile({ name, avatar });
  }, []);

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0D14] text-sm font-semibold text-slate-400">
        Tuning WebRTC frequencies for Room {code}...
      </div>
    );
  }

  return <RoomMount code={code} name={profile.name} avatar={profile.avatar} />;
}
