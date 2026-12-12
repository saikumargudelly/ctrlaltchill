# Operations & Deployment Runbook (`RUNBOOK_OPS.md`)

## 1. Deployment Topology
- **Hosting:** Vercel Hobby (`vercel.json` pins functions to `"regions": ["bom1"]`, Mumbai).
- **Database:** Upstash Redis Free (`ap-south-1`, Mumbai) via REST API (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`; also supports `KV_REST_API_URL` / `KV_REST_API_TOKEN`).
- **Local Development:** When Upstash env vars are unset, `route.ts` and `roomEvents.ts` automatically use `globalThis.__ctrlAltChillRoomsV2` and `globalThis.__ctrlAltChillEventBus` with zero configuration.

## 2. Quota & Latency Guards
- **SSE Idle Cutoff:** `useRoomSync.ts` closes `EventSource` after `90_000ms` of user inactivity or when `document.visibilityState === 'hidden'`.
- **55s Stream Recycle:** `events/route.ts` emits `event: recycle` at `55_000ms` so Vercel serverless functions never hit the `60s` hard timeout.
- **No-Op Fast Path:** Unchanged `GET` polls return `{ exists: true, unchanged: true, version, hostAlive }` (~60 bytes) without deserializing `state`.
- **Room TTL:** Every Redis key (`room`, `:inbox`, `:seen`) expires after `1800s` (30 minutes).

## 3. Troubleshooting
- **Legacy `WRONGTYPE` Error:** If a pre-migration Redis `STRING` key exists at `ctrlaltchill:room:${code}`, `route.ts` detects `WRONGTYPE` errors, deletes the legacy key, and returns `{ exists: false }` on `GET` or recreates the `HASH` on `POST`.
- **Stuck Host / Ghost Room:** Guests can click **`[ CLAIM HOST FOR THIS ROOM ]`** on `NET_ERR.EXE` to issue `CLAIM_HOST`, or wait `35_000ms` for `CAS_SWEEP_LUA` to evict disconnected seats.
- **Build & Typecheck:** Run `npx tsc --noEmit` and `npm run build` before deploying to Vercel.
