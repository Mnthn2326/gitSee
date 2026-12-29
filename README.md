# GitSee

A playful web game that teaches Git and GitHub by animating every simulated command across five zones: **Working Folder**, **Staging Area**, **Local Repo**, **Stash**, and **Remote**.

## Run on Your Local Network (LAN)

```bash
npm install
npm run build
npm start
```

The Node server binds to `0.0.0.0:3000`, creates one multiplayer room automatically, and prints:
- The generated **room code**
- Your **Local** and **LAN** URLs (`http://<your-ip>:3000`)
- A scannable **QR code** in the terminal (also shown inside the **Room** panel)

Friends on the same Wi-Fi just scan the QR code or open the LAN address, enter their name, pick a colour, and click **Join Room**. No accounts or cloud services required.

## Development

```bash
npm start      # Serve built app + WebSocket room server (in one terminal)
npm run dev    # Start Vite dev server (proxies /api and /ws to localhost:3000)
npm test       # Run Vitest unit tests
npm run build  # Type-check and build dist/ + dist-server/
```

## How It Works

- **Pure TypeScript Git engine (`src/engine/`):** Simulated Git with zero UI imports and zero shell execution. Every command returns `{ newState, events[], explanation }` (plus a friendly error on mistakes).
- **Local Node + WebSocket server (`server/`):** Serves `dist/`, creates one room on startup, validates every WebSocket message, deduplicates player names, reconnects players after a refresh, and generates the LAN QR code.
- **Animated SVG board (`src/components/`):** Uses Motion to animate events returned by the engine, with **Replay**, **Slow-mo (0.3×)**, and the searchable **Manual** panel.
- **Command reference:** See [docs/commands.md](docs/commands.md).
