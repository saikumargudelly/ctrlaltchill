# QA & Test Matrix (`QA_TEST_MATRIX.md`)

## 1. Automated Unit Tests (`src/lib/__tests__/roomHud.test.ts`)
- **`toggleReady()`:** Verifies player readiness state toggles cleanly without mutating unrelated players.
- **`connect4` Turn Indexing:** Verifies turn index wrapping and strict human-only turn progression.
- **Synced Countdown:** Verifies `turnStartedAt`-anchored 30s countdown calculation stays consistent across clients and page reloads.
- **Run Command:** `npx tsx --test src/lib/__tests__/roomHud.test.ts` (or `npm test` if configured).

## 2. Manual Multiplayer & Cartridge Verification Matrix

| Area | Test Case | Expected Result |
| :--- | :--- | :--- |
| **Invite Gate** | Open `/room/[CODE]` in Incognito | `JOIN_ROOM.EXE` modal prompts for nickname & avatar before connecting |
| **3–5P Roster** | Join 3rd & 4th players from mobile + desktop | All players appear in Active Players; zero lost seats |
| **Exit / Kick** | Two-tap `[ EXIT ]` or Host `[ × ]` Kick | Player removed immediately; Host migrates if Host exits; room deletes if 0 humans |
| **Reload** | Refresh Host or Guest tab | Player re-claims seat cleanly without creating duplicate `Guest` |
| **CART-01 Snakes** | Roll `5` from square `97` | Token holds at `97` (`NEED EXACT 3`); zero backward bounce |
| **CART-02 Ludo** | Token at `54` rolls `5` | Token blocked; turn passes if no other valid moves |
| **CART-05 Connect 4** | 2 human players in room | Zero AI bots spawned; each human clicks their own column |
| **CART-06 Bingo** | Complete 2 intersecting lines at once | Two letters cut (`B`, `I`) in order; SVG strike-through drawn |
| **CART-08 Donkey** | Play off-suit card on active trick | `THULLA` triggers immediately; highest `ledSuit` player picks up trick |
| **CART-09 Chits** | 2 humans + auto-filled bots | 4 participants dealt `chitsPerSet` chits; legend matches active count |
| **Mobile 360px** | Inspect Home + RoomShell + all 9 games at `360px` | Zero horizontal overflow; `>= 40px` touch targets |
