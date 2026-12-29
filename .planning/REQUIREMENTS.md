# Requirements: Git Crew

**Defined:** 2026-12-29
**Core Value:** Teach Git and GitHub to 3+ friends through a playful, simulated, animated game where every command visibly transforms **Working Folder → Staging Area → Local Repo → Remote**.

## v1 Requirements

All `v1` command behaviors and beginner mistakes trace directly to [docs/commands.md](../docs/commands.md).

### Architecture & Quality Bar

- [ ] **ARCH-01**: Pure TypeScript Git engine in its own module with zero React/DOM/UI imports.
- [ ] **ARCH-02**: Every command handler returns `{ newState, events[], explanation }` on success, or a friendly structured error (with `hint` and unchanged state) on failure.
- [ ] **ARCH-03**: Simulated Git only—no `child_process`, shell execution, or eval of user input anywhere.
- [ ] **ARCH-04**: Every implemented command has Vitest tests covering happy path, event emissions, explanation string, and friendly error cases.
- [ ] **ARCH-05**: UI renders strictly from engine state and animates `events[]` (no duplicate Git rules in React components).
- [ ] **ARCH-06**: Multiplayer transport syncs only commands and canonical state through a clean interface (local in-memory adapter + Firebase adapter).

### Phase 1 — Pure Git Engine (`v1` Local + Remote Simulation)

- [ ] **ENG-01**: Core data model for **WF** (files, tracked/untracked, conflict markers), **ST** (index snapshot), **LR** (commits DAG, refs, `HEAD`, `origin/*` tracking refs, config), and **RM** (remote refs, basic repo/PR structures) with deterministic IDs for testing & multiplayer.
- [ ] **ENG-02**: Safe command parser supporting quoted arguments and rejecting unknown/unsupported/shell-injection inputs with friendly hints.
- [ ] **ENG-03**: Setup & Config `v1` commands: `git init`, `git clone <url>`, `git config user.name / user.email`.
- [ ] **ENG-04**: Basic Snapshotting `v1` commands: `git status`, `git add <file>`, `git add .`, `git diff`, `git commit -m "<msg>"`, `git restore <file>`, `git restore --staged <file>`.
- [ ] **ENG-05**: Branching & Merging `v1` commands: `git branch` / `git branch <name>`, `git switch <name>`, `git switch -c <name>`, `git merge <branch>` (fast-forward, 3-way merge, and merge conflict state + resolution via `git add` + `git commit`).
- [ ] **ENG-06**: History `v1` command: `git log` (`--oneline --graph` structured graph data).
- [ ] **ENG-07**: Sharing & Syncing `v1` commands: `git remote add <name> <url>`, `git fetch <remote>`, `git pull`, `git push`, `git push -u <remote> <branch>` (including non-fast-forward rejection).
- [ ] **ENG-08**: Typed `EngineEvent` union covering every visual transition (zone copies, commit creation, `HEAD`/branch moves, merge/conflict sparks, fetch/push arcs, errors/rejections).

### Phase 2 — Visual Board (Working Local Screen)

- [ ] **UI-01**: Four-zone SVG board clearly distinguishing **Working Folder**, **Staging Area**, **Local Repo** (including local `main` vs `origin/main` tracking refs), and **Remote**.
- [ ] **UI-02**: Event-driven Motion choreography animating every `v1` local/remote `EngineEvent` cleanly and sequentially (with replay/reduced-motion support).
- [ ] **UI-03**: Command input bar (plus quick-action chips for discoverability), one-line plain-English explanation banner, and friendly error toast/card grounded in beginner mistakes.
- [ ] **UI-04**: Editable simulated file cards in **WF** so players can modify/create files and resolve conflict markers interactively.
- [ ] **UI-05**: Commit graph SVG layout showing branches, `HEAD` pin, merge parents, and remote-tracking labels without overlapping nodes.

### Phase 3 — Quests, Predict First, Command Race & Chaos Events

