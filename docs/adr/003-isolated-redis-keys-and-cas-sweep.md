# ADR-003: Isolated Redis Keys & Lua CAS Stale-Player Sweep

- **Status:** Accepted
- **Context:** Storing `meta`, `state`, `inbox`, and `lastSeen` in a single JSON blob caused `GET`-vs-`POST` race conditions where background `after()` presence writes could revert concurrent dice rolls or card plays.
- **Decision:** Split room storage into `ctrlaltchill:room:${code}` (`HASH`: `meta`, `state`), `:inbox` (`LIST`), and `:seen` (`HASH`), and run stale-guest eviction (`> 35_000ms`) via `CAS_SWEEP_LUA` so sweeps only commit if `meta.version` has not changed.
- **Consequences:** Zero lost moves from presence updates, ~60-byte `unchanged: true` fast-path `GET` responses, and automatic `WRONGTYPE` recovery for legacy string keys.
