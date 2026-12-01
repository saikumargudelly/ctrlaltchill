'use client';

import type { AvatarId } from '@/types/game';

interface AvatarProps {
  id: AvatarId;
  size?: number;
  className?: string;
}

const PALETTES: Record<
  AvatarId,
  { bg: string; face: string; accent: string; accessory: 'glasses' | 'headphones' | 'cap' | 'beanie' | 'sparkles' | 'cat' | 'visor' | 'beret' }
> = {
  0: { bg: '#F59E0B', face: '#FEF3C7', accent: '#1E293B', accessory: 'glasses' },
  1: { bg: '#FB7185', face: '#FFE4E6', accent: '#312E81', accessory: 'headphones' },
  2: { bg: '#34D399', face: '#ECFDF5', accent: '#064E3B', accessory: 'cap' },
  3: { bg: '#A78BFA', face: '#F3E8FF', accent: '#3B0764', accessory: 'beanie' },
  4: { bg: '#38BDF8', face: '#E0F2FE', accent: '#0C4A6E', accessory: 'visor' },
  5: { bg: '#FBBF24', face: '#FFFBEB', accent: '#78350F', accessory: 'cat' },
  6: { bg: '#F472B6', face: '#FDF2F8', accent: '#831843', accessory: 'beret' },
  7: { bg: '#2DD4BF', face: '#F0FDFA', accent: '#134E4A', accessory: 'sparkles' },
};

export function Avatar({ id, size = 40, className = '' }: AvatarProps) {
  const p = PALETTES[id] ?? PALETTES[0];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 rounded-xl border-2 border-slate-900 shadow-[2px_2px_0px_#000] ${className}`}
      aria-label={`Avatar ${id + 1}`}
    >
      <rect width="40" height="40" rx="8" fill={p.bg} />
      {/* Subtle retro grid */}
      <path d="M0 20H40M20 0V40" stroke="white" strokeOpacity="0.14" strokeWidth="1" />

      {/* Head */}
      <rect x="9" y="11" width="22" height="21" rx="6" fill={p.face} stroke="#0F172A" strokeWidth="2" />

      {/* Eyes */}
      <rect x="14" y="18" width="3.5" height="4.5" rx="1.5" fill="#0F172A" />
      <rect x="22.5" y="18" width="3.5" height="4.5" rx="1.5" fill="#0F172A" />

      {/* Blush */}
      <rect x="11.5" y="23" width="3" height="1.8" rx="0.9" fill="#FB7185" fillOpacity="0.55" />
      <rect x="25.5" y="23" width="3" height="1.8" rx="0.9" fill="#FB7185" fillOpacity="0.55" />

      {/* Chill Smile */}
      <path d="M17 25.5C18.5 27.2 21.5 27.2 23 25.5" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />

      {/* Accessories */}
      {p.accessory === 'glasses' && (
        <g stroke="#0F172A" strokeWidth="1.8">
          <rect x="12.5" y="17" width="6.5" height="5.5" rx="1.5" fill="#38BDF8" fillOpacity="0.25" />
          <rect x="21" y="17" width="6.5" height="5.5" rx="1.5" fill="#38BDF8" fillOpacity="0.25" />
          <line x1="19" y1="19.5" x2="21" y2="19.5" />
        </g>
      )}

      {p.accessory === 'headphones' && (
        <g>
          <path d="M7 21V16C7 9.9 12.8 5 20 5C27.2 5 33 9.9 33 16V21" stroke={p.accent} strokeWidth="3" strokeLinecap="round" />
          <rect x="5" y="17" width="4.5" height="9" rx="2" fill={p.accent} />
          <rect x="30.5" y="17" width="4.5" height="9" rx="2" fill={p.accent} />
        </g>
      )}

      {p.accessory === 'cap' && (
        <g>
          <path d="M9 14C9 9.5 13.5 6.5 20 6.5C26.5 6.5 31 9.5 31 14H9Z" fill={p.accent} stroke="#0F172A" strokeWidth="1.8" />
          <rect x="19" y="12" width="15" height="3.2" rx="1.6" fill={p.accent} stroke="#0F172A" strokeWidth="1.5" />
        </g>
      )}

      {p.accessory === 'beanie' && (
        <g>
          <path d="M9 14C9 8.5 13.5 5.5 20 5.5C26.5 5.5 31 8.5 31 14H9Z" fill={p.accent} stroke="#0F172A" strokeWidth="1.8" />
          <rect x="8" y="12" width="24" height="4" rx="2" fill="#DDD6FE" stroke="#0F172A" strokeWidth="1.6" />
          <circle cx="20" cy="4.5" r="2.2" fill="#DDD6FE" stroke="#0F172A" strokeWidth="1.4" />
        </g>
      )}

      {p.accessory === 'visor' && (
        <rect x="11.5" y="16.5" width="17" height="5.5" rx="2.5" fill={p.accent} fillOpacity="0.85" stroke="#0F172A" strokeWidth="1.6" />
      )}

      {p.accessory === 'cat' && (
        <g>
          <path d="M10 13L12 6L17 11Z" fill={p.accent} stroke="#0F172A" strokeWidth="1.5" />
          <path d="M30 13L28 6L23 11Z" fill={p.accent} stroke="#0F172A" strokeWidth="1.5" />
        </g>
      )}

      {p.accessory === 'beret' && (
        <g>
          <ellipse cx="19" cy="9.5" rx="11" ry="4.2" fill={p.accent} stroke="#0F172A" strokeWidth="1.6" />
          <line x1="19" y1="5.3" x2="19" y2="3.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      )}

      {p.accessory === 'sparkles' && (
        <g fill="#FEF08A" stroke="#0F172A" strokeWidth="1">
          <path d="M32 7L33 10L36 11L33 12L32 15L31 12L28 11L31 10Z" />
          <circle cx="8" cy="9" r="2" />
        </g>
      )}
    </svg>
  );
}
