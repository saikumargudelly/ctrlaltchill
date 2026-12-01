'use client';

import { useEffect, useRef, useState } from 'react';
import { Dices } from 'lucide-react';
import { audioEngine } from '@/lib/audio';

interface TactileDiceProps {
  value: number;
  rolling: boolean;
  canRoll: boolean;
  onRoll: () => void;
  turnPlayerName: string;
  bonusActive?: boolean;
  actionLog: string[];
}

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

const FACE_ROTATIONS: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: -90, y: 0 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: 90, y: 0 },
  6: { x: 180, y: 0 },
};

function DiceFace({ face, transform }: { face: number; transform: string }) {
  const pips = PIP_POSITIONS[face] ?? PIP_POSITIONS[1];
  const isSix = face === 6;

  return (
    <div
      style={{
        transform,
        backfaceVisibility: 'hidden',
      }}
      className="absolute inset-0 flex items-center justify-center rounded-[11px] border border-white/10 bg-[#24262B] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full p-1">
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="8.5"
            fill={isSix ? '#D49A3A' : '#F4F4F5'}
          />
        ))}
      </svg>
    </div>
  );
}

export function TactileDice({
  value,
  rolling,
  canRoll,
  onRoll,
  turnPlayerName,
  bonusActive = false,
  actionLog,
}: TactileDiceProps) {
  const [rot, setRot] = useState({ x: -18, y: 22, z: 0 });
  const [bounceY, setBounceY] = useState(0);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const spinCountRef = useRef(0);

  useEffect(() => {
    if (rolling) {
      audioEngine.playDiceRattle();
      spinCountRef.current += 1;
      const spins = spinCountRef.current * 360;
      setRot({
        x: spins + 360 + Math.random() * 180,
        y: spins + 540 + Math.random() * 180,
        z: (Math.random() - 0.5) * 90,
      });
      setBounceY(-12);
      const b1 = setTimeout(() => setBounceY(0), 340);
      const b2 = setTimeout(() => setBounceY(-4), 490);
      const b3 = setTimeout(() => setBounceY(0), 650);
      return () => {
        clearTimeout(b1);
        clearTimeout(b2);
        clearTimeout(b3);
      };
    }

    const target = FACE_ROTATIONS[value || 1] ?? FACE_ROTATIONS[1];
    const spins = spinCountRef.current * 360;
    setRot({
      x: spins + target.x - 10,
      y: spins + target.y + 12,
      z: 0,
    });
    setBounceY(0);
  }, [rolling, value]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!canRoll || rolling) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = () => {
    if (!canRoll || rolling || !dragStartRef.current) return;
    dragStartRef.current = null;
    onRoll();
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.06] bg-[#1B1C20] p-2.5 sm:gap-3 sm:p-3.5 lg:gap-4 lg:p-4">
      <div className="hidden items-center justify-between border-b border-white/[0.06] pb-3 lg:flex">
        <div>
          <span className="text-xs text-zinc-400">Active turn</span>
          <p className="text-sm font-semibold text-[#F4F4F5]">{turnPlayerName}</p>
        </div>
        {bonusActive && (
          <span className="rounded-md bg-[#24262B] px-2 py-0.5 text-xs font-medium text-[#D49A3A]">
            Bonus roll
          </span>
        )}
      </div>

      {/* Matte Tray + 3D CSS Cube */}
      <div className="flex items-center gap-3 sm:gap-4">
        <div
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          style={{ perspective: '600px' }}
          className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-white/[0.06] bg-[#131416] sm:h-20 sm:w-20 lg:h-24 lg:w-24 ${
            canRoll && !rolling
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-not-allowed opacity-75'
          }`}
          title={canRoll ? 'Click or flick to roll dice' : undefined}
        >
          <div
            style={{
              transform: `scale(${bounceY < 0 ? 0.78 : 1.04})`,
              transition: 'transform 220ms ease-out',
            }}
            className="absolute bottom-2 h-2 w-10 rounded-full bg-black/45 blur-[4px] lg:bottom-2.5 lg:h-2.5 lg:w-12"
          />

          <div className="scale-[0.72] sm:scale-[0.85] lg:scale-100">
            <div
              style={{
                width: '52px',
                height: '52px',
                transformStyle: 'preserve-3d',
                transform: `translateY(${bounceY}px) rotateX(${rot.x}deg) rotateY(${rot.y}deg) rotateZ(${rot.z}deg)`,
                transition: 'transform 700ms cubic-bezier(0.22, 1.35, 0.36, 1)',
              }}
              className="relative"
            >
              <DiceFace face={1} transform="translateZ(26px)" />
              <DiceFace face={6} transform="rotateY(180deg) translateZ(26px)" />
              <DiceFace face={3} transform="rotateY(90deg) translateZ(26px)" />
              <DiceFace face={4} transform="rotateY(-90deg) translateZ(26px)" />
              <DiceFace face={2} transform="rotateX(90deg) translateZ(26px)" />
              <DiceFace face={5} transform="rotateX(-90deg) translateZ(26px)" />
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={!canRoll || rolling}
            onClick={onRoll}
            className={`flex min-h-[42px] w-full touch-manipulation items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:min-h-[44px] sm:py-2.5 ${
              canRoll && !rolling
                ? 'bg-[#F4F4F5] text-[#131416] hover:bg-white'
                : 'bg-[#24262B] text-zinc-500'
            }`}
          >
            <Dices className="h-4 w-4 stroke-[1.5]" />
            <span>{rolling ? 'Rolling...' : canRoll ? 'Roll dice' : 'Wait turn'}</span>
          </button>
          <div className="flex items-center justify-between text-xs text-zinc-400 lg:justify-center">
            <span>
              Last roll: <span className="font-mono text-zinc-200">{value || '-'}</span>
            </span>
            {bonusActive && (
              <span className="rounded bg-[#24262B] px-1.5 py-0.5 text-[10px] font-medium text-[#D49A3A] lg:hidden">
                Bonus roll
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Recent Activity (compact 1-line on mobile/tablet, full 6-line on desktop) */}
      <div className="space-y-1 border-t border-white/[0.06] pt-2.5 lg:space-y-1.5 lg:pt-3">
        <span className="hidden text-xs font-medium text-zinc-400 lg:block">Recent activity</span>
        <p className="truncate text-[11px] text-zinc-400 lg:hidden">
          {actionLog[actionLog.length - 1] ?? 'Ready to roll'}
        </p>
        <div className="hidden max-h-24 space-y-1 overflow-y-auto pr-1 lg:block">
          {actionLog.slice(-6).reverse().map((entry, idx) => (
            <p key={idx} className="text-xs leading-relaxed text-zinc-400">
              {entry}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
