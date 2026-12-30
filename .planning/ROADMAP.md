# Roadmap: GitSee

**Overview:** Five incremental phases taking GitSee from a pure TypeScript Git engine to a playful multiplayer Git & GitHub game for 3+ friends. Every phase ends with committed small steps and a working screen before starting the next feature.

> **Updated 2026-12-29:** Reflects current `main` (`d211028`, 80/80 tests passing) and adds three requested design pillars from [docs/design.md](../docs/design.md) and [AGENTS.md](../AGENTS.md): **File Explorer with Live Editor**, **Top-Right Profile Menu**, and **Playful Visual Style**. Kept local-first (`\$0`, no cloud tools required).

## Phases

- [x] **Phase 1: Engine** — Pure TypeScript simulated Git engine, parser, typed events, `v1` commands, input sanitization, friendly errors, and Vitest suite (80/80 passing).
- [~] **Phase 2: Visual Board & Playful Workspace** — Five-zone SVG + Motion animated board (*done*), **plus** File Explorer with Live Editor, Top-Right Profile Menu, and Playful Visual Style polish.
- [ ] **Phase 3: Quests and Predict First** — Playable *Predict First*, expanded *Team Quests*, *Command Race*, *Chaos Events*, hints, and progression.
- [~] **Phase 4: Multiplayer Rooms** — Swappable `RoomTransport` + local 3-tab `BroadcastChannel` room sync & starter conflict quest (*done*). Profile-menu room controls + optional future online backend when ready.
- [ ] **Phase 5: GitHub Features and Polish** — Interactive GitHub PR/review/merge/conflict UI drawer, multiplayer GitHub quests, onboarding, responsive polish, and accessibility audit.

---

## Phase Details

### Phase 1: Engine *(Completed on `main`)*
**Goal:** Build the zero-UI, deterministic, fully tested TypeScript Git engine implementing the `v1` CLI commands and input sanitization.
**Requirements:** `ARCH-01..04`, `ENG-01..08`
**Status:** Complete — `init`, `config`, `status`, `diff`, `add`, `commit -m`, `log`, `restore`, `restore --staged`, `stash` suite, `branch`, `switch`, `switch -c`, `merge` (ff/3-way/conflict), `remote add`, `clone`, `fetch`, `pull`, `push`, `push -u`, `gh` commands, and `src/engine/sanitize.ts` (**80/80 tests passing**).

### Phase 2: Visual Board & Playful Workspace *(Next Up)*
**Goal:** Evolve the working five-zone board into a joyful, uncluttered workspace with a real File Explorer, live editor, top-right Profile Menu, and cohesive sticker-book visual polish.
**Depends on:** Phase 1
**Requirements:** `ARCH-05`, `UI-01..05`
**Done already:**
1. Five-zone SVG + Motion board (**Working Folder**, **Staging Area**, **Local Repo**, **Stash**, **Remote**) driven strictly by `events[]`.
2. Terminal input with quick chips, history, formatted inline explanations, friendly errors, **Replay**, and **Slow-mo (0.3×)**.
3. Basic single-file `README.md` editor modal.

**Planned additions:**
1. **File Explorer with Live Editor:** Browse all Working Folder files (including `.gitignore`d `.env`), create new files with safe name validation, see live `getFileStatus()` badges flip as you edit, and resolve merge conflicts inline (**Keep HEAD** / **Keep incoming** / **Keep both lines**).
2. **Profile Menu at Top Right:** Compact avatar pill opening a popover for display name, avatar color, room code/copy-invite/join/leave controls, Slow-mo default, and Reset—decluttering the top bar and board header.
3. **Playful Visual Style:** Cohesive daylight drafting-table / sticker-book theme (warm dot-grid parchment, crisp ink borders, pastel zone palettes, bouncy Motion springs, expressive status stickers, micro-celebrations on commits/quest clears, and full `prefers-reduced-motion` + mobile responsiveness).

### Phase 3: Quests and Predict First
**Goal:** Turn the workspace into a playful learning game featuring *Predict First*, multi-step *Team Quests*, *Command Race*, and more *Chaos Events*.
**Depends on:** Phase 2
**Requirements:** `GAME-01..05`
**Done already:** Starter 4-step **Team Quest: Ship & Resolve** (with real push rejection + merge conflict) and **Chaos: Teammate edit**.
**Remaining:**
1. *Predict First* quick prompts before animating key/first-seen commands with feedback and streak counter.
2. Curated multi-quest arc validated strictly by repo state predicates (with hints for `reset`/`restore`/`revert`, `fetch`/`pull`, `switch`/`restore`).
3. Playable *Command Race* timer sprint and 2–3 additional *Chaos Events* (dirty switch, diverged pull, accidental direct push).

### Phase 4: Multiplayer Rooms *(Local 3-tab Sync Done)*
**Goal:** Let 3+ friends share one live room, each with their own local repo connected to one shared Remote.
**Depends on:** Phase 3 (for full synced game modes)
**Requirements:** `ARCH-06`, `MP-01..05`
**Done already:** Pure `RoomState`, `RoomTransport` interface, `createMemoryRoomHub`, `createBroadcastTransport` (`BroadcastChannel` + `localStorage` fallback), live 3-tab playthrough verified (`Asha`, `Ben`, `Chloe` in `CREW42`).
**Remaining:**
1. Move room join/invite/leave/roster controls cleanly into the **Top-Right Profile Menu** (keeping a compact active-player strip visible).
2. Sync *Predict First* votes and *Command Race* leaderboard across players.
3. *(Optional later, only when user asks)* Add a live online backend adapter (e.g. Firebase Spark) implementing `RoomTransport`.

### Phase 5: GitHub Features and Polish
**Goal:** Complete the visual GitHub PR collaboration loop and ship a polished, accessible experience.
**Depends on:** Phase 4
**Requirements:** `GH-01..03`, `POL-01..02`
**Success Criteria:**
1. Clickable PR review/merge drawer (open, comment/approve/request changes, merge commit / squash / rebase, resolve conflict) alongside the simulated `gh` commands.
2. `"Local main is behind — pull!"` nudge after merging a PR.
3. Full keyboard navigation, ARIA checks, mobile responsive verification, onboarding polish, and up-to-date `README.md`.

## Progress

| Phase | Status | Notes |
| --- | --- | --- |
| 1. Engine | Done | All `v1` commands + sanitization (80/80 tests) |
| 2. Visual Board & Playful Workspace | In progress | Next: File Explorer + Live Editor, Profile Menu, Playful Style |
| 3. Quests and Predict First | Partial | Starter Team Quest + Chaos edit done; Predict First & Race next |
| 4. Multiplayer Rooms | Partial | Local 3-tab sync done; Profile Menu integration & online adapter optional |
| 5. GitHub Features and Polish | Not started | PR UI drawer, onboarding, accessibility & mobile polish |

---
*Roadmap updated: 2026-12-29*
