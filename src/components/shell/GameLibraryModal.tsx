'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { GAME_CATALOG, type GameCatalogEntry, type GameCategory } from '@/config/games';
import type { ActiveGame } from '@/types/game';
import { audioEngine } from '@/lib/audio';

interface GameLibraryModalProps {
  open: boolean;
  activeGame: ActiveGame;
  isHost: boolean;
  onClose: () => void;
  onSelectGame: (game: ActiveGame) => void;
  onRequestGame: (entry: GameCatalogEntry) => void;
}

const CATEGORIES: ('All' | GameCategory)[] = ['All', 'Board', 'Cards', 'Strategy', 'Arcade'];

export function GameLibraryModal({
  open,
  activeGame,
  isHost,
  onClose,
  onSelectGame,
  onRequestGame,
}: GameLibraryModalProps) {
  const [category, setCategory] = useState<'All' | GameCategory>('All');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_CATALOG.filter((g) => {
      if (category !== 'All' && g.category !== category) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.code.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.shortTagline.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="retro-panel flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden bg-[#262930]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Game Library"
      >
        {/* Classic Metallic Title Bar */}
        <div className="retro-titlebar flex h-[26px] shrink-0 items-center justify-between px-2.5">
          <span className="truncate font-pixel text-[10px] uppercase tracking-wider text-[#E6E8EC]">
            GAME_LIBRARY.SYS — SELECT CARTRIDGE
          </span>
          <button
            type="button"
            onClick={onClose}
            className="retro-btn flex h-4 w-4 items-center justify-center text-[#E6E8EC]"
            aria-label="Close library"
          >
            <X className="h-3 w-3" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col gap-2 border-b-2 border-[#101216] bg-[#21242B] p-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-3">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiPop(500);
                    setCategory(cat);
                  }}
                  className={`px-2 py-1 font-pixel text-[9px] uppercase ${
                    active ? 'retro-btn-amber font-bold' : 'retro-btn text-[#C2C7D0]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="retro-well flex items-center gap-1.5 px-2 py-1 sm:w-52">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#8CE070]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter cartridges..."
              className="w-full bg-transparent font-mono text-xs text-[#8CE070] placeholder-[#4B584E] focus:outline-none"
            />
          </div>
        </div>

        {/* Scrollable Cartridge Grid */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {filteredGames.length === 0 ? (
            <div className="retro-well p-6 text-center font-pixel text-[10px] uppercase text-[#8C93A0]">
              NO CARTRIDGES MATCH &quot;{query}&quot;
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGames.map((entry) => {
                const isInserted = entry.id === activeGame;

                return (
                  <div
                    key={entry.id}
                    onClick={() => {
                      if (isInserted) {
                        onClose();
                        return;
                      }
                      if (isHost) {
                        audioEngine.playUiPop(580);
                        onSelectGame(entry.id);
                        onClose();
                      }
                    }}
                    className={`flex flex-col justify-between overflow-hidden border-b-2 border-l-2 border-r-2 border-t-2 bg-[#1D2026] transition ${
                      isInserted
                        ? 'border-b-[#101216] border-l-[#8CE070] border-r-[#101216] border-t-[#8CE070]'
                        : isHost
                        ? 'cursor-pointer border-b-[#0D0F12] border-l-[#3E434F] border-r-[#0D0F12] border-t-[#3E434F] hover:bg-[#232730]'
                        : 'border-b-[#0D0F12] border-l-[#3E434F] border-r-[#0D0F12] border-t-[#3E434F]'
                    }`}
                  >
                    {/* Top Colored Cartridge Grip Stripe */}
                    <div
                      className="h-2 w-full border-b border-[#101216]"
                      style={{ backgroundColor: entry.accentHex }}
                    />

                    <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold text-[#9DA5B4]">
                            {entry.code}
                          </span>
                          {isInserted ? (
                            <span className="border border-[#354739] bg-[#1B261E] px-1.5 py-0.5 font-pixel text-[8px] text-[#8CE070]">
                              ● INSERTED
                            </span>
                          ) : (
                            <span className="border border-[#343942] bg-[#121513] px-1.5 py-0.5 font-mono text-[9px] text-[#E5A93B]">
                              {entry.playersLabel}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-1.5 font-pixel text-xs font-bold text-[#E6E8EC]">
                          {entry.title}
                        </h3>
                        <p className="mt-1 text-[11px] leading-snug text-[#9DA5B4]">
                          {entry.shortTagline}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#2E323B] pt-2">
                        <span className="font-pixel text-[8px] uppercase text-[#6B7280]">
                          {entry.category}
                        </span>
                        {isInserted ? (
                          <span className="font-pixel text-[8px] uppercase text-[#8CE070]">
                            ACTIVE
                          </span>
                        ) : isHost ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              audioEngine.playUiPop(580);
                              onSelectGame(entry.id);
                              onClose();
                            }}
                            className="retro-btn-amber px-2 py-0.5 font-pixel text-[8px] uppercase"
                          >
                            LOAD ROM
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              audioEngine.playUiPop(520);
                              onRequestGame(entry);
                              onClose();
                            }}
                            className="retro-btn px-2 py-0.5 font-pixel text-[8px] uppercase text-[#E5A93B]"
                          >
                            REQUEST GAME
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="flex items-center justify-between border-t-2 border-[#101216] bg-[#21242B] px-3 py-1.5 text-[10px] text-[#8C93A0]">
          <span>
            {isHost
              ? 'HOST MODE: Click any cartridge to load for all players.'
              : 'GUEST MODE: Request a cartridge to ping the Host in chat.'}
          </span>
          <span className="hidden font-pixel text-[8px] sm:inline">[ESC] CLOSE</span>
        </div>
      </div>
    </div>
  );
}
