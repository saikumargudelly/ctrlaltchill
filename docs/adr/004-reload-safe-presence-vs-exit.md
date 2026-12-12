# ADR-004: Reload-Safe Presence vs. Explicit Exit & Kick

- **Status:** Accepted
- **Context:** Immediately removing a player on `beforeunload` breaks page refreshes, while never removing disconnected players leaves ghost seats that stall turn-based games.
- **Decision:** Distinguish accidental reloads from intentional exits:
  - **Reloads:** Preserved via `sessionStorage` player ID + `unwind_host_room`, with a `35_000ms` stale-guest sweep (`STALE_PLAYER_MS`) for truly abandoned tabs.
  - **Explicit Exit / Kick:** Two-tap `[ EXIT ]` (`LEAVE_ROOM`) and Host `[ × ]` (`KICK_PLAYER`) immediately remove the player, record their ID in `removedPlayerIds` (and `kickedPlayerIds`), clamp the active turn index, migrate Host if needed, or delete the room if 0 humans remain.
- **Consequences:** Smooth page refreshes without ghost seats or resurrected kicked players.
