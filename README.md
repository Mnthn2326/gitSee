# GitSee

A playful multiplayer web game that teaches Git and GitHub by animating every simulated command across five zones: **Working Folder**, **Staging Area**, **Local Repo**, **Stash**, and **Remote**.

## Architecture

- **Pure TypeScript Git engine (`src/engine/`):** Zero React/DOM/UI imports. Every command returns `{ ok, command, newState, events[], explanation }` (plus a friendly `error: { message, hint }` leaving state unchanged).
- **Simulated only:** Never runs real shell commands from user input. Shell operators (`;`, `&&`, `||`, `|`, backticks, `$()`) are rejected safely in `src/engine/parser.ts`.
- **Event-driven UI (`src/components/`):** React + SVG + Motion (`motion/react`) animate only `events[]`. Includes **Replay** and **Slow-mo (0.3×)** controls.
- **Swappable multiplayer transport (`src/multiplayer/transport.ts`):** Syncs only validated commands and canonical room state via `RoomTransport`. Uses `BroadcastChannel` (with `localStorage` fallback) out of the box so 3+ tabs at `http://localhost:5173/?room=CREW42&player=Asha` play together with zero backend setup.

## Local Development

```bash
npm install
npm run dev
npm test       # Vitest suite
npm run build  # TypeScript check + Vite production build
```

## Security & Hardening

- React JSX and SVG `<text>` auto-escape player names, branch names, file names, and commit messages.
- `src/engine/sanitize.ts` strips ASCII control and Unicode bidi/zero-width characters, enforces max lengths, rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`), and validates every incoming `RoomMessage` before state updates.
- `database.rules.json` locks Firebase Realtime Database to authenticated users (`auth != null`, Anonymous Auth), enforces per-player write ownership (`auth.uid === $uid`), append-only feed entries, strict field lengths/patterns, and default-deny at root.
- `firebase.json` serves `dist/` with SPA rewrites, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and a strict Content Security Policy.

## Deploying to Firebase Hosting

1. Create a Firebase project with **Anonymous Authentication**, **Realtime Database**, and **Hosting** enabled.
2. Copy `.env.example` to `.env.local` and fill in your web app config.
3. Run:

```bash
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting,database
```
