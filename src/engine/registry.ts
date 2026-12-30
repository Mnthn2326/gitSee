import { runAdd } from './commands/add';
import {
  runCommit,
  runConfig,
  runDiff,
  runInit,
  runLog,
  runStatus,
} from './commands/basics';
import { runBranch, runMerge, runSwitch } from './commands/branching';
import {
  runClone,
  runFetch,
  runGh,
  runPull,
  runPush,
  runRemote,
} from './commands/remoteGithub';
import { runRestore, runStash } from './commands/undoStash';
import type { CommandResult, GitState } from './types';

export type CommandHandler = (state: GitState, args: string[], raw: string) => CommandResult;

export interface CommandEntry {
  id: string;
  binary: 'git' | 'gh';
  name: string;
  category: 'Setup' | 'Basics' | 'Branching' | 'Undo & Stash' | 'Remote' | 'GitHub';
  syntax: string;
  summary: string;
  example: string;
  handler: CommandHandler;
}

export interface FutureCommandEntry {
  id: string;
  binary: 'git' | 'gh';
  name: string;
  syntax: string;
  summary: string;
  tier: 'v2' | 'reference-only';
}

export const FUTURE_SECTION_TITLE = 'Future versions will include these commands';

export const GIT_COMMAND_REGISTRY: readonly CommandEntry[] = [
  {
    id: 'git-init',
    binary: 'git',
    name: 'init',
    category: 'Setup',
    syntax: 'git init',
    summary: 'Start tracking a folder as a brand-new local Git repository.',
    example: 'git init',
    handler: runInit,
  },
  {
    id: 'git-clone',
    binary: 'git',
    name: 'clone',
    category: 'Setup',
    syntax: 'git clone <url>',
    summary: 'Copy a remote repository down into your Working Folder and Local Repo.',
    example: 'git clone https://github.com/gitsee/playground.git',
    handler: runClone,
  },
  {
    id: 'git-config',
    binary: 'git',
    name: 'config',
    category: 'Setup',
    syntax: 'git config user.name|user.email "<value>"',
    summary: 'Set your author name or private email stamped on new commits.',
    example: 'git config user.name "Ada"',
    handler: runConfig,
  },
  {
    id: 'git-status',
    binary: 'git',
    name: 'status',
    category: 'Basics',
    syntax: 'git status',
    summary: 'Check which files are staged, modified, untracked, or conflicted.',
    example: 'git status',
    handler: runStatus,
  },
  {
    id: 'git-add',
    binary: 'git',
    name: 'add',
    category: 'Basics',
    syntax: 'git add <file> | git add .',
    summary: 'Copy file snapshot(s) from Working Folder into Staging for the next commit.',
    example: 'git add index.html',
    handler: runAdd,
  },
  {
    id: 'git-diff',
    binary: 'git',
    name: 'diff',
    category: 'Basics',
    syntax: 'git diff',
    summary: 'Compare unstaged edits between Working Folder and Staging.',
    example: 'git diff',
    handler: runDiff,
  },
  {
    id: 'git-commit',
    binary: 'git',
    name: 'commit',
    category: 'Basics',
    syntax: 'git commit -m "<message>"',
    summary: 'Seal everything in Staging into a permanent commit snapshot in Local Repo.',
    example: 'git commit -m "Add homepage"',
    handler: runCommit,
  },
  {
    id: 'git-log',
    binary: 'git',
    name: 'log',
    category: 'Basics',
    syntax: 'git log [--oneline] [--graph]',
    summary: 'Inspect the chain of commits starting from your current branch.',
    example: 'git log --oneline --graph',
    handler: runLog,
  },
  {
    id: 'git-branch',
    binary: 'git',
    name: 'branch',
    category: 'Branching',
    syntax: 'git branch [<name>]',
    summary: 'List local branches or create a new branch pointer at HEAD without switching.',
    example: 'git branch feature',
    handler: runBranch,
  },
  {
    id: 'git-switch',
    binary: 'git',
    name: 'switch',
    category: 'Branching',
    syntax: 'git switch [-c] <branch>',
    summary: 'Move HEAD to another branch (use -c to create and switch in one step).',
    example: 'git switch -c feat/header',
    handler: runSwitch,
  },
  {
    id: 'git-merge',
    binary: 'git',
    name: 'merge',
    category: 'Branching',
    syntax: 'git merge <branch>',
    summary: 'Combine another branch into your current branch (or pause on a conflict).',
    example: 'git merge feature',
    handler: runMerge,
  },
  {
    id: 'git-restore',
    binary: 'git',
    name: 'restore',
    category: 'Undo & Stash',
    syntax: 'git restore [--staged] <file>',
    summary: 'Undo unstaged edits in Working Folder, or unstage files with --staged.',
    example: 'git restore --staged index.html',
    handler: runRestore,
  },
  {
    id: 'git-stash',
    binary: 'git',
    name: 'stash',
    category: 'Undo & Stash',
    syntax: 'git stash [push|pop|apply|list|drop]',
    summary: 'Tuck tracked edits onto the Stash shelf so you can switch branches cleanly.',
    example: 'git stash',
    handler: runStash,
  },
  {
    id: 'git-remote',
    binary: 'git',
    name: 'remote',
    category: 'Remote',
    syntax: 'git remote [add <name> <url> | -v]',
    summary: 'View or connect named remote repositories like origin.',
    example: 'git remote -v',
    handler: runRemote,
  },
  {
    id: 'git-fetch',
    binary: 'git',
    name: 'fetch',
    category: 'Remote',
    syntax: 'git fetch [<remote>]',
    summary: 'Download new commits into origin/* tracking refs without touching your files.',
    example: 'git fetch origin',
    handler: runFetch,
  },
  {
    id: 'git-pull',
    binary: 'git',
    name: 'pull',
    category: 'Remote',
    syntax: 'git pull [<remote>] [<branch>]',
    summary: 'Fetch remote updates and merge them into your current branch.',
    example: 'git pull',
    handler: runPull,
  },
  {
    id: 'git-push',
    binary: 'git',
    name: 'push',
    category: 'Remote',
    syntax: 'git push [-u] [<remote>] [<branch>]',
    summary: 'Upload local commits to the shared Remote (rejected if remote moved ahead).',
    example: 'git push',
    handler: runPush,
  },
] as const;

