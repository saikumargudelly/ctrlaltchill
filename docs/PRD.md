# Product Requirements Document (PRD) — CtrlAltChill

## 1. Product Overview
**CtrlAltChill** is a zero-login, real-time multiplayer retro arcade for **2–5 players** (with optional AI bots for solo or short-handed tables). Players create or join a 4-character room code on mobile (`360px+`) or desktop browsers and switch seamlessly across **9 game cartridges** (`CART-01` through `CART-09`) without leaving the room.

- **Target Audience:** Friends playing together remotely or in-person across mobile (4G/5G) and desktop Wi-Fi.
- **Core Value Proposition:** Instant room creation, no accounts or downloads, 1-click invite links, and a cohesive late-1990s / early-2000s handheld hardware aesthetic.

## 2. Cartridge Roster (`src/config/games.ts`)

| Code | ID | Title | Category | Players | Core Mechanic |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `CART-01` | `snakes` | Snakes & Ladders | Board | `2–5P` | 10×10 zig-zag race, exact-100 finish, 3×6 forfeit, snake/ladder hops |
| `CART-02` | `ludo` | Ludo | Board | `2–5P` | 52-tile outer loop + 5-tile home stretch, 8 safe squares, exact-57 entry |
| `CART-03` | `uno` | UNO | Cards | `2–5P` | 108-card deck, Wild/+4, UNO call & 2-card catch penalty |
| `CART-04` | `dots` | Dots & Boxes | Strategy | `2–5P` | 5×5 dots (4×4 boxes), box completion grants bonus turn |
| `CART-05` | `connect4` | Connect 4 Sprint | Strategy | `2–5P` | 7×6 gravity grid, 4-in-a-row win, strict human turn lock |
| `CART-06` | `bingo` | Notebook Bingo | Board | `2–5P` | 5×5 `1–25` grid, sequential `B-I-N-G-O` line cutting |
| `CART-07` | `sos` | SOS Grid | Strategy | `2–5P` | Adaptive `6×6` (`2–3P`) / `8×8` (`4–5P`) grid, `S-O-S` chains + bonus turn |
| `CART-08` | `donkey` | Donkey / Gadidha | Cards | `2–5P` | 52-card suit-shedding, `♠A` lead, off-suit `THULLA` hit |
| `CART-09` | `mahabharata` | Mahabharata Chits | Strategy | `3–5P` | Clockwise 4-chit passing, 4-of-a-kind match & center slam race |

## 3. Midnight Titanium & Phosphor LCD Design System
All views (`src/app/globals.css`, `src/app/page.tsx`, `RoomShell.tsx`, and all 9 cartridges) strictly follow a late-90s / early-2000s hardware aesthetic:

- **Color Tokens:**
  - `#181A1F` — Gunmetal dot-grid backdrop
  - `#262930` — Chiseled hardware panels (`2px` outset/inset bevels)
  - `#121513` — Recessed CRT/LCD status screens & inputs
  - `#8CE070` — Phosphor green (active turn, `● ONLINE`, `● READY` LED)
  - `#E5A93B` — Cartridge amber (selected slot, waiting states, warnings)
  - `#E6E9F0` — Primary text | `#9AA2B2` — Secondary labels (dim slate reserved for disabled states)
  - `#EAE6DC` — Retro ivory playing card stock (`DonkeyCards.tsx`) with `#181A1F` (`♠ ♣`) and `#D13438` (`♥ ♦`)
- **Strict Visual Bans:** No generic AI gradients, no glassmorphism/backdrop blur, no cluttered nested card boxes.
- **Tactile Ergonomics:** `2px` chiseled bevels, `active:translate-y-[1px]` press depression, `>= 40px` mobile touch targets, zero horizontal overflow down to `360px` width.

## 4. Functional Scope
- **Home Launcher (`src/app/page.tsx`):** Nickname input, 8 Marvel-themed avatar swatches (`Avatar.tsx`), Create Room / Join Room code input with inline LCD validation, and interactive 9-cartridge boot selector.
- **Invite Profile Gate (`src/app/room/[code]/page.tsx`):** Guests arriving via `/room/[CODE]` without a confirmed session profile (`hasConfirmedProfile`) are prompted with `JOIN_ROOM.EXE` to pick a nickname and avatar before connecting.
- **Room Shell & Live Turn HUD (`src/components/shell/RoomShell.tsx`):**
  - Header: `UNWIND` branding + `● ONLINE` status, compact `[ ◀ ] [ CART-XX | SWITCH GAME ▾ ] [ ▶ ]` cartridge slot, Room Code copy/share, Sound mute toggle, and two-tap `[ EXIT ]` button.
  - HUD: Active turn indicator (`● YOUR TURN` in `#8CE070` or `⏳ WAITING: [NAME]` in `#E5A93B`), 30s synced turn countdown (`turnStartedAt`), player readiness badges, Host `[ × ]` Kick button, `[ ? ]` Quick Rules modal, and Table Chat drawer.
  - Keyboard shortcuts: `Alt+[` / `Alt+]` for Host cartridge cycling (avoiding browser `Alt+ArrowLeft/Right` navigation conflicts).
