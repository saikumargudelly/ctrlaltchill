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
      className="absolute inset-0 flex items-center justify-center rounded-[3px] border-b-2 border-l-2 border-r-2 border-t-2 border-b-[#111317] border-l-[#525866] border-r-[#111317] border-t-[#525866] bg-[#2E323B]"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full p-1">
        {pips.map(([cx, cy], idx) => (
          <rect
            key={idx}
            x={cx - 8}
            y={cy - 8}
            width="16"
            height="16"
            rx="2"
            fill={isSix ? '#E5A93B' : '#ECE8DD'}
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
      setBounceY(-10);
      const b1 = setTimeout(() => setBounceY(0), 220);
      const b2 = setTimeout(() => setBounceY(-4), 400);
      const b3 = setTimeout(() => setBounceY(0), 560);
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
    <div className="retro-panel overflow-hidden">
      {/* Classic 24px Title Bar */}
      <div className="retro-titlebar flex h-6 items-center justify-between px-2.5">
        <span className="font-pixel text-[10px] uppercase tracking-wider text-[#E6E8EC]">
          DICE_UNIT
        </span>
        {bonusActive ? (
          <span className="font-pixel text-[9px] text-[#E5A93B]">★ BONUS</span>
        ) : (
          <span className="font-mono text-[10px] text-[#9BB7D4]">{turnPlayerName}</span>
        )}
      </div>

      <div className="flex flex-col gap-2.5 p-2.5 sm:gap-3 sm:p-3">
        {/* Recessed Dice-Box Well + Mechanical Push-Button */}
        <div className="flex items-center gap-3">
          <div
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            style={{ perspective: '600px' }}
            className={`retro-well relative flex h-16 w-16 shrink-0 items-center justify-center sm:h-20 sm:w-20 lg:h-24 lg:w-24 ${
              canRoll && !rolling
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-not-allowed opacity-80'
            }`}
            title={canRoll ? 'Click or flick to roll dice' : undefined}
          >
            <div
              style={{
                transform: `scale(${bounceY < 0 ? 0.78 : 1.04})`,
                transition: 'transform 160ms steps(4, end)',
              }}
              className="absolute bottom-2 h-2 w-10 bg-black/55 lg:bottom-2.5 lg:h-2.5 lg:w-12"
            />

            <div className="scale-[0.72] sm:scale-[0.85] lg:scale-100">
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  transformStyle: 'preserve-3d',
                  transform: `translateY(${bounceY}px) rotateX(${rot.x}deg) rotateY(${rot.y}deg) rotateZ(${rot.z}deg)`,
                  transition: 'transform 620ms cubic-bezier(0.22, 1.25, 0.36, 1)',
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

          <div className="flex flex-1 flex-col gap-2">
            <button
              type="button"
              disabled={!canRoll || rolling}
              onClick={onRoll}
              className={`flex min-h-[42px] w-full items-center justify-center gap-2 px-3 py-2 font-pixel text-[11px] uppercase tracking-wide transition sm:min-h-[44px] ${
                canRoll && !rolling
                  ? 'retro-btn-amber cursor-pointer font-bold'
                  : 'retro-btn cursor-not-allowed text-[#7A808E] opacity-75'
              }`}
            >
              <Dices className="h-4 w-4 shrink-0" />
              <span>{rolling ? 'ROLLING...' : canRoll ? 'ROLL DICE' : 'WAIT TURN'}</span>
            </button>

            <div className="retro-lcd flex items-center justify-between px-2 py-1 text-[11px]">
              <span className="font-pixel text-[9px] uppercase">VAL:</span>
              <span className="font-pixel text-[11px] font-bold">{value || '-'}</span>
            </div>
          </div>
        </div>

        {/* Recessed CRT Activity Log */}
        <div className="retro-well p-2">
          <p className="truncate text-[11px] text-[#8CE070] lg:hidden">
            &gt; {actionLog[actionLog.length - 1] ?? 'Ready to roll'}
          </p>
          <div className="hidden max-h-24 space-y-1 overflow-y-auto pr-1 lg:block">
            {actionLog.slice(-6).reverse().map((entry, idx) => (
              <p key={idx} className="text-[11px] leading-snug text-[#9DA5B4]">
                &gt; {entry}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
