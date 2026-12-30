# Phase Plan — Issue #10: Strict Flag Rejection, `git add -A`, and `git commit -am`

> **Status:** Planned (awaiting approval before implementation). Grounded in the read-only Swarm flag audit by `audit-core` and `audit-collab`.
> **Constraints:** Pure `src/engine/` (zero UI/DOM/`Math.random()`/`Date.now()`), unchanged `EngineEvent` shapes, `newState === state` on every error, strict Superpowers TDD (failing test first), `npm test && npm run build` green.

## 1. Swarm Flag Audit Summary

Both auditors confirmed every existing command already returns `newState === state` on error paths, **but many commands silently ignore unsupported flags or treat them as positional arguments**:

| File | Command | Current Gap |
| --- | --- | --- |
| `add.ts` | `git add` | No flag parsing (`-A`, `--all`, `-u`, `-p` treated as filenames). `args.includes('.')` silently ignores other tokens and unknown flags. Single-file path doesn't block `conflicted`. |
| `basics.ts` | `git init` | `_args` completely ignored. |
| `basics.ts` | `git config` | Only filters `--global`; trailing flags fold into config value (e.g. `user.name Ada --local` saves `"Ada --local"`). |
| `basics.ts` | `git status` | `_args` completely ignored (`-s`, `--short`, `-b`). |
| `basics.ts` | `git diff` | Strips all `arg.startsWith('-')`, so `git diff --staged` silently diffs unstaged Working vs Staging. |
| `basics.ts` | `git commit` | Only reads `-m`/`--message`; **silently ignores** `-a`, `--all`, `--amend`, `--no-verify`, unknown flags, and extra positionals. `git commit -am "msg"` drops `-am` and `"msg"`. `-m` consumes the next token even if it's a flag. |
| `basics.ts` | `git log` | Only checks `--oneline`, `--graph`; silently ignores `-n 5`, `--all`, `--stat`, etc. |
| `undoStash.ts` | `git restore` | Rejects unknown flags before `--`, but `.` silently ignores other targets. |
| `undoStash.ts` | `git stash` | Mostly strict; `-m` consumes the next token even if it's a flag. |
| `branching.ts` | `git branch` | No flags supported; `git branch -x` fails as invalid branch name instead of unknown option. |
| `branching.ts` | `git switch` | Only checks `args[0]` for `-c`/`--create`; extra flags fail on arg count. |
| `branching.ts` | `git merge` | Only checks `args[0]` for leading `-`; extra flags fail on arg count. |
| `remoteGithub.ts` | `git remote` | Silently ignores extra args after `-v` and `add <name> <url>`; treats `add -f url` as remote name `-f`. |
| `remoteGithub.ts` | `git clone` | Treats `--bad` as remote URL (`remote.url="--bad"`); ignores extra args. |
| `remoteGithub.ts` | `git fetch` / `git pull` | Treats `--all` / `--rebase` / `--prune` as remote/branch names; ignores extra args. |
| `remoteGithub.ts` | `git push` | **High risk:** silently ignores `--force`, `-f`, `--force-with-lease`, `--tags`, `--delete`, `--bad` and pushes anyway. |
| `remoteGithub.ts` | `gh repo create` | Silently ignores all `-*` flags (`--public`, `--private`, etc.) and extra args. |
| `remoteGithub.ts` | `gh pr create` | Silently ignores unknown flags (`--draft`, etc.) and extra args; `--title --body` consumes `--body` as title. |
| `remoteGithub.ts` | `gh pr review` | Silently ignores unknown flags & extra args; conflicting verdicts silently resolve by `if/else` precedence; `parseInt("1abc", 10)` accepts `1`. |
| `remoteGithub.ts` | `gh pr merge` | Silently ignores unknown flags (`--auto`, `--delete-branch`, etc.); `--merge` not explicitly checked; conflicting flags pick `--squash` over `--rebase`. |
| `remoteGithub.ts` | `gh pr resolve` | Silently ignores all flags & extra args; `parseInt` accepts trailing junk. |
| `registry.ts` | metadata | Minor doc gaps: `git fetch` omits `[<branch>]`, `gh pr create` omits `-t`/`--head`/`-H`/`--base`/`-B`, `gh pr review` omits `--body`/`-b`. |

## 2. Proposed Execution Waves

