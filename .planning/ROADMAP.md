# Roadmap: Git Crew

**Overview:** Five incremental phases taking Git Crew from a rock-solid pure TypeScript Git engine to a playful multiplayer Git & GitHub game for 3+ friends. Every phase ends with committed small steps and a working screen before starting the next feature.

> **Note:** `docs/design.md` was not yet created when this roadmap was initialized. Before planning Phase 3 (quests/Predict First/Chaos) and Phase 4 (rooms), confirm the open gameplay choices tracked in `.planning/STATE.md` (or finish `docs/design.md` during `/gsd-discuss-phase`).

## Phases

- [ ] **Phase 1: Engine** — Pure TypeScript simulated Git engine, parser, typed events, `v1` local/remote commands, friendly errors, and Vitest suite.
- [ ] **Phase 2: Visual Board** — React + Vite + SVG + Motion four-zone animated board rendering and animating engine events with a working local screen.
- [ ] **Phase 3: Quests and Predict First** — Playable *Predict First*, *Team Quests*, *Command Race*, *Chaos Events*, hints, and progression on top of the board.
- [ ] **Phase 4: Multiplayer Rooms** — Firebase room sync (behind a swappable transport interface) for 3+ friends sharing a Remote with per-player local repos.
- [ ] **Phase 5: GitHub Features and Polish** — Simulated GitHub PR/review/merge/conflict flows, multiplayer GitHub quests, accessibility, onboarding, and release polish.

---

## Phase Details

### Phase 1: Engine
**Goal:** Build the zero-UI, deterministic, fully tested TypeScript Git engine implementing the `v1` CLI commands from `docs/commands.md`.
**Depends on:** Nothing (first phase)
**Requirements:** `ARCH-01`, `ARCH-02`, `ARCH-03`, `ARCH-04`, `ENG-01`, `ENG-02`, `ENG-03`, `ENG-04`, `ENG-05`, `ENG-06`, `ENG-07`, `ENG-08`
**Success Criteria (observable):**
1. Project scaffold (`package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`) runs `npm test` cleanly with zero UI coupling inside `src/engine/`.
2. Every `v1` CLI command (`init`, `clone`, `config`, `status`, `add`, `add .`, `diff`, `commit -m`, `restore`, `restore --staged`, `branch`, `switch`, `switch -c`, `merge`, `log`, `remote add`, `fetch`, `pull`, `push`, `push -u`) returns `{ newState, events[], explanation }` or a friendly error without mutating state.
3. Merge conflicts (3-way) and non-fast-forward `push` rejections work deterministically and produce structured recovery hints.
4. No shell execution or dynamic eval exists anywhere in the codebase.

### Phase 2: Visual Board
**Goal:** Deliver the first working interactive screen: a four-zone SVG + Motion board driven strictly by engine `events[]`.
**Depends on:** Phase 1
**Requirements:** `ARCH-05`, `UI-01`, `UI-02`, `UI-03`, `UI-04`, `UI-05`
**Success Criteria (observable):**
1. Players see **Working Folder**, **Staging Area**, **Local Repo** (with `HEAD`, local branches, and `origin/*` tracking refs), and **Remote** side by side.
2. Typing a command or clicking a quick chip animates the exact `events[]` returned by the engine and shows its one-line plain-English explanation.
3. Triggering a beginner mistake displays a friendly error card with a helpful hint without corrupting the board.
4. Users can edit/create simulated files in **WF** and resolve merge conflict markers visually.

### Phase 3: Quests and Predict First
**Goal:** Turn the animated sandbox into a playful learning game featuring *Predict First*, *Team Quests*, *Command Race*, and *Chaos Events*.
**Depends on:** Phase 2
**Requirements:** `GAME-01`, `GAME-02`, `GAME-03`, `GAME-04`, `GAME-05`
**Success Criteria (observable):**
1. *Predict First* pauses key/new commands for a quick zone/outcome prediction, then animates the real result with clear feedback.
2. Players can play through a starter arc of *Team Quests* validated purely by repo state predicates (with hints for `reset`/`restore`/`revert`, `fetch`/`pull`, `switch`/`restore`).
3. A playable *Command Race* sprint and at least 3–4 *Chaos Events* (e.g., remote moved ahead, dirty switch, competing edit conflict) run smoothly and teach recovery.

### Phase 4: Multiplayer Rooms
**Goal:** Enable 3+ friends to join a live room via Firebase, each controlling their own local repo connected to one shared Remote.
**Depends on:** Phase 3
**Requirements:** `ARCH-06`, `MP-01`, `MP-02`, `MP-03`, `MP-04`, `MP-05`
**Success Criteria (observable):**
1. 3+ clients can create/join a room by code, see avatars/readiness, and run commands synced exclusively via commands & canonical state.
2. Two players pushing to the same branch produces a real `rejected (non-fast-forward)` event on the second player's board with a friendly `"Pull first!"` animation.
3. *Predict First* votes, *Team Quest* progress, *Command Race* timer/scoreboard, and *Chaos Events* broadcast live across the room.
4. In-memory transport runs multiplayer tests without Firebase; unconfigured Firebase degrades gracefully with clear setup guidance.

### Phase 5: GitHub Features and Polish
**Goal:** Complete the `v1` GitHub collaboration loop and polish UX, accessibility, and docs so the game feels ready to share with friends.
**Depends on:** Phase 4
**Requirements:** `GH-01`, `GH-02`, `GH-03`, `POL-01`, `POL-02`
**Success Criteria (observable):**
1. Players can create a repo, open a PR, review it (comment/approve/request changes), merge it (merge commit / squash / rebase), and resolve a simple merge conflict on the simulated GitHub Remote panel.
2. Merging a PR notifies teammates whose local `main` is now behind so they can experience `git pull`.
3. Keyboard navigation, `prefers-reduced-motion`, ARIA labels, responsive layout, onboarding, and `README.md` Firebase setup instructions are complete and verified via passing Vitest suite + production build.

## Progress

| Phase | Status | Completed |
| --- | --- | --- |
| 1. Engine | Not started | — |
| 2. Visual Board | Not started | — |
| 3. Quests and Predict First | Not started | — |
| 4. Multiplayer Rooms | Not started | — |
| 5. GitHub Features and Polish | Not started | — |

---
*Roadmap created: 2026-12-29*
