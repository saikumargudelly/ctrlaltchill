# Technical Design Document (TDD) — Architecture

## 1. System Overview
CtrlAltChill uses a **Host-Authoritative** multiplayer architecture backed by Next.js App Router API routes (`/api/room/[code]` and `/api/room/[code]/events`) and Upstash Redis REST (with an in-memory `globalThis` fallback for local development).

```mermaid
flowchart LR
  H["Host Browser (useRoomSync)"] -->|"POST CREATE_OR_SYNC_HOST"| API["/api/room/[code]"]
  G["Guest Browser (useRoomSync)"] -->|"POST GUEST_ACTION"| API
  API -->|"HSET / RPUSH"| REDIS[("Upstash Redis (bom1 / ap-south-1)")]
  API -->|"PUBLISH ctrlaltchill:events:CODE"| PUB["Upstash Pub/Sub"]
  PUB -->|"SSE /subscribe"| SSE["/api/room/[code]/events"]
  SSE -->|"event: sync"| H
  SSE -->|"event: sync"| G
  H <-->|"BroadcastChannel (same browser)"| G
```

## 2. Deployment & Runtime (`vercel.json`, `RoomShell.tsx`)
- **Region Pinning:** `vercel.json` sets `"regions": ["bom1"]` (Mumbai) to co-locate serverless functions with Upstash Redis (`ap-south-1`).
- **Code Splitting:** All 9 cartridges in `RoomShell.tsx` are lazy-loaded via `next/dynamic(() => import(...), { ssr: false })` with a `LOADING CARTRIDGE...` LCD fallback so each game compiles into its own async chunk.
- **Audio:** `src/lib/audio.ts` synthesizes all SFX (button clicks, dice rolls, parabolic hops, capture thuds, home fanfare, slam alerts) using the Web Audio API with zero external audio assets.

## 3. Real-Time Sync Engine (`src/hooks/useRoomSync.ts`)
- **Two-Way SSE (`EventSource`):** Both Host and Guest open `EventSource('/api/room/' + code + '/events')` while `document.visibilityState === 'visible'` and user activity is within the `90_000ms` idle cutoff.
- **55s Recycle:** The server closes SSE streams at `55_000ms` with `event: recycle` before Vercel's `maxDuration = 60` timeout; clients reconnect cleanly after `150ms` without triggering error fallbacks.
- **Adaptive Polling Fallback:**
  - SSE healthy: `4000ms` safety-net poll.
  - SSE disconnected: `750ms` (`<8s`) → `1800ms` (`8–25s`) → `3000ms` (`>25s`) → `6000ms` (tab hidden).
  - Request timeout: `4500ms` via `AbortController`.
- **Anti-Rollback:** `localVersionRef` and `pendingPostCountRef` ensure stale `GET` responses never overwrite newer local mutations, while `INBOX` events still wake the Host poll immediately.
- **Same-Browser Tab Sync:** `BroadcastChannel('ctrlaltchill-room-' + code)` provides instant local tab synchronization alongside server sync.