### Wave 1 — Shared Pure Flag Helper & Strict Rejection
1. **Create `src/engine/flags.ts`** (pure helper, zero UI imports):
   - Parse boolean flags, value flags (`--flag val`, `--flag=val`, `-m val`, `-mval`), optional combined short flags, and `--` end-of-options separator.
   - Return structured error `{ ok: false, message, hint }` for:
     - unknown flags (before `--`),
     - missing/flag-looking flag values (e.g. `git commit -m --amend`),
     - unexpected extra positional arguments,
     - mutually exclusive flags (e.g. `gh pr merge 1 --squash --rebase`, multiple PR review verdicts).
   - Helper `parseStrictPrId(raw: string): number | null` matching `/^\d+$/`.
2. **Apply across commands in priority order (TDD per file):**
   - `remoteGithub.ts`: `git push` (critical — stop silently running `--force`/`--tags`!), `git clone`, `git fetch`, `git pull`, `git remote`, and all `gh` subcommands (add explicit `--merge` to `gh pr merge`).
   - `basics.ts`: `git diff`, `git status`, `git init`, `git log`, `git config`, `git commit` (reject unknown flags, `--amend`, etc., and prevent `-m` swallowing flags).
   - `add.ts`, `undoStash.ts`, `branching.ts`: consistent unknown-option errors and reject trailing unknown flags even when `.` is present.
3. **Note on existing errors:** Preserve `newState === state` on every failure; never alter `EngineEvent` shapes.
4. **Tests:** New `src/engine/__tests__/flags.test.ts` + targeted tests in `basics.test.ts`, `add.test.ts`, `branching.test.ts`, `remoteGithub.test.ts`, `undoStash.test.ts`.

### Wave 2 — `git add -A` / `git add --all`
1. **Behavior:**
   - Support `git add -A` and `git add --all` using the same safe staging logic as `git add .` (stages `untracked`, `modified`, `staged-modified` files in `state.working`; respects `.gitignore` with `FILE_IGNORED`; skips `conflicted` files).
   - Reject unsupported flags (`-p`, `-u`, `--dry-run`, `--bad`) with `newState === state`, even if `.` or `-A` is also passed.
   - Decide & test tracked deletions: keep out of scope for Wave 2 unless explicitly requested (matches current `git add .` behavior).
2. **Registry update:** Update `git add` syntax in `src/engine/registry.ts` to `git add <file> | git add . | git add -A`.
3. **Tests:** Extend `src/engine/__tests__/add.test.ts` (happy path for `-A` and `--all`, ignored `.env`, skipped conflicted file, unknown flag rejection with `newState === state`, mixed `-A` + unknown flag rejection).

### Wave 3 — `git commit -am` / `git commit -a -m`
1. **Behavior:**
   - Support:
     - `git commit -am "<msg>"`
     - `git commit -am"<msg>"`
     - `git commit -a -m "<msg>"`
     - `git commit --all -m "<msg>"`
   - **Tracked files only:** A file counts as tracked iff it exists as an own property in `getHeadSnapshot(state)` (or already in `state.staging`) and is not in `state.ignored`.
   - Never stage or commit `untracked` files. If untracked files exist, note in the one-line `explanation` that untracked files were left unstaged (reinforcing the mental model from `docs/commands.md`).
   - Block committing with `newState === state` when:
     - message is missing/empty or `-m` is followed by another flag,
     - no tracked file is staged or modified (and not completing a merge),
     - unresolved conflict exists.
   - Emit existing `FILE_COPIED` (for auto-staged modified tracked files, or keep event contract clean — confirm during Wave 3) followed by `COMMIT_CREATED`. Zero `EngineEvent` shape changes.
2. **Registry & doc sync:**
   - Update `git commit` syntax in `src/engine/registry.ts` to `git commit [-a] -m "<message>"`.
   - Fix minor syntax doc gaps found by `audit-collab` (`git fetch [<remote>] [<branch>]`, `gh pr create` flags, `gh pr review --body`/`-b`).
3. **Tests:** Extend `src/engine/__tests__/basics.test.ts`:
   - `git commit -am "msg"` commits modified tracked file AND leaves untracked file untouched in Working Folder.
   - `git commit -a -m "msg"` and `git commit --all -m "msg"` match `-am` behavior.
   - `git commit -am "msg"` fails with `newState === state` when only untracked files exist.
   - `git commit -am` (missing message) and `git commit -ax "msg"` (unknown flag) fail with `newState === state`.
   - Ignored files (`.env`) are never committed by `-am`.

## 3. Verification Checklist
- [ ] Failing test written first for each behavior (Superpowers TDD).
- [ ] `src/engine/` purity check clean (no React/DOM/`motion`/`Math.random()`/`Date.now()`).
- [ ] `src/engine/types.ts` (`EngineEvent`) untouched.
- [ ] `npm test` passes across all test files.
- [ ] `npm run build` (`tsc --noEmit && vite build && vite build --ssr server/index.ts --outDir dist-server`) passes.
