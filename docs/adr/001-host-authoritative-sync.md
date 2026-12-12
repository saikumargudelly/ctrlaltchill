# ADR-001: Host-Authoritative Sync over Peer-to-Peer Mesh

- **Status:** Accepted
- **Context:** Direct WebRTC/PeerJS (`0.peerjs.com`) and public MQTT brokers suffered from mobile CGNAT blocks, `peer-unavailable` errors, and split-brain rosters across Wi-Fi and 4G/5G networks.
- **Decision:** Use a Host-Authoritative model over same-origin Next.js App Router endpoints (`/api/room/[code]`). The Host owns `gameState` resolution and AI bot timers (`isHost === true && activePlayer.isBot === true`), while Guests submit `GUEST_ACTION` payloads to `:inbox`.
- **Consequences:** Eliminates NAT/firewall failures, guarantees deterministic turn validation (`senderId === activeTurnPlayerId`), and enables atomic server-side roster merges.