export const GH_COMMAND_ENTRIES: readonly CommandEntry[] = [
  {
    id: 'gh-repo-create',
    binary: 'gh',
    name: 'repo create',
    category: 'GitHub',
    syntax: 'gh repo create <name>',
    summary: 'Create or update the simulated GitHub repository URL on Remote.',
    example: 'gh repo create my-app',
    handler: runGh,
  },
  {
    id: 'gh-pr-create',
    binary: 'gh',
    name: 'pr create',
    category: 'GitHub',
    syntax: 'gh pr create --title "<title>"',
    summary: 'Open a Pull Request on GitHub comparing your pushed branch to main.',
    example: 'gh pr create --title "Add homepage"',
    handler: runGh,
  },
  {
    id: 'gh-pr-review',
    binary: 'gh',
    name: 'pr review',
    category: 'GitHub',
    syntax: 'gh pr review <id> --approve|--request-changes|--comment "<msg>"',
    summary: 'Leave a review verdict or comment on an open Pull Request.',
    example: 'gh pr review 1 --approve',
    handler: runGh,
  },
  {
    id: 'gh-pr-merge',
    binary: 'gh',
    name: 'pr merge',
    category: 'GitHub',
    syntax: 'gh pr merge <id> [--merge|--squash|--rebase]',
    summary: 'Merge an approved Pull Request into main on the Remote repository.',
    example: 'gh pr merge 1 --squash',
    handler: runGh,
  },
  {
    id: 'gh-pr-resolve',
    binary: 'gh',
    name: 'pr resolve',
    category: 'GitHub',
    syntax: 'gh pr resolve <id>',
    summary: 'Clear conflict flags on a Pull Request on GitHub.',
    example: 'gh pr resolve 1',
    handler: runGh,
  },
] as const;

export const COMMAND_REGISTRY: readonly CommandEntry[] = [
  ...GIT_COMMAND_REGISTRY,
  ...GH_COMMAND_ENTRIES,
];

export const GIT_COMMAND_MAP: ReadonlyMap<string, CommandEntry> = new Map(
  GIT_COMMAND_REGISTRY.map((entry) => [entry.name, entry]),
);

