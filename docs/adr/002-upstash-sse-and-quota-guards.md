# ADR-002: Upstash REST SSE Pub/Sub & Quota Guards

- **Status:** Accepted
- **Context:** Vercel serverless instances do not share in-memory `EventTarget` buses, and polling every `750ms` across idle tabs wastes Upstash Redis Free tier commands.
- **Decision:** Use Upstash REST `PUBLISH` (`roomEvents.ts`) + `/subscribe/` SSE (`events/route.ts`) for cross-instance push, paired with:
  1. `55_000ms` server-side `event: recycle` before Vercel's `60s` `maxDuration`.
  2. `90_000ms` client idle cutoff and hidden-tab SSE disconnect (`useRoomSync.ts`).
  3. `4000ms` safety-net poll when SSE is healthy; adaptive backoff (`750ms → 1800ms → 3000ms`) when disconnected.
- **Consequences:** Sub-second move delivery across serverless instances while keeping Redis and Vercel function usage minimal.
