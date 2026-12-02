'use client';

import type { AvatarId } from '@/types/game';

interface AvatarProps {
  id: AvatarId;
  size?: number;
  className?: string;
}

export const MARVEL_AVATARS: Record<AvatarId, { name: string; bg: string }> = {
  0: { name: 'Iron Man', bg: '#7F1D1D' },
  1: { name: 'Captain America', bg: '#1E3A8A' },
  2: { name: 'Spider-Man', bg: '#991B1B' },
  3: { name: 'Thor', bg: '#334155' },
  4: { name: 'Hulk', bg: '#14532D' },
  5: { name: 'Black Panther', bg: '#18181B' },
  6: { name: 'Dr. Strange', bg: '#4C1D95' },
  7: { name: 'Deadpool', bg: '#450A0A' },
};

export function Avatar({ id, size = 40, className = '' }: AvatarProps) {
  const meta = MARVEL_AVATARS[id] ?? MARVEL_AVATARS[0];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 border-2 border-[#0A0C0B] shadow-[2px_2px_0px_#000] ${className}`}
      aria-label={meta.name}
    >
      <title>{meta.name}</title>
      <rect width="40" height="40" fill={meta.bg} />
      <path d="M0 20H40M20 0V40" stroke="white" strokeOpacity="0.1" strokeWidth="1" />

      {/* 0: IRON MAN */}
      {id === 0 && (
        <g>
          <rect x="9" y="6" width="22" height="28" rx="6" fill="#DC2626" stroke="#0A0C0B" strokeWidth="2" />
          <path d="M12 10H28L26 28L20 32L14 28L12 10Z" fill="#FACC15" stroke="#0A0C0B" strokeWidth="1.5" />
          <rect x="13" y="8" width="14" height="4" fill="#DC2626" />
          {/* Glowing Arc Eyes */}
          <path d="M13 18L18.5 19.5L13.5 21Z" fill="#38BDF8" stroke="#0A0C0B" strokeWidth="1" />
          <path d="M27 18L21.5 19.5L26.5 21Z" fill="#38BDF8" stroke="#0A0C0B" strokeWidth="1" />
          {/* Chin plate */}
          <rect x="16" y="26" width="8" height="2.5" rx="1" fill="#B91C1C" />
        </g>
      )}

      {/* 1: CAPTAIN AMERICA */}
      {id === 1 && (
        <g>
          <rect x="9" y="7" width="22" height="26" rx="7" fill="#2563EB" stroke="#0A0C0B" strokeWidth="2" />
          {/* Lower face */}
          <path d="M12 22H28V28C28 31 24 33 20 33C16 33 12 31 12 28V22Z" fill="#FDE68A" stroke="#0A0C0B" strokeWidth="1.5" />
          {/* Chin strap */}
          <rect x="17" y="28" width="6" height="5" fill="#1D4ED8" stroke="#0A0C0B" strokeWidth="1.2" />
          {/* Eyes */}
          <rect x="13.5" y="18" width="4" height="3" rx="1" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1" />
          <rect x="22.5" y="18" width="4" height="3" rx="1" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1" />
          {/* Forehead A */}
          <path d="M17.5 14L20 8.5L22.5 14M18.3 12.5H21.7" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          {/* Helmet wings */}
          <path d="M9 15L5 12L8 18Z" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1.2" />
          <path d="M31 15L35 12L32 18Z" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1.2" />
        </g>
      )}

      {/* 2: SPIDER-MAN */}
      {id === 2 && (
        <g>
          <rect x="9" y="6" width="22" height="28" rx="9" fill="#EF4444" stroke="#0A0C0B" strokeWidth="2" />
          {/* Web lines */}
          <path d="M20 6V34M9 20H31M11 10L29 30M29 10L11 30" stroke="#0A0C0B" strokeOpacity="0.45" strokeWidth="1" />
          {/* Expressive white lenses */}
          <path d="M11.5 15.5L18.5 19.5L13 23.5C11.2 21.5 10.8 18 11.5 15.5Z" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1.8" />
          <path d="M28.5 15.5L21.5 19.5L27 23.5C28.8 21.5 29.2 18 28.5 15.5Z" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1.8" />
        </g>
      )}

      {/* 3: THOR */}
      {id === 3 && (
        <g>
          {/* Golden hair */}
          <path d="M7 18V33H33V18C33 10 27 6 20 6C13 6 7 10 7 18Z" fill="#FBBF24" stroke="#0A0C0B" strokeWidth="2" />
          {/* Face */}
          <rect x="11" y="13" width="18" height="19" rx="5" fill="#FDE68A" stroke="#0A0C0B" strokeWidth="1.6" />
          {/* Silver Helm */}
          <path d="M10 15C10 9 14.5 6 20 6C25.5 6 30 9 30 15H10Z" fill="#CBD5E1" stroke="#0A0C0B" strokeWidth="1.8" />
          {/* Wings */}
          <path d="M10 14L4 7L7 16Z" fill="#F8FAFC" stroke="#0A0C0B" strokeWidth="1.4" />
          <path d="M30 14L36 7L33 16Z" fill="#F8FAFC" stroke="#0A0C0B" strokeWidth="1.4" />
          {/* Lightning Eyes */}
          <rect x="14" y="19" width="3.5" height="3.5" rx="1" fill="#38BDF8" />
          <rect x="22.5" y="19" width="3.5" height="3.5" rx="1" fill="#38BDF8" />
          {/* Beard */}
          <path d="M12 26H28L25 32H15L12 26Z" fill="#D97706" stroke="#0A0C0B" strokeWidth="1.2" />
        </g>
      )}

      {/* 4: HULK */}
      {id === 4 && (
        <g>
          <rect x="8" y="8" width="24" height="26" rx="5" fill="#22C55E" stroke="#0A0C0B" strokeWidth="2" />
          {/* Messy dark hair */}
          <path d="M8 14L11 7L15 11L20 6L25 11L29 7L32 14H8Z" fill="#14532D" stroke="#0A0C0B" strokeWidth="1.5" />
          {/* Heavy brow + angry eyes */}
          <path d="M12 17L18 19M28 17L22 19" stroke="#0A0C0B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="13.5" y="19.5" width="3.5" height="3" fill="#0A0C0B" />
          <rect x="23" y="19.5" width="3.5" height="3" fill="#0A0C0B" />
          {/* Gritted teeth */}
          <rect x="14" y="26" width="12" height="4" rx="1" fill="#FFFFFF" stroke="#0A0C0B" strokeWidth="1.5" />
          <line x1="18" y1="26" x2="18" y2="30" stroke="#0A0C0B" strokeWidth="1" />
          <line x1="22" y1="26" x2="22" y2="30" stroke="#0A0C0B" strokeWidth="1" />
        </g>
      )}

      {/* 5: BLACK PANTHER */}
      {id === 5 && (
        <g>
          {/* Pointed cat ears */}
          <path d="M10 14L11 5L17 11Z" fill="#27272A" stroke="#0A0C0B" strokeWidth="1.6" />
          <path d="M30 14L29 5L23 11Z" fill="#27272A" stroke="#0A0C0B" strokeWidth="1.6" />
          <rect x="9" y="9" width="22" height="25" rx="7" fill="#18181B" stroke="#0A0C0B" strokeWidth="2" />
          {/* Silver vibranium trim */}
          <path d="M14 11L20 15L26 11" stroke="#E2E8F0" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M13 17.5L18 19.5L14 21Z" fill="#F8FAFC" />
          <path d="M27 17.5L22 19.5L26 21Z" fill="#F8FAFC" />
          {/* Tooth necklace */}
          <path d="M14 31L16 34L18 31L20 34L22 31L24 34L26 31" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {/* 6: DOCTOR STRANGE */}
      {id === 6 && (
        <g>
          {/* High crimson cloak collar */}
          <path d="M5 36L8 20L14 26H26L32 20L35 36H5Z" fill="#DC2626" stroke="#0A0C0B" strokeWidth="1.8" />
          {/* Head */}
          <rect x="11" y="9" width="18" height="21" rx="5" fill="#FDE68A" stroke="#0A0C0B" strokeWidth="1.8" />
          {/* Dark hair + silver temples */}
          <path d="M11 14C11 9.5 15 7 20 7C25 7 29 9.5 29 14H11Z" fill="#1E293B" stroke="#0A0C0B" strokeWidth="1.5" />
          <rect x="10.5" y="13" width="2.5" height="5" fill="#CBD5E1" />
          <rect x="27" y="13" width="2.5" height="5" fill="#CBD5E1" />
          {/* Eyes */}
          <rect x="14.5" y="17" width="3" height="3.5" rx="1" fill="#0A0C0B" />
          <rect x="22.5" y="17" width="3" height="3.5" rx="1" fill="#0A0C0B" />
          {/* Goatee */}
          <path d="M17 24H23L20 29L17 24Z" fill="#1E293B" />
          {/* Eye of Agamotto */}
          <circle cx="20" cy="33" r="3.2" fill="#EAB308" stroke="#0A0C0B" strokeWidth="1.2" />
          <circle cx="20" cy="33" r="1.4" fill="#22C55E" />
        </g>
      )}

      {/* 7: DEADPOOL */}
      {id === 7 && (
        <g>
          <rect x="9" y="6" width="22" height="28" rx="9" fill="#DC2626" stroke="#0A0C0B" strokeWidth="2" />
          {/* Black eye patches */}
          <path d="M11 14L18.5 17.5L17 24L11 22Z" fill="#18181B" stroke="#0A0C0B" strokeWidth="1.2" />
          <path d="M29 14L21.5 17.5L23 24L29 22Z" fill="#18181B" stroke="#0A0C0B" strokeWidth="1.2" />
          {/* Sharp white squint eyes */}
          <path d="M12.5 17.5L17 19L13 20.5Z" fill="#FFFFFF" />
          <path d="M27.5 17.5L23 19L27 20.5Z" fill="#FFFFFF" />
        </g>
      )}
    </svg>
  );
}
