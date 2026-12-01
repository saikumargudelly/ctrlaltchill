'use client';

import type { EmojiReaction } from '@/types/game';

interface EmojiBurstProps {
  reactions: EmojiReaction[];
}

export function EmojiBurst({ reactions }: EmojiBurstProps) {
  if (reactions.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      {reactions.map((rx) => (
        <div
          key={rx.id}
          style={{ left: `${rx.x}%` }}
          className="animate-float-up absolute bottom-20 flex flex-col items-center gap-1"
        >
          <span className="text-4xl drop-shadow-[0_4px_8px_rgba(0,0,0,0.45)]">{rx.emoji}</span>
          <span className="rounded-full border border-white/15 bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-sm">
            {rx.senderName}
          </span>
        </div>
      ))}
    </div>
  );
}
