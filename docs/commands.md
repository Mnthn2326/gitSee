# Git Crew — Everyday Git Commands & GitHub Actions Reference

This document is the single source of truth for **Git Crew**'s simulated Git engine, event-driven SVG + Motion animations, one-line plain-English explanations, and friendly error messages.

> **Architecture reminder:** Every command in the pure TypeScript engine returns `{ newState, events[], explanation }` (or a friendly error with no state mutation). The UI only animates `events[]`. No real shell commands are ever executed from user input.

## Scope Legend

| Tag | Meaning |
| --- | --- |
| **`v1`** | Core playable loop for single-player & multiplayer rooms. Needs engine logic, Vitest tests, animation, explanation, and friendly errors first. |
| **`v2`** | Intermediate collaboration, history rewriting, undo/safety, and GitHub CI/governance flows added once `v1` is playable. |
| **`reference-only`** | Documented so learners recognize legacy aliases, archaeology tools, and advanced workflows—not simulated in early milestones. |

## The Four Zones

Every command or GitHub action is mapped against the four zones shown on the Git Crew board:

```mermaid
flowchart LR
  WF["1. Working Folder\n(files on disk)"]
  ST["2. Staging Area\n(index / next snapshot)"]
  LR["3. Local Repo\n(.git commits, HEAD,\nbranches, tags, stash,\nremote-tracking refs)"]
  RM["4. Remote\n(GitHub repo, PRs,\nIssues, Releases, CI)"]

  WF -- "git add / git rm" --> ST
  ST -- "git commit" --> LR
  LR -- "git push" --> RM
  RM -- "git fetch / git pull" --> LR
  LR -- "git switch / git restore" --> WF
  LR -- "git merge / git rebase" --> LR
```

| Abbreviation | Zone | Plain-English meaning |
| --- | --- | --- |
| **WF** | Working Folder | The editable files you actually see on disk (tracked & untracked). |
| **ST** | Staging Area (Index) | The draft box of changes lined up for the next commit. |
| **LR** | Local Repo | `.git` history: commits, `HEAD`, branches, tags, reflog, stash, and remote-tracking refs (`origin/*`). |
| **RM** | Remote | The shared GitHub repository: remote branches, Pull Requests, Issues, Releases, and Actions checks. |

**Table column legend:** `—` means unchanged.

---

## Scope Summary Counts

| Category | `v1` | `v2` | `reference-only` | Total |
| --- | :---: | :---: | :---: | :---: |
| Setup & Config | 3 | 1 | 2 | 6 |
| Basic Snapshotting | 7 | 7 | 2 | 16 |
| Branching, Tags & Merging | 4 | 5 | 2 | 11 |
| History, Diff & Inspection | 1 | 3 | 6 | 10 |
| Undo, Rewrite & Stash | 0 | 10 | 2 | 12 |
| Sharing & Syncing (Remotes) | 5 | 3 | 4 | 12 |
| GitHub Actions (Web & Collaboration) | 5 | 10 | 4 | 19 |
| **Total** | **25** | **39** | **22** | **86** |

---

## 1. Setup & Config

