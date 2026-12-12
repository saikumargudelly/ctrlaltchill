# Data Schema — TypeScript, Redis & Browser Storage

## 1. Core TypeScript Interfaces (`src/types/game.ts`)
- `ActiveGame`: `'snakes' | 'ludo' | 'uno' | 'dots' | 'connect4' | 'bingo' | 'sos' | 'donkey' | 'mahabharata'`
- `AvatarId`: 8 Marvel-themed avatar identifiers (`Avatar.tsx`).
- `Player`: `{ id: string; name: string; avatar: AvatarId; isHost: boolean; isBot?: boolean; score: number; isReady?: boolean }`
- `RoomState`: `{ roomCode: string; hostId: string; activeGame: ActiveGame; players: Player[]; gameState: unknown; chatMessages: ChatMessage[]; turnStartedAt?: number }`
- `GameActionPayload`: Dispatched by Guests via `GUEST_ACTION` or executed directly by Host (`GAME_ACTION`, `SWITCH_GAME`, `CHAT_MESSAGE`, `ADD_BOT`, `REMOVE_BOT`, `JOIN_REQUEST`, `TOGGLE_READY`).

## 2. Redis Key Layout (`src/app/api/room/[code]/route.ts`)
All keys are normalized with `code = code.trim().toUpperCase()` and expire after `ROOM_TTL_SECONDS = 1800` (30 minutes).

| Key Pattern | Redis Type | Fields / Contents | Purpose |
| :--- | :--- | :--- | :--- |
| `ctrlaltchill:room:${code}` | `HASH` | `meta` (`RoomMeta` JSON), `state` (`RoomState` JSON) | Isolates lightweight metadata from full game state |
| `ctrlaltchill:room:${code}:inbox` | `LIST` | JSON `InboxItem`s (`RPUSH`, `LTRIM -30 -1`) | Queues guest actions/chat without locking main state |
| `ctrlaltchill:room:${code}:seen` | `HASH` | `playerId -> epochMsString` | Isolated presence timestamps (`PRESENCE_THROTTLE_MS = 15_000`) |
| `ctrlaltchill:events:${code}` | `PUBSUB` | `{ type: 'STATE' \| 'INBOX', version }` | Cross-instance SSE wakeup channel |

- **`RoomMeta`:** `{ version: number; hostId: string; updatedAt: number; removedPlayerIds: string[]; kickedPlayerIds: string[] }`
- **Local Dev Fallback:** When `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are absent, `globalThis.__ctrlAltChillRoomsV2` (`Map`) and `globalThis.__ctrlAltChillEventBus` mirror the exact same contract in memory.

## 3. Browser Storage (`sessionStorage` / `localStorage`)
- `unwind_player_profile`: Saved player nickname and `AvatarId` (`hasConfirmedProfile` flag).
- `unwind_host_room`: Persists room code for the room creator so page refreshes re-claim Host authority.
- `isRoomCreator:${roomCode}`: Session flag set when clicking **Create Room** on `/`.
- Per-tab `localPlayer.id`: Generated via `crypto.randomUUID()` and stored in `sessionStorage` so multiple tabs/devices never collide.
