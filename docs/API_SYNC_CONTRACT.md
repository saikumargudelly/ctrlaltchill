# API & Real-Time Sync Contract

## 1. Room State & Action Endpoint (`src/app/api/room/[code]/route.ts`)
All responses include `Cache-Control: no-store, max-age=0`.

### `GET /api/room/[code]?sinceVersion=N&lastInboxId=X&playerId=P`
- **No-Op Fast Path:** Reads only `meta` + `inbox` tail. If `meta.version <= sinceVersion` and no new `inbox` items exist after `lastInboxId`, returns `{ exists: true, unchanged: true, version, hostAlive }`.
- **Full Sync:** Otherwise returns `{ exists: true, version, state, inbox, hostAlive }`.
- **Background Presence (`after()`):** Updates `ctrlaltchill:room:${code}:seen` for `playerId` (throttled to `15_000ms`) and runs `CAS_SWEEP_LUA` to evict guests inactive for `> 35_000ms`.

### `POST /api/room/[code]`
| `action` | Sender | Behavior & Response |
| :--- | :--- | :--- |
| `CREATE_OR_SYNC_HOST` | Host | Merges existing non-bot players (excluding `removedPlayerIds`/`kickedPlayerIds`), bumps `version`, publishes `STATE` |
| `GUEST_ACTION` | Guest | Handles `JOIN_REQUEST` atomically on server; appends other payloads to `:inbox`, publishes `INBOX` (or `STATE` on join) |
| `LEAVE_ROOM` | Any | Removes `playerId`, adds to `removedPlayerIds`, migrates Host to next human or deletes room if 0 humans remain |
| `KICK_PLAYER` | Host | Removes `targetPlayerId`, adds human targets to `removedPlayerIds` + `kickedPlayerIds`, clamps turn index |
| `HEARTBEAT` | Any | Refreshes `seen` timestamp for `playerId` |
| `CLAIM_HOST` | Guest | Promotes `newHostId` to Host and publishes `STATE` |

## 2. SSE Stream Endpoint (`src/app/api/room/[code]/events/route.ts`)
- **`GET /api/room/[code]/events`:** `maxDuration = 60`.
- Subscribes to `ctrlaltchill:events:${code}` via Upstash REST `/subscribe/` (or `globalThis.__ctrlAltChillEventBus` locally).
- **Emitted Frames:**
  - `event: sync\ndata: {"type":"STATE"|"INBOX","version":N}\n\n`
  - `event: recycle\ndata: {}\n\n` (sent at `55_000ms` to close cleanly before Vercel's 60s limit)

## 3. Client Reconciliation (`src/hooks/useRoomSync.ts`)
- **Monotonic Version Guard:** Incoming `GET` snapshots with `version <= localVersionRef.current` are ignored while `pendingPostCountRef.current > 0`, except when `inbox` contains unprocessed guest items for the Host.
- **Role Transition:** When a Guest is promoted to Host (`state.hostId === selfId`), the Guest `EventSource` closes and the Host `EventSource` opens cleanly.
