# Git Crew

## What This Is

**Git Crew** is a playful, multiplayer web game for 3+ friends learning Git and GitHub together by visually animating every command across the four zones of a repository (**Working Folder → Staging Area → Local Repo → Remote**).

## Core Value

Players *see* what every Git command and GitHub action actually changes—never memorizing magic incantations—through event-driven animations, plain-English one-line explanations, friendly error messages, and collaborative game loops (**Predict First**, **Team Quests**, **Command Race**, and **Chaos Events**).

## Source Documents

- [docs/commands.md](../docs/commands.md) — **present & authoritative**: 86 everyday Git commands and GitHub actions (25 `v1`, 39 `v2`, 22 `reference-only`) mapped to WF/ST/LR/RM, beginner mistakes, and suggested SVG + Motion animations.
- `docs/design.md` — **missing** at initialization time (brainstorming paused after Question 1; open game-design choices are listed below and flagged in `STATE.md` so nothing is assumed as finalized).
- `AGENTS.md` — **missing** at initialization time.

## Technical Stack & Constraints

- **Frontend:** React, TypeScript, Vite
- **Animation:** SVG with Motion (`motion`)
- **Multiplayer rooms:** Firebase (behind a swappable room transport interface so local/offline play and tests work without live credentials)
- **Testing:** Vitest
- **Architecture rule:** The Git engine is pure TypeScript with **zero UI code**. Every command returns `{ newState, events[], explanation }` (or a friendly structured error leaving state unchanged). The UI only animates `events[]`. Multiplayer only syncs commands and state.
- **Safety rule:** Git is completely simulated. **Never** run real shell commands from user input.
- **Per-command bar:** Every implemented command must ship with:
  1. Vitest unit tests
  2. Event-driven animation
  3. One-line plain-English explanation
  4. Friendly error message(s) for common beginner mistakes
- **Workflow rule:** Work in small steps, commit after each step, and show a working screen before adding the next feature.

## Core Pillars

1. **Predict First** — Prompts players to predict which zone(s) / refs change before animating key commands.
2. **Team Quests** — Shared collaborative missions that teach real team workflows (branching, merging, PRs, resolving conflicts).
3. **Command Race** — Playful speed sprints to reach a target repo state.
4. **Chaos Events** — Surprise disruptions (e.g. a teammate pushing first, diverged `main`, dirty working tree, conflict) that turn beginner mistakes into memorable lessons.

## Open Design Questions (Pending `docs/design.md`)

- **Session structure:** Separate lobby modes vs. one blended party-game match vs. core co-op *Team Quests* with *Chaos Events* and *Command Race* bursts inside it.
- **Repo ownership model:** Per-player local repos (WF/ST/LR) connected to a shared Remote (RM) vs. shared single repo.
- **Command input UX:** Free-text terminal emulator vs. guided command chips/buttons vs. hybrid.
- **Scoring & failure handling:** Co-op win/loss stakes, hints, streak points, and how wrong *Predict First* answers behave.
- **Visual theme & sound:** Art direction, avatars, player color palette, and optional audio cues.

## Key Decisions

| Decision | Rationale | Outcome |
| --- | --- | --- |
| Pure TS simulated Git engine returning `{ newState, events[], explanation }` | Guarantees testability, deterministic multiplayer sync, zero shell-injection risk, and decoupled animations | Locked (user requirement) |
| 5-phase roadmap: (1) engine, (2) visual board, (3) quests & Predict First, (4) multiplayer rooms, (5) GitHub features & polish | Builds and validates the pure engine and working screen before multiplayer and GitHub layers | Locked (user requirement) |
| Authoritative command scope lives in `docs/commands.md` | Grounded in `git-scm.com` and `docs.github.com` (25 `v1`, 39 `v2`, 22 `reference-only`) | Locked (user requirement) |
| Swappable room transport abstraction before Firebase | Keeps local development, unit tests, and working screens runnable before live Firebase config is supplied | Proposed default (pending review) |

---
*Last updated: 2026-12-29 after `/gsd-new-project` initialization*