| Command | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| `git init` | **`v1`** | — | Creates empty index | Creates `.git/` with default branch (e.g. `main`), unborn `HEAD`, empty object store | — | Running `git init` inside a parent folder (e.g. home directory) or inside an already-initialized repo; thinking it automatically creates a GitHub remote. | Folder outline sprouts a glowing `.git` badge and an empty `main` track appears with a dashed unborn `HEAD` pin. |
| `git clone <url>` | **`v1`** | Populates checked-out files of default branch | Matches default branch snapshot | Creates `.git/`, adds `origin` remote, downloads objects & `origin/*` refs, creates local default branch tracking `origin/<default>` | — (read) | Expecting `clone` to stay auto-synced later; cloning the wrong URL (or cloning into a subfolder you didn't mean to). | A blueprint beam arcs from **RM** down to **LR**, filling the commit graph, then stamps files outward into **WF** and snaps an `origin` tether between **LR** and **RM**. |
| `git config user.name / user.email` | **`v1`** | — | — | Saves author identity in `.git/config` (local) or `~/.gitconfig` (`--global`) | — | Trying to commit before setting `user.name`/`user.email`; using the wrong email so commits don't link to your GitHub profile. | An ID badge slides onto the player's avatar and stamps into the `.git/config` pocket. |
| `git config alias.<name> <cmd>` | **`v2`** | — | — | Writes shortcut alias into config | — | Shadowing real Git concepts before learning them; creating aliases teammates don't have in multiplayer rooms. | A shortcut keycap snaps onto the player's command palette with a tiny spark pointing to the full command. |
| `git help <cmd>` / `man git-<cmd>` | **`reference-only`** | — | — | — | — | Guessing destructive flags instead of reading the synopsis and safety notes. | Opens a clean side-card tooltip without moving any board tokens. |
| `git bugreport` | **`reference-only`** | Writes report file | — | — | — | Rarely needed; beginners confuse it with GitHub Issues for their own project. | — (documentation pointer only) |

---

## 2. Basic Snapshotting

| Command | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| `git status` | **`v1`** | — (read) | — (read) | — (read) | — | Ignoring `git status` before committing/switching; misreading "untracked" vs "modified" vs "staged". | Scanner sweep glides left-to-right across **WF → ST → LR**, pulsing green badges on staged files, amber on modified, gray dashed on untracked. |
| `git add <file>` | **`v1`** | — | Copies file snapshot into index | Writes blob object (conceptual) | — | Thinking `git add` saves a commit; editing the file *after* `git add` and forgetting to re-add it before `commit`. | A copy of the file card lifts off **WF**, arcs across a bridge, and slots into **ST** while leaving the original card in **WF**. |
| `git add .` | **`v1`** | — | Stages all untracked & modified files in current directory (respecting `.gitignore`) | — | — | Accidentally staging secrets (`.env`), build artifacts, or `node_modules/` because `.gitignore` wasn't checked first. | Staggered flock of file cards flies from **WF** into **ST**; ignored files show a tiny shield bounce and stay behind. |
| `git diff` | **`v1`** | — (read) | — (read) | — | — | Expecting `git diff` to show *staged* changes (it only shows unstaged **WF vs ST** diffs!). | Magnifying glass compares **WF** and **ST** cards side by side; added lines highlight green, removed lines red. |
| `git commit -m "<msg>"` | **`v1`** | — | Keeps snapshot matching new `HEAD` | Creates new commit node pointing to parent(s), moves current branch & `HEAD` forward | — | Thinking `commit` pushes to GitHub; running `commit` with nothing staged ("nothing to commit"); writing vague messages like `"fix"`. | Cards in **ST** compress into a sealed commit capsule, fly into **LR**, snap onto the branch track, and slide the `HEAD` flag onto it. |
| `git restore <file>` | **`v1`** | Overwrites file with **ST** version (or `--source` commit) | — | — | — | Assuming discarded unstaged edits can be recovered via Git (they can't!); confusing `restore` with `restore --staged`. | Rewind ripple washes over the **WF** file card; dirty edits shatter gently and the clean **ST** copy drops down to replace it. |
| `git restore --staged <file>` | **`v1`** | — (keeps edits on disk!) | Resets staged entry back to `HEAD` | — | — | Worrying it will delete their edits in **WF**; using `--staged --worktree` accidentally when they only meant to unstage. | The staged card peels out of **ST** and fades away, while a reassuring glow highlights the untouched file in **WF**. |
| `git add -p` | **`v2`** | — | Interactively stages selected hunks only | — | — | Staging whole unrelated edits together; panicking at the `y/n/s/e` hunk prompt. | File card splits into horizontal strips (hunks); approved strips slide into **ST**, skipped strips stay pulsing in **WF**. |
| `git commit` (editor) | **`v2`** | — | Keeps snapshot matching new `HEAD` | Creates commit node via multi-line message editor | — | Getting stuck in Vim (`:wq` / `:q!`); leaving the message blank and aborting the commit. | An expanded note card pops open above **ST** with subject + body lines, then folds into a commit capsule in **LR**. |
| `git commit -am "<msg>"` | **`v2`** | — | Auto-stages modified/deleted *tracked* files | Creates new commit node | — | Expecting `-a` to include brand-new *untracked* files (it does not!). | Tracked modified cards zip through **ST** straight into a new capsule in **LR**; untracked cards blink with a `"not included"` tag. |
| `git diff --staged` / `git diff HEAD` | **`v2`** | — (read) | — (read) | — (read) | — | Forgetting `--staged` and wondering why `git diff` is empty after `git add`. | Highlighter bracket spans **ST ↔ LR** (for `--staged`) or **WF ↔ LR** (for `HEAD`). |
| `git rm <file>` / `git rm --cached <file>` | **`v2`** | Deletes file from disk (skipped with `--cached`) | Stages removal from index | — | — | Using `git rm` instead of `git rm --cached` when they only wanted Git to stop tracking a secret/config file while keeping it on disk. | Plain `rm`: card burns away in **WF** and a tombstone enters **ST**. `--cached`: card stays in **WF** behind a dotted `"untracked"` frame while **ST** gets a removal badge. |
| `git mv <old> <new>` | **`v2`** | Renames/moves file on disk | Stages removal of old path & addition of new path | — | — | Thinking Git stores explicit rename objects (it tracks content/paths and detects renames on diff/log). | File card glides to a new name label in **WF** while a twin label swap animates inside **ST**. |
| `git clean -fd` | **`v2`** | Permanently deletes untracked files (and `-d` dirs) | — | — | — | Running without `-n` (`--dry-run`) first and permanently losing brand-new files that were never committed. | Dry-run (`-n`) highlights untracked cards with red dashed outlines; confirmed `clean` sweeps them into a trash chute. |
| `git notes` | **`reference-only`** | — | — | Attaches metadata notes to existing commit objects without rewriting SHA | — | Rare in everyday web workflows; easy to forget notes aren't pushed automatically. | — (documentation pointer only) |
| `git checkout -- <file>` / `git reset HEAD <file>` | **`reference-only`** | `checkout -- <file>` restores **WF** | `reset HEAD <file>` unstages | — | — | Legacy overloaded syntax—point learners to `git restore <file>` and `git restore --staged <file>`. | Redirect badge pops up pointing to the modern `git restore` animation. |

---

## 3. Branching, Tags & Merging

| Command | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| `git branch` / `git branch <name>` | **`v1`** | — | — | Lists branches or creates a new branch pointer at `HEAD` (does **not** switch!) | — | Running `git branch feature` and assuming they are now working on `feature` (commits still land on the old branch!). | A new colored pill label clips onto the current commit node while the `HEAD` pin deliberately stays put on the old label. |
| `git switch <name>` | **`v1`** | Updates tracked files to target branch | Updates index to match target branch | Moves `HEAD` to `<name>` | — | Forgetting uncommitted changes can block switching (or tag along if they don't conflict); confusing `switch` with `branch`. | `HEAD` pin hops along an arc onto the target branch label; **ST** and **WF** cards cross-fade to that branch's snapshot. |
| `git switch -c <name>` | **`v1`** | Updates only if starting from another commit | Matches new branch commit | Creates branch `<name>` and moves `HEAD` onto it | — | Creating a feature branch from the wrong base branch (e.g. another unmerged feature branch instead of `main`). | A new branch rail forks off the current commit, a colored pill appears, and the `HEAD` pin immediately slides onto it. |
| `git merge <branch>` | **`v1`** | Updates with merged result (or conflict markers on conflict) | Stages clean merge result (leaves conflicted paths unmerged) | Fast-forward: advances branch pointer. 3-way: creates merge commit with 2 parents. Conflict: pauses in merging state. | — | Panicking when a merge conflict happens; forgetting to `git add` resolved files + `git commit`; merging in the wrong direction (`main` into `feature` vs `feature` into `main`). | **FF:** pointer glides straight forward. **3-way:** two rails converge into a new capsule with two parent lines. **Conflict:** sparks flare between two overlapping file cards and a pause banner appears. |
| `git branch -d <name>` / `-D <name>` | **`v2`** | — | — | Deletes branch pointer (`-d` refuses if unmerged; `-D` force-deletes) | — | Thinking deleting a merged branch deletes its commits (it only removes the label); force-deleting unmerged work with `-D` by mistake. | `-d`: label pill dissolves gently while commits remain solid. `-D`: label shakes with a warning ring before popping off, showing orphaned commits dimming. |
| `git switch --detach <commit>` | **`v2`** | Updates to `<commit>` | Updates to `<commit>` | Moves `HEAD` directly to a commit SHA instead of a branch name | — | Committing in **detached HEAD** state and losing track of those commits when switching back to `main`. | `HEAD` pin unhooks from branch labels and floats directly above an older commit with an amber `"Detached"` halo. |
| `git rebase <base>` | **`v2`** | Updates to replayed result (or conflicts per commit) | Updated per replayed commit | Replays branch's commits as *brand-new* commits (new SHAs) on top of `<base>` and moves branch ref | — | Rebasing a shared/published branch (breaks teammates' history!); confusing merge conflict direction ("ours" vs "theirs" flips during rebase!). | Commits detach one by one, lift onto `<base>`'s tip, change outline tint (new SHAs), and original commits fade out as ghosts. |
| `git cherry-pick <commit>` | **`v2`** | Applies commit patch to **WF** (or conflict markers) | Stages patch (unless conflict) | Copies one commit as a new commit (new SHA) on current branch | — | Cherry-picking a commit that already exists on target via a later merge, causing duplicate history or conflicts. | A shimmering clone of one commit capsule arcs across rails and snaps onto the current branch with a fresh SHA badge. |
| `git tag <name>` / `git tag -a <name> -m "<msg>"` | **`v2`** | — | — | Creates lightweight or annotated tag pointer on a commit | — | Expecting `git push` to upload tags automatically (it doesn't—you need `git push --tags` or `git push origin <tag>`!). | A golden bookmark tag drops down and locks onto the commit node (annotated tags show a tiny speech-note icon). |
| `git checkout <branch>` / `git checkout -b <name>` | **`reference-only`** | Updates **WF** | Updates **ST** | Switches (or creates + switches) branch | — | Legacy command overloaded for both branches and files—prefer `git switch` / `git restore`. | Redirect badge points to `git switch` / `git switch -c`. |
| `git worktree add <path> <branch>` | **`reference-only`** | Creates a *second* linked working folder | Separate index for new worktree | Shares `.git` objects/refs with separate per-worktree `HEAD` | — | Trying to check out the same branch in two worktrees at once. | — (advanced multi-folder workflow) |

---

## 4. History, Diff & Inspection

| Command | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| `git log` (`--oneline --graph`) | **`v1`** | — | — | — (read) | — | Scrolling forever without `--oneline --graph`; misreading parent→child direction (top is newest in CLI output). | A glowing tracer sweeps backward along parent arrows from `HEAD`, lighting up each commit node with its short SHA & message pill. |
| `git show <commit>` | **`v2`** | — | — | — (read) | — | Confusing `show` with `log` (shows one commit's metadata + diff vs its parent, not the full history). | Target commit node pops forward slightly and unfolds its diff card right beneath it. |
| `git diff <c1> <c2>` | **`v2`** | — | — | — (read) | — | Reversing argument order (`old new` vs `new old`) and reading added lines as deleted. | Dual beam highlights two commits in **LR** and slides a split-diff card open between them. |
| `git blame <file>` | **`v2`** | — (read) | — | — (read) | — | Treating `blame` as finger-pointing instead of finding *context* (who last touched a line and why). | Each line of the file card stamps a tiny author chip + commit SHA along its left gutter. |
| `git log --follow <file>` | **`reference-only`** | — | — | — (read) | — | Forgetting `--follow` when tracing a file's history across renames. | — |
| `git log -S <str>` / `-G <regex>` | **`reference-only`** | — | — | — (read) | — | Not knowing Git can search *when* a specific word/function was added or removed (pickaxe search). | — |
| `git shortlog` | **`reference-only`** | — | — | — (read) | — | Minor summary utility for commit counts per author. | — |
| `git describe` | **`reference-only`** | — | — | — (read) | — | Expecting output in a repo with no tags. | — |
| `git grep <pattern>` | **`reference-only`** | — (read) | — (read) | — (read) | — | Often replaced by editor search for beginners. | — |
| `git range-diff` | **`reference-only`** | — | — | — (read) | — | Advanced rebase review tool. | — |

---

## 5. Undo, Rewrite & Stash

| Command | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| `git commit --amend` | **`v2`** | — | Absorbs staged edits into new commit | Replaces tip commit with a *new* commit (new SHA) & moves branch pointer | — (danger if already pushed!) | Amending a commit that was already pushed to a shared branch, forcing a rewrite/force-push. | Latest commit capsule opens, absorbs new staged cards (or swaps its message), reseals with a *new* SHA, and the old capsule ghosts out. |
| `git reset --soft <commit>` | **`v2`** | — (untouched) | — (keeps changes staged!) | Moves branch & `HEAD` to `<commit>`; saves old tip in `ORIG_HEAD` | — | Expecting edits to vanish; confusing `--soft` with `--hard`. | `HEAD` + branch pill slide backward; orphaned commits fade while **ST** stays green and glowing (`"still staged!"`). |
| `git reset --mixed <commit>` (default) | **`v2`** | — (untouched) | Resets index to match `<commit>` (unstages changes) | Moves branch & `HEAD` to `<commit>`; saves old tip in `ORIG_HEAD` | — | Running bare `git reset HEAD~1` thinking it discards files, or fearing their edits were deleted. | `HEAD` + branch pill slide back; **ST** cards drop softly down back into **WF** as unstaged edits. |
| `git reset --hard <commit>` | **`v2`** | Overwrites tracked files to match `<commit>` (and can overwrite colliding untracked files!) | Overwrites index to match `<commit>` | Moves branch & `HEAD` to `<commit>`; saves old tip in `ORIG_HEAD` | — | Using `--hard` with uncommitted work (those edits are permanently lost!); resetting a pushed shared branch. | Red confirmation pulse: **ST** and **WF** shatter/reset to match `<commit>` while `HEAD` snaps back. Friendly error warns before losing dirty changes. |
| `git revert <commit>` | **`v2`** | Applies inverse patch (or conflict markers) | Stages inverse patch | Adds a *brand-new* commit undoing `<commit>` — history stays intact! | — (safe to push!) | Using `reset --hard` instead of `revert` on shared branches (`main`); thinking `revert` deletes the old commit from history. | A mirror-image commit capsule stamps onto the tip of the branch with an `"undo <sha>"` arc linking back to the original commit. |
| `git reflog` | **`v2`** | — | — | — (read local `HEAD`/branch movement log) | — | Panicking after a bad `reset --hard` or failed rebase without knowing `reflog` can usually rescue committed snapshots (until GC). | A vertical timeline reel unfurls from `HEAD`, highlighting previous commit pins with a `"Recover here"` marker. |
| `git rebase -i HEAD~N` | **`v2`** | Updated to rewritten result | Updated | Interactively pick/reword/squash/fixup/drop commits (new SHAs) | — (danger if already pushed!) | Squashing pushed shared commits; forgetting `git rebase --abort` when a rebase goes sideways. | The last `N` commits pop into a draggable checklist; `squash`/`fixup` fuses two capsules into one, `reword` swaps a label, then replays cleanly. |
| `git stash` (`push`) | **`v2`** | Reverts tracked files to `HEAD` (leaves untracked unless `-u`) | Clears staged changes into stash commit | Saves **WF + ST** snapshot onto `stash@{0}` stack | — | Assuming `git stash` includes untracked files by default (it doesn't—use `-u`!); losing track of multiple stashes. | Modified cards from **WF** and **ST** bundle neatly into a drawer crate that slides down into the **Stash** cubby in **LR**. |
| `git stash pop` | **`v2`** | Re-applies stashed edits (or conflicts) | Restores staged state only with `--index` | Removes `stash@{0}` *only if* no conflicts occur | — | Expecting `pop` to drop the stash after a conflict (it keeps it so you don't lose work); losing staged vs unstaged separation without `--index`. | Top crate slides out of the **Stash** cubby, pops open, and scatters cards back into **WF** (and **ST** if `--index`). |
| `git stash apply` / `list` / `drop` | **`v2`** | `apply` restores edits | `apply --index` restores staged | `apply` keeps stash entry; `list` reads stack; `drop` removes entry | — | Forgetting to `drop` applied stashes so the stack piles up, or running `stash clear` accidentally. | `apply`: copies crate out while original stays glowing in cubby. `drop`: crate dissolves into dust. |
| `git reset --merge` / `--keep` | **`reference-only`** | Preserves/checks local edits carefully | Resets index | Moves `HEAD` | — | Specialized flags mostly handled internally or by `restore`/`revert` in beginner flows. | — |
| `git stash branch <name>` | **`reference-only`** | Applies stash to new branch | Restores index | Creates branch at stash base commit & drops stash if clean | — | Helpful recovery trick when `stash pop` conflicts, worth documenting as a tip. | — |

---

## 6. Sharing & Syncing (Remotes)

| Command | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| `git remote add <name> <url>` | **`v1`** | — | — | Registers remote alias (usually `origin` or `upstream`) in `.git/config` | — | Adding `origin` twice (`already exists`); confusing `origin` (your fork/repo) with `upstream` (original repo). | A dotted connector plug locks between **LR** and **RM** with a glowing name badge (`origin`). |
| `git fetch <remote>` | **`v1`** | — (untouched!) | — (untouched!) | Downloads new commits & updates remote-tracking refs (`origin/*`) only | — (read) | Thinking `fetch` updates your working files or local `main` (it safely only updates `origin/main`!). | New commit capsules fly from **RM** into **LR**'s remote-tracking ghost rail (`origin/main`) while your local `main`, **ST**, and **WF** stay completely still. |
| `git pull` (`git fetch` + `git merge`) | **`v1`** | Updates with merged result (or conflict markers) | Stages clean merge | Fetches into `origin/*`, then merges into current branch | — (read) | Pulling while you have messy uncommitted edits; not realizing `pull` can create a merge commit or conflict. | Two-beat animation: **1)** `fetch` fills `origin/main`, **2)** `merge` rail joins `origin/main` into local `main` and updates **WF**. |
| `git push` | **`v1`** | — | — | Updates `origin/*` tracking ref after success | Fast-forwards remote branch with new commits | Pushing before committing; getting `rejected (non-fast-forward)` because a teammate pushed first in multiplayer! | Commit capsules shoot upward along the `origin` tether into **RM**; remote branch label slides forward. On rejection, the capsule bounces back with a friendly `"Pull first!"` message. |
| `git push -u <remote> <branch>` | **`v1`** | — | — | Pushes branch + sets upstream tracking link for future bare `git push` / `pull` | Creates/updates remote branch | Running bare `git push` on a brand-new branch and seeing `"no upstream branch"`. | Capsules fly to **RM**, a new branch pill spawns there, and a magnetic dashed tether snaps permanently between local `<branch>` and `origin/<branch>`. |
| `git pull --rebase` | **`v2`** | Updates to rebased result (or conflicts) | Updated per replayed commit | Fetches `origin/*`, then replays local commits on top of it | — (read) | Getting confused when conflict resolution requires `git rebase --continue` instead of `git commit`. | Beat 1: `origin/main` pulls in new remote commits. Beat 2: local-only commits lift up and snap cleanly onto the end of the line (no merge bubble!). |
| `git push --force-with-lease` | **`v2`** | — | — | Updates `origin/*` if remote matches expected ref | Replaces remote branch history **only if** nobody else pushed since your last fetch | Using plain `--force` instead of `--force-with-lease`; force-pushing after a background auto-fetch without checking incoming commits (prefer `--force-if-includes` awareness!). | Lease badge checks **RM**'s tip SHA: if it matches, rewritten commits replace it with a glowing lock; if a teammate pushed first, it safely bounces back! |
| `git push --tags` | **`v2`** | — | — | — | Uploads all local tags to remote | Accidentally pushing private/scratch tags; forgetting tags aren't sent by regular `git push`. | Golden bookmark tags fly upward in a quick salvo and clip onto matching commits in **RM**. |
| `git push --force` | **`reference-only`** | — | — | Updates `origin/*` unconditionally | **Overwrites remote branch** — can wipe teammates' commits! | Classic beginner disaster on shared branches (`main`)—always teach `--force-with-lease` instead and block/warn on protected branches! | Red siren shake warning; shows teammate's commit disappearing if confirmed (teaching simulation only). |
| `git submodule` | **`reference-only`** | Nested repo folder | Tracks commit pointer (gitlink) | Stores `.gitmodules` + pinned commit SHA | Points to external repo | Forgetting `--recurse-submodules` or editing inside a detached submodule HEAD. | — |
| `git format-patch` / `git am` / `git apply` | **`reference-only`** | `apply` patches **WF** | `am` stages & commits | `am` creates commits from mailbox patches | Email workflow | Rarely used by GitHub beginners. | — |
| `git bundle` | **`reference-only`** | — | — | Packs refs/objects into a single offline archive file | Offline transfer | Rarely needed outside air-gapped workflows. | — |

---

## 7. GitHub Actions (Web & Collaboration)

These actions happen on the **Remote (RM)** side (GitHub web UI) and interact with local repos in multiplayer Git Crew rooms.

| Action | Tier | Working Folder (WF) | Staging (ST) | Local Repo (LR) | Remote (RM) | Common Beginner Mistakes | Suggested Animation (SVG + Motion) |
| --- | :---: | --- | --- | --- | --- | --- | --- |
| **Create repository on GitHub** | **`v1`** | — | — | — (connect later with `git remote add` or `git clone`) | Creates empty or README-initialized remote repo | Initializing a repo with a `README` on GitHub *and* running `git init` locally with unrelated commits, causing unrelated-histories push errors. | A crisp repo island materializes inside the **RM** zone with a copyable URL badge. |
| **Open Pull Request (PR)** | **`v1`** | — | — | — | Creates PR comparing `head` branch → `base` branch with title, description & diff preview | Opening a PR from the wrong branch; pushing to `main` instead of a feature branch; forgetting to explain *why* the change matters. | A glowing review-gate card springs up between `feature` and `main` on **RM**, displaying the commit count and diff preview. |
| **Review Pull Request** (comment / approve / request changes) | **`v1`** | — | — | — | Attaches inline comments & review verdict to PR | Approving without reading the diff; treating review feedback personally; leaving vague `"looks bad"` comments. | Teammate avatars hop onto the PR card; speech bubbles pin to diff lines; green checkmark (Approve) or amber wrench (Request changes) stamps the gate. |
| **Merge Pull Request** (3 methods) | **`v1`** | — (must `git pull` locally later!) | — | — (stale until `fetch`/`pull`!) | **Merge commit (`--no-ff`):** preserves commits + merge bubble. **Squash & merge:** combines into 1 commit. **Rebase & merge:** replays linearly. | Forgetting to run `git pull` on local `main` after merging on GitHub; confusing which merge strategy preserves vs squashes commits. | PR gate swings open: **Merge commit** adds a 2-parent bubble; **Squash** fuses capsules into 1; **Rebase** lines them up neatly on `main`. A subtle `"Local main is behind!"` pulse nudges players to `pull`. |
| **Resolve merge conflict on GitHub** | **`v1`** | — (pull afterward!) | — | — | Edits conflicted lines in browser editor and commits a merge commit onto the PR branch | Deleting conflict markers wrong (`<<<<<<<`, `=======`, `>>>>>>>`) or accidentally keeping both incompatible lines; trying to fix complex conflicts in web editor instead of CLI. | Both competing line strips pop open in **RM**; picking a side highlights it green, dissolves the markers, and seals a resolution commit onto the PR branch. |
| **Fork repository** | **`v2`** | — | — | — (must `clone` the fork) | Creates your own copy of another user's repo on GitHub | Cloning the original `upstream` repo directly and getting `403 Permission denied` when pushing! | A dashed copy beam duplicates the **RM** repo island into the player's personal namespace with a tiny `"forked from"` tag. |
| **Sync fork** | **`v2`** | — (pull locally afterward) | — | — | Updates fork's branch with new commits from `upstream` (fast-forward or conflict PR prompt) | Letting a fork fall dozens of commits behind `upstream`, causing huge PR conflicts later. | A refresh arc pulls new capsules from the `upstream` island into the player's fork island. |
| **Delete remote branch** (after PR merge) | **`v2`** | — | — | — (run `git fetch --prune` to clean `origin/*`) | Removes merged feature branch pointer from GitHub | Leaving dozens of stale branches behind; thinking deleting a merged branch erases the PR history. | Merged branch pill pops gently off **RM** with a sparkle while the PR card stays archived and green. |
| **Create Draft PR** | **`v2`** | — | — | — | Opens PR flagged `"Draft"` (merge button disabled until marked Ready) | Opening a half-finished PR expecting no review yet without marking it Draft. | PR card spawns with a translucent blueprint frame and a locked `"Draft"` ribbon until toggled `"Ready for review"`. |
| **Close / Reopen PR** | **`v2`** | — | — | — | Changes PR state without merging commits | Accidentally closing a PR instead of merging, then thinking commits were added to `main` (they weren't!). | PR gate latches shut in gray (Close) without touching `main`, or swings back open (Reopen). |
| **Revert merged PR** | **`v2`** | — | — | — | Opens a new PR whose branch contains a revert commit undoing the original merge | Expecting clicking Revert to instantly erase history without review/merge. | A mirrored undo branch + new PR card spawn automatically from `main`, highlighting the reversed merge bubble. |
| **Create Issue & link PR** (`Closes #N`) | **`v2`** | — | — | — | Tracks bug/feature; closing keyword (`close`/`closes`/`closed`/`fix`/`fixes`/`fixed`/`resolve`/`resolves`/`resolved`) auto-closes issue when PR merges to default branch | Using a closing keyword in a PR targeting a *non-default* branch (it won't auto-close until merged into the default branch!). | A ticket card pins to the **RM** board; when the linked PR merges, a laser line zaps the ticket from green `"Open"` to purple `"Closed"`. |
| **Branch protection rule** | **`v2`** | — | — | — | Blocks direct pushes/force-pushes to `main`; requires PR, approvals, or passing checks | Trying to `git push origin main` directly and panicking at the `"protected branch hook declined"` error. | A golden shield barrier wraps around `main` in **RM**; direct push capsules bounce off with a shield chime until a PR with checks + approvals passes through. |
| **GitHub Actions CI check** (status check on PR) | **`v2`** | — | — | — | Automated workflow triggers on `push` / `pull_request` and posts pass/fail/pending status on PR | Merging despite a red check (or not noticing the failing check log); pushing without running tests locally. | A mini spinner bot patrols the PR card, turns green (pass) or red (fail with hint badge), and unlocks the Merge button once all required checks go green. |
| **Create Release & tag** | **`v2`** | — | — | — | Bundles a Git tag + release notes + downloadable artifacts on GitHub | Creating a tag locally and wondering why it doesn't show up on GitHub Releases (must push tag & publish release). | A gift-wrapped version crate (`v1.0.0`) locks onto a tagged commit inside **RM** with a shiny ribbon. |
| **GitHub CLI** (`gh pr create`, `gh repo sync`) | **`reference-only`** | — | — | May read config/branch | Calls GitHub API to create PRs, sync forks, manage issues | Mixing up `git` (local version control) vs `gh` (GitHub platform CLI). | — |
| **CODEOWNERS / Merge queue / Environments** | **`reference-only`** | — | — | — | Enterprise review routing, serialized merges & deployment gates | Overkill for first-time learners; mention after `v2` branch protection makes sense. | — |
| **Commit directly on GitHub web UI** | **`reference-only`** | — (creates divergence with local!) | — | — | Creates commit directly on remote branch | Editing `README.md` on GitHub and forgetting to `git pull`, causing the next local `git push` to be rejected! | — (quick tip: always `pull` before pushing!) |
| **GitHub Discussions / Projects / Security alerts** | **`reference-only`** | — | — | — | Community Q&A, Kanban planning, Dependabot/secret scanning | Confusing Discussions with Issues; committing secrets before enabling secret scanning. | — |

---

## Key Mental-Model Distinctions (Teach Explicitly in Game Hints)

1. **`reset` vs `restore` vs `revert`** (per `git-scm.com/docs/git` & `git-reset` / `git-restore` / `git-revert`):
   - `git restore`: undo uncommitted edits in **WF** or unstage in **ST** (leaves branch history untouched).
   - `git reset`: move the branch pointer (`HEAD`), optionally updating **ST** (`--mixed`) or **ST + WF** (`--hard`) — rewrites branch history.
   - `git revert`: add a *new* commit that reverses an old commit — safe for shared/pushed branches.
2. **`fetch` vs `pull`**:
   - `git fetch` updates remote-tracking refs (`origin/*`) only; **WF**, **ST**, and your local branch stay untouched.
   - `git pull` = `git fetch` + `git merge` (or `git rebase` with `--rebase`).
3. **`switch` vs `restore` vs legacy `checkout`**:
   - Modern Git splits `checkout` into `git switch` (branches) and `git restore` (files).
4. **`push --force` vs `push --force-with-lease`**:
   - Always teach `--force-with-lease` so players see the safety check against overwriting a teammate's commit in multiplayer rooms.
5. **Local `main` vs `origin/main` vs GitHub `main`**:
   - Three distinct labels on the Git Crew board! Making all three visible removes the #1 beginner confusion around `fetch`, `pull`, `push`, and PR merges.

---

## Authoritative Sources

- **Git (`git-scm.com`):**
  - [Git Cheat Sheet](https://git-scm.com/cheat-sheet)
  - [giteveryday Documentation](https://git-scm.com/docs/giteveryday)
  - [git Reference](https://git-scm.com/docs/git)
  - [git-reset Documentation](https://git-scm.com/docs/git-reset)
  - [git-restore Documentation](https://git-scm.com/docs/git-restore)
  - [git-switch Documentation](https://git-scm.com/docs/git-switch)
  - [git-stash Documentation](https://git-scm.com/docs/git-stash)
  - [git-pull Documentation](https://git-scm.com/docs/git-pull)
  - [git-push Documentation](https://git-scm.com/docs/git-push)
  - [git-revert Documentation](https://git-scm.com/docs/git-revert.html)
  - [git-remote Documentation](https://git-scm.com/docs/git-remote)
  - [git-worktree Documentation](https://git-scm.com/docs/git-worktree)
  - [git-checkout Documentation](https://git-scm.com/docs/git-checkout)
- **GitHub (`docs.github.com`):**
  - [GitHub flow](https://docs.github.com/en/get-started/using-github/github-flow)
  - [Pull request merges](https://docs.github.com/en/pull-requests/reference/pull-request-merges)
  - [Merging a pull request](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/merging-a-pull-request)
  - [Reviewing proposed changes in a pull request](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-proposed-changes-in-a-pull-request)
  - [Resolving a merge conflict on GitHub](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/resolving-a-merge-conflict-on-github)
  - [Resolving a merge conflict using the command line](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/resolving-a-merge-conflict-using-the-command-line)
  - [Reverting a pull request](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/reverting-a-pull-request)
  - [Work with forks](https://docs.github.com/en/pull-requests/how-tos/work-with-forks)
  - [Syncing a fork](https://docs.github.com/articles/syncing-a-fork)
  - [Linking a pull request to an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
  - [Using keywords in issues and pull requests](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/using-keywords-in-issues-and-pull-requests)
  - [Managing releases in a repository](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
  - [Managing a branch protection rule](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule)
  - [Events that trigger workflows (GitHub Actions)](https://docs.github.com/actions/using-workflows/events-that-trigger-workflows)
- **Google Developer Knowledge** *(note: covers Google developer products rather than `git-scm.com`/`docs.github.com` directly; consulted for Google Cloud Git/PR workflow conventions)*:
  - `documents/docs.cloud.google.com/looker/docs/git-options` (PR integration & merge options)
  - `documents/docs.cloud.google.com/looker/docs/git-command-reference` (IDE Git action terminology)
  - `documents/docs.cloud.google.com/cortex/docs/v6/upgrade-recommendations` (syncing forks workflow)
  - `documents/source.android.com/docs/setup/reference/repo` (working tree / index / `HEAD` comparison model)