export const GH_COMMAND_MAP: ReadonlyMap<string, CommandEntry> = new Map(
  GH_COMMAND_ENTRIES.map((entry) => [entry.name, entry]),
);

export const FUTURE_COMMANDS: readonly FutureCommandEntry[] = [
  {
    id: 'future-reset',
    binary: 'git',
    name: 'reset',
    syntax: 'git reset [--soft|--mixed|--hard] <commit>',
    summary: 'Move HEAD backward to undo commits (optionally updating Staging or Working Folder).',
    tier: 'v2',
  },
  {
    id: 'future-revert',
    binary: 'git',
    name: 'revert',
    syntax: 'git revert <commit>',
    summary: 'Create a new commit that safely reverses an older commit on shared branches.',
    tier: 'v2',
  },
  {
    id: 'future-rebase',
    binary: 'git',
    name: 'rebase',
    syntax: 'git rebase <base>',
    summary: 'Replay your branch commits cleanly on top of another branch.',
    tier: 'v2',
  },
  {
    id: 'future-cherry-pick',
    binary: 'git',
    name: 'cherry-pick',
    syntax: 'git cherry-pick <commit>',
    summary: 'Copy a single commit onto your current branch.',
    tier: 'v2',
  },
  {
    id: 'future-rm',
    binary: 'git',
    name: 'rm',
    syntax: 'git rm [--cached] <file>',
    summary: 'Remove a tracked file from Git (or stop tracking it with --cached).',
    tier: 'v2',
  },
  {
    id: 'future-mv',
    binary: 'git',
    name: 'mv',
    syntax: 'git mv <old> <new>',
    summary: 'Rename or move a tracked file and stage the change automatically.',
    tier: 'v2',
  },
  {
    id: 'future-clean',
    binary: 'git',
    name: 'clean',
    syntax: 'git clean -fd',
    summary: 'Delete untracked files and folders from your Working Folder.',
    tier: 'v2',
  },
  {
    id: 'future-tag',
    binary: 'git',
    name: 'tag',
    syntax: 'git tag -a <name> -m "<msg>"',
    summary: 'Bookmark a release commit with a named version tag.',
    tier: 'v2',
  },
  {
    id: 'future-show',
    binary: 'git',
    name: 'show',
    syntax: 'git show <commit>',
    summary: 'Inspect a single commit message and diff.',
    tier: 'v2',
  },
  {
    id: 'future-blame',
    binary: 'git',
    name: 'blame',
    syntax: 'git blame <file>',
    summary: 'See who last edited each line of a file and in which commit.',
    tier: 'v2',
  },
  {
    id: 'future-reflog',
    binary: 'git',
    name: 'reflog',
    syntax: 'git reflog',
    summary: 'Browse recent HEAD movements to rescue lost commits.',
    tier: 'v2',
  },
  {
    id: 'future-bisect',
    binary: 'git',
    name: 'bisect',
    syntax: 'git bisect start',
    summary: 'Binary-search commit history to find the commit that introduced a bug.',
    tier: 'reference-only',
  },
  {
    id: 'future-grep',
    binary: 'git',
    name: 'grep',
    syntax: 'git grep <pattern>',
    summary: 'Search tracked files for matching text or regex.',
    tier: 'reference-only',
  },
  {
    id: 'future-worktree',
    binary: 'git',
    name: 'worktree',
    syntax: 'git worktree add <path> <branch>',
    summary: 'Check out a second branch into a separate folder at the same time.',
    tier: 'reference-only',
  },
  {
    id: 'future-submodule',
    binary: 'git',
    name: 'submodule',
    syntax: 'git submodule update --init',
    summary: 'Include another Git repository pinned inside a subfolder.',
    tier: 'reference-only',
  },
  {
    id: 'future-gh-issue',
    binary: 'gh',
    name: 'issue create',
    syntax: 'gh issue create --title "<title>"',
    summary: 'Track bugs or tasks and close them automatically from merged PRs.',
    tier: 'v2',
  },
  {
    id: 'future-gh-release',
    binary: 'gh',
    name: 'release create',
    syntax: 'gh release create <tag>',
    summary: 'Publish release notes and artifacts attached to a Git tag.',
    tier: 'v2',
  },
];

export function formatFutureCommandMessage(label: string): string {
  return `${FUTURE_SECTION_TITLE}: \`${label}\` is not available yet.`;
}
