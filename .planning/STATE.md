# Project State

## Project Reference

See: `.planning/PROJECT.md` (updated 2026-12-29)
Commands spec: `docs/commands.md` (86 entries: 25 `v1`, 39 `v2`, 22 `reference-only`)
Core value: Teach Git and GitHub to 3+ friends by animating every simulated command across WF → ST → LR → RM.
Current focus: Phase 1 — Engine (ready to discuss/plan)

## Current Position

Phase: 0 of 5 (Project initialized — no code written yet)
Plan: Not started
Status: Ready to start `/gsd-discuss-phase 1` or `/gsd-plan-phase 1` (and optionally finish `docs/design.md` before Phase 3/4)
Last activity: 2026-12-29 — Ran `/gsd-new-project` and created `.planning/` files

## Missing Reference Docs Flagged

- `docs/design.md` does **not** exist yet (brainstorming paused after Question 1).
- `AGENTS.md` does **not** exist yet.

## Open Decisions to Resolve Later (Before Phase 3 / Phase 4)

- **Session structure:** Separate lobby modes vs. blended party match vs. core co-op *Team Quests* containing *Chaos Events* and *Command Race* sprints.
- **Multiplayer repo model:** Default assumption in Phase 4 roadmap is **per-player local repos (WF/ST/LR) + shared Remote (RM)** — confirm before Phase 4 planning.
- **Command input UX:** Free-text terminal vs. guided chips vs. hybrid (default assumption in Phase 2 is hybrid).
- **Firebase product choice:** Realtime Database vs. Firestore (decide during Phase 4 planning; supply project credentials via env vars).

## Accumulated Context

### Decisions

- `docs/commands.md` is grounded in `git-scm.com` and `docs.github.com` (plus Google Developer Knowledge Cloud Git/PR references).
- Strict architecture rule: pure TypeScript Git engine returning `{ newState, events[], explanation }`; UI only animates `events[]`; multiplayer syncs only commands and state.
- Strict safety rule: Git is simulated; never run real shell commands from user input.
- Workflow rule: small steps, commit after each, show a working screen before adding the next feature.

### Blockers / Concerns

- Live Firebase credentials will be needed in Phase 4 (mitigated by building a swappable room transport interface with an in-memory adapter first).

## Session Continuity

Last session: 2026-12-29
Stopped at: Initialized `.planning/` project docs; awaiting user choice to run `/gsd-plan-phase 1` (or finish `docs/design.md` brainstorming first).
