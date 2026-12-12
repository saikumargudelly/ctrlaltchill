# CtrlAltChill Documentation Suite

Complete technical and functional documentation for **CtrlAltChill**, derived directly from the live codebase.

| Document | Purpose | Target Audience |
| :--- | :--- | :--- |
| [PRD.md](./PRD.md) | Product requirements, 9-cartridge roster, Midnight Titanium & Phosphor LCD design system, and UX flows | Product, Design, Engineering |
| [FDD_GAME_RULES.md](./FDD_GAME_RULES.md) | Functional design and exact rules, win conditions, and AI bot logic for `CART-01` through `CART-09` | Engineering, QA |
| [TDD_ARCHITECTURE.md](./TDD_ARCHITECTURE.md) | System architecture, Next.js App Router structure, lazy loading, and real-time sync engine | Engineering |
| [DATA_SCHEMA.md](./DATA_SCHEMA.md) | TypeScript interfaces, Redis Hash/List/PubSub key layout, TTLs, and `localStorage`/`sessionStorage` keys | Engineering, Ops |
| [API_SYNC_CONTRACT.md](./API_SYNC_CONTRACT.md) | `/api/room/[code]` REST contract, `/api/room/[code]/events` SSE frames, and client state reconciliation | Engineering |
| [RUNBOOK_OPS.md](./RUNBOOK_OPS.md) | Deployment (`bom1`), Upstash Redis setup, `WRONGTYPE` recovery, quota guards, and troubleshooting | Ops, Engineering |
| [QA_TEST_MATRIX.md](./QA_TEST_MATRIX.md) | Automated unit tests (`roomHud.test.ts`), manual multiplayer test matrix, and build verification | QA, Engineering |
| [ADR-001](./adr/001-host-authoritative-sync.md) | Host-authoritative state machine vs. peer-to-peer mesh | Engineering |
| [ADR-002](./adr/002-upstash-sse-and-quota-guards.md) | Upstash REST SSE Pub/Sub + 55s recycle + 90s idle / hidden-tab quota guards | Engineering, Ops |
| [ADR-003](./adr/003-isolated-redis-keys-and-cas-sweep.md) | Isolated Redis keys (`meta`/`state`/`inbox`/`seen`) and Lua CAS stale-player sweep | Engineering |
| [ADR-004](./adr/004-reload-safe-presence-vs-exit.md) | Reload-safe presence (`35s` sweep) vs. explicit two-tap `[ EXIT ]` and Host `[ × ]` Kick | Engineering, Product |