- [ ] **GAME-01**: **Predict First** mechanic prompting players to predict affected zone(s)/outcome before animating key or first-seen commands, then revealing the animated truth with feedback.
- [ ] **GAME-02**: **Team Quests** framework with state-based goal checkers (no fragile command-string matching) and a curated starter arc covering `init/add/commit`, branching/switching, merging & conflicts, and `fetch/pull/push`.
- [ ] **GAME-03**: **Command Race** mini-round mechanic timing players from identical starting repos to a target state.
- [ ] **GAME-04**: **Chaos Events** engine hooks that inject playful, realistic Git surprises (e.g., remote moved ahead, dirty working folder before switch, competing line edit conflict, accidental direct-push attempt) with safe recovery explanations.
- [ ] **GAME-05**: Progress, score/streak display, and hint drawer (drawing from `docs/commands.md` mental-model distinctions: `reset` vs `restore` vs `revert`, `fetch` vs `pull`, `switch` vs `restore` vs legacy `checkout`).

### Phase 4 — Multiplayer Rooms (Firebase for 3+ Friends)

- [ ] **MP-01**: Room lobby to create/join a room by code with player avatars, display names, ready states, and support for 3+ concurrent players.
- [ ] **MP-02**: Room transport interface with a deterministic in-memory adapter (for Vitest/local multi-tab simulation) and a Firebase adapter (Realtime Database or Firestore — decided during Phase 4 planning).
- [ ] **MP-03**: Per-player local repo state synced with a canonical shared Remote repo so real concurrent pushes, `rejected (non-fast-forward)`, fetches, and conflicts occur naturally.
- [ ] **MP-04**: Real-time room feed showing teammates' commands, animations/status indicators, *Predict First* votes, *Team Quest* progress, *Command Race* leaderboard, and *Chaos Event* triggers.
- [ ] **MP-05**: Reconnect/late-join resilience and host/turn handling (plus graceful offline/unconfigured-Firebase fallback notice).

### Phase 5 — GitHub Features & Polish

- [ ] **GH-01**: Simulated GitHub Remote actions (`v1` from `docs/commands.md`): Create repository, Open Pull Request, Review PR (comment / approve / request changes), Merge PR (merge commit / squash & merge / rebase & merge), and Resolve merge conflict on GitHub.
- [ ] **GH-02**: Visual PR card, diff preview, review verdict badges, and `"Local main is behind — pull!"` nudge after merging on GitHub.
- [ ] **GH-03**: Multiplayer GitHub quests combining local branch/push + teammate PR review + merge + local `pull` cleanup.
- [ ] **POL-01**: Onboarding flow, responsive layout, keyboard navigation, accessibility (`prefers-reduced-motion`, ARIA labels, contrast), and polished copy across all explanations & friendly errors.
- [ ] **POL-02**: End-to-end smoke verification, clean build check, and documented Firebase setup instructions in `README.md`.

## v2 Requirements (Deferred Beyond Initial 5 Phases)

Tracked in `docs/commands.md` (39 `v2` commands/actions):
- Undo/rewrite & safety: `git commit --amend`, `git reset --soft/--mixed/--hard`, `git revert`, `git reflog`, `git rebase`, `git rebase -i`, `git cherry-pick`, `git stash` suite
- Intermediate files/branches/inspection: `git add -p`, `git commit -am`, `git diff --staged/HEAD`, `git rm`/`--cached`, `git mv`, `git clean`, `git branch -d/-D`, `git switch --detach`, `git tag`, `git show`, `git blame`
- Intermediate remotes/GitHub: `git pull --rebase`, `git push --force-with-lease`, `git push --tags`, Fork & Sync fork, Draft PR, Close/Reopen PR, Revert merged PR, Issues & closing keywords (`Closes #N`), Branch protection rules, GitHub Actions CI checks, Releases & tags, Delete remote branch

## Out of Scope

- Executing real `git` or shell commands from user input (violates core safety rule).
- Full Git plumbing internals (packfiles, SHA-1 zlib storage, GPG signing, email patches, submodules, worktrees).
- Authentication/accounts or persistent public user profiles beyond lightweight room nicknames.
- `reference-only` commands (22 entries in `docs/commands.md`) — surfaced as educational tooltips only if helpful.

## Traceability

| Requirement | Phase | Status |
| --- | --- | --- |
| ARCH-01..ARCH-06 | Phase 1 (enforced across all phases) | Pending |
| ENG-01..ENG-08 | Phase 1 | Pending |
| UI-01..UI-05 | Phase 2 | Pending |
| GAME-01..GAME-05 | Phase 3 | Pending |
| MP-01..MP-05 | Phase 4 | Pending |
| GH-01..GH-03 | Phase 5 | Pending |
| POL-01..POL-02 | Phase 5 | Pending |

---
*Requirements defined: 2026-12-29*
*Last updated: 2026-12-29 after `/gsd-new-project` initialization*
