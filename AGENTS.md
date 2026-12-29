# AGENTS.md — GitSee

Rules and conventions for anyone (human or AI agent) working in **GitSee**.

## Identity & Scope

- Project name is **GitSee** (`gitsee`), never "Git Crew".
- Reference docs:
  - [docs/commands.md](docs/commands.md) — everyday Git commands & GitHub actions (`v1`, `v2`, `reference-only`).
  - [docs/design.md](docs/design.md) — product design, UX pillars, and visual style.
  - [.planning/ROADMAP.md](.planning/ROADMAP.md) — phased plan and progress.
- Keep the repo **simple and local-first** (`\$0`, no cloud accounts required). Do not add Firebase configs, CI SaaS files, or paid tools unless the user explicitly asks.

## Stack

- React 19, TypeScript (strict), Vite 6
- SVG + Motion (`motion/react`)
- Vitest 3
- Cross-tab multiplayer via `BroadcastChannel` (`localStorage` fallback) behind `RoomTransport`

## Architecture & Security Rules (Non-Negotiable)

1. **Pure engine (`src/engine/`):** Zero React, DOM, `window`, `document`, or `motion` imports. Keep logic deterministic (no `Math.random()` or `Date.now()` inside engine commands/reducers).
2. **Command contract:** Every command returns `{ ok, command, newState, events[], explanation }` (with `error: { message, hint }` and unchanged `newState === state` on failure).
3. **Simulated Git only:** Never execute real shell commands, `child_process`, `eval`, or `new Function` from user input.
4. **Events drive UI:** React components render state and animate `events[]` only—never duplicate Git status/merge rules inside UI components (use `getFileStatus()`).
5. **Input safety:** Sanitize player names, room codes, commit messages, file names, and validate all incoming room messages with `src/engine/sanitize.ts`. Never use `dangerouslySetInnerHTML`.
6. **Event compatibility:** Do not break existing `EngineEvent` shapes (`FILE_COPIED`, `FILE_IGNORED`, `ERROR`, etc.) without asking the user first.

## UI & UX Standards

- **File Explorer with Live Editor:** Always compute file badges from `getFileStatus()`, validate new file names safely, cap file sizes, and keep conflict-resolution actions (`Keep HEAD`, `Keep incoming`, `Keep both lines`) clear and beginner-friendly.
- **Profile Menu (top right):** Player name, avatar color, room code/invite/leave, and preferences (Slow-mo default, Reset) belong in the top-right profile popover—avoid crowding the main header bar.
- **Playful visual style:** Daylight drafting-table / sticker-book feel (warm dot-grid parchment, crisp dark-ink outlines, pastel 5-zone palette, bouncy Motion springs, sticker pills, micro-celebrations).
- **Copy & accessibility:** One-line plain-English explanations, formatted inline code chips (no raw backticks in rendered UI), keyboard navigation, ARIA labels, strong contrast, and `<MotionConfig reducedMotion="user">`.

## Workflow

1. Plan before big UI/architecture changes and show the plan when asked.
2. Work in **small steps**, commit after each step, and show a working screen before adding the next feature.
3. Every new command or security helper needs **Vitest tests**.
4. Before finishing any code change, run:
   ```bash
   npm test
   npm run build
   ```
