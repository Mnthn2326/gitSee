# GitSee

A playful web game that teaches Git and GitHub by animating every simulated command across five zones: **Working Folder**, **Staging Area**, **Local Repo**, **Stash**, and **Remote**.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173/`.

To try a local 3-player room in separate browser tabs (no cloud account needed):
- `http://localhost:5173/?room=CREW42&player=Asha`
- `http://localhost:5173/?room=CREW42&player=Ben`
- `http://localhost:5173/?room=CREW42&player=Chloe`

## Commands

```bash
npm test       # Run Vitest unit tests
npm run build  # Type-check and build dist/
```

## How It Works

- **Pure TypeScript Git engine (`src/engine/`):** Simulated Git with zero UI imports and zero shell execution. Every command returns `{ newState, events[], explanation }` (plus a friendly error on mistakes).
- **Animated SVG board (`src/components/`):** Uses Motion to animate events returned by the engine, with **Replay** and **Slow-mo (0.3×)** controls.
- **Safe multiplayer rooms (`src/multiplayer/`):** Syncs validated commands and canonical remote state across browser tabs via `BroadcastChannel`.
- **Command reference:** See [docs/commands.md](docs/commands.md).
