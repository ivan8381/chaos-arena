# Chaos Arena Online — alpha 0.1

This is the first online-ready project build, based on Chaos Arena 1.4.8.

## Included
- Existing single-player mode with Easy / Medium / Hard bot difficulty.
- Private rooms with six-character codes and a six-player cap.
- Public matchmaking: starts immediately at 4 players, or after 30 seconds with whoever has joined.
- WebSocket server relays player positions and punch events.
- Host can start a private room once at least 2 players are present.

## Run locally
Requires Node.js 20+.

```bash
npm install
npm start
```

Open http://localhost:3000 in two or more browser windows/devices on the same network. For friends outside your network, deploy this folder to a Node.js host that supports persistent WebSocket connections and HTTPS/WSS.

## Important alpha note
This is the first multiplayer foundation, not a fully authoritative competitive netcode yet. Movement/avatar synchronization and basic punch events are connected. Grab/throw, power-up ownership/effects, knockouts, match results, reconnection handling, and server-side anti-cheat still need to be synchronized before calling it a finished public release.
