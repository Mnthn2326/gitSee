# GitSee — Design Doc

> **Status:** Active plan (updated 2026-12-29). Current baseline on `main` (`d211028`) ships the pure TS `v1` engine, 5-zone animated board, Replay, Slow-mo (0.3×), local 3-tab rooms (`BroadcastChannel`), starter Team Quest with merge conflict, input sanitization, and **80/80** passing Vitest tests.

## 1. Product Vision

**GitSee** is a playful multiplayer web game that teaches Git and GitHub by animating every simulated command across five zones:

1. **Working Folder** — files on disk (editable live in the File Explorer)
2. **Staging Area** — snapshot box lined up for the next commit
3. **Local Repo** — `.git` commit graph, branches, and `HEAD`
4. **Stash** — temporary shelf for parked work
5. **Remote** — shared `origin` repository (GitHub branches & PRs)

## 2. Core Principles & Safety

- **Pure simulated engine:** `src/engine/` has zero React, DOM, or UI imports and never executes shell commands from user input.
- **Event-driven UI:** Every command returns `{ ok, command, newState, events[], explanation }` (plus a friendly `{ message, hint }` error with unchanged state). The UI only animates `events[]`.
- **Simple first:** Local-first (`npm run dev`, zero cloud accounts required). Cloud services (Firebase, external scanners) are only added when explicitly requested.
- **Safe multiplayer inputs:** Player names, room codes, commit messages, and incoming room messages are sanitized and schema-validated via `src/engine/sanitize.ts`.

## 3. New Planned UX Pillars (Before Next Code Changes)

### 3.1 File Explorer with Live Editor
Replace the single `"Edit README.md"` popup button with an integrated **File Explorer + Live Editor** panel docked beside or cleanly below the board:
- **Explorer tree/list:** Shows every file in `working` (plus ignored files like `.env` with a subtle shield icon), displaying its live Git status pill computed strictly by `getFileStatus(state, file)` (`Untracked`, `Modified`, `Staged`, `Re-edit`, `Conflict`, `Ignored`, `Clean`).
- **Create & quick actions:** Add a new file (e.g. `notes.txt`, `app.js`), switch between files with one click, and highlight conflicted files in rose when a merge conflict happens.
- **Live editor pane:** Monospace editor updating `working[file]` cleanly so players immediately see `Clean → Modified` (or `Staged → Re-edit`) badges flip in the explorer and **Working Folder** zone.
- **Conflict helper:** When `<<<<<<<` / `=======` / `>>>>>>>` markers exist, show clear inline actions: **Keep HEAD**, **Keep incoming**, or **Keep both lines**, plus a prompt guiding players to run `git add <file>` → `git commit`.
- **Guardrails:** File names are validated/sanitized (no path traversal `..`, control characters, or prototype keys); file size capped at `16 KB` matching `sanitize.ts`.

### 3.2 Top-Right Profile Menu
Move player identity, room controls, and preferences out of the crowded inline bar into a crisp **Profile Menu button at the top right** (keeping the main screen focused on the board, quest strip, and terminal):
- **Trigger pill:** Shows colored avatar dot/initials + sanitized player name (and tiny room dot when inside a room).
- **Menu popover contents:**
  - **Identity:** Edit display name (max 18 chars, sanitized), pick avatar color from the palette, and keep `git config user.name` in sync if desired.
  - **Crew Room:** Show room code, online player count, **Copy invite link**, **Join / Switch room**, or **Leave room**.
  - **Preferences:** **Slow-mo (0.3×)** default toggle, **Reduced motion** notice, and **Reset demo** button.
- **Accessibility:** Full keyboard open/close (`Enter`, `Escape`), outside-click dismiss, ARIA `aria-expanded` / `role="menu"`, and proper focus return.

### 3.3 Playful Visual Style
Lean into a joyful **daylight drafting-table / sticker-book** personality rather than sterile dark-mode developer tooling:
- **Canvas & texture:** Warm parchment background with subtle dot-grid texture, crisp dark-ink outlines (`#182230`), soft tactile drop shadows, and generous rounded corners.
- **Distinct zone personalities:** Five cheerful pastel-and-border palettes (amber **Working Folder**, emerald **Staging Area**, sky **Local Repo**, violet **Stash**, coral **Remote**) so learners instantly connect each color to its Git zone.
- **Expressive motion & micro-celebrations:** Bouncy spring physics via Motion (`motion/react`), tactile button press/hover lifts, sticker-style status pills (`Untracked`, `Staged`, `Conflict`), playful `.gitignore` shield shake, `Pull first!` bounce on rejected push, and confetti/glow celebration when completing a **Team Quest**.
- **Readability first:** Friendly plain-English copy, formatted inline code chips (never raw backticks), crisp WCAG-friendly contrast, responsive layout down to mobile widths, and full `prefers-reduced-motion` support.

## 4. Planned Game Pillars (Still Ahead)

- **Predict First:** Prompt players to predict which zone(s)/outcome change before animating key or first-seen commands.
- **Team Quests:** Multi-quest starter arc using state-based predicates (local basics → branching/merging → conflict resolution → GitHub PR review & merge).
- **Command Race:** Timed sprint from identical starting states to a goal state.
- **Chaos Events:** Playful disruptions (teammate edit on `main`, dirty working tree before `switch`, diverged pull) with safe recovery hints.

## 5. Open Decisions (Confirm When Ready)

- **5th zone:** Confirm keeping **Stash** as zone 5 (current default).
- **Session flow:** Core **Team Quests** containing **Chaos Events** + **Command Race** bursts vs. separate lobby modes.
- **Layout of File Explorer:** Side-by-side drawer on desktop (stacked below board on mobile) vs. collapsible bottom split panel next to the terminal.
