import { sanitizeCommitMessage, sanitizeDisplayText, sanitizePlayerName } from '../sanitize';
import { getFileStatus, getHeadSnapshot } from '../status';
import type { CommandResult, Commit, EngineEvent, GitState } from '../types';

function makeError(
  state: GitState,
  command: string,
  message: string,
  hint: string,
  extraEvents: EngineEvent[] = [],
): CommandResult {
  return {
    ok: false,
    command,
    newState: state,
    events: [...extraEvents, { type: 'ERROR', command, message, hint }],
    explanation: message,
    error: { message, hint },
  };
}

function formatFileList(files: string[]): string {
  if (files.length === 0) return 'no files';
  if (files.length === 1) return files[0];
  if (files.length === 2) return `${files[0]} and ${files[1]}`;
  return `${files.slice(0, -1).join(', ')}, and ${files[files.length - 1]}`;
}

function hashCommitId(
  branch: string,
  parentIds: string[],
  message: string,
  staging: Record<string, string>,
): string {
  const sortedEntries = Object.keys(staging)
    .sort()
    .map((file) => `${file}\0${staging[file]}`)
    .join('\x01');

  const payload = `${branch}\x02${parentIds.join(',')}\x02${message}\x02${sortedEntries}`;

  // Pure deterministic 32-bit FNV-1a hash (no Math.random or Date.now)
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, '0').slice(0, 7);
}

function countDiffFiles(state: GitState): {
  stagedFiles: string[];
  modifiedFiles: string[];
  untrackedFiles: string[];
  conflictedFiles: string[];
} {
  const stagedSet = new Set<string>();
  const modifiedSet = new Set<string>();
  const untrackedSet = new Set<string>();
  const conflictedSet = new Set<string>();

  const head = getHeadSnapshot(state);
  const workingFiles = Object.keys(state.working).sort();

  for (const file of workingFiles) {
    const status = getFileStatus(state, file);
    if (status === 'staged') {
      stagedSet.add(file);
    } else if (status === 'staged-modified') {
      stagedSet.add(file);
      modifiedSet.add(file);
    } else if (status === 'modified') {
      modifiedSet.add(file);
    } else if (status === 'untracked') {
      untrackedSet.add(file);
    } else if (status === 'conflicted') {
      conflictedSet.add(file);
    }
  }

  // Also include staged entries that differ from HEAD even if absent from working
  for (const file of Object.keys(state.staging).sort()) {
    const inHead = Object.prototype.hasOwnProperty.call(head, file);
    if (!inHead || state.staging[file] !== head[file]) {
      if (!conflictedSet.has(file)) {
        stagedSet.add(file);
      }
    }
  }

  return {
    stagedFiles: Array.from(stagedSet).sort(),
    modifiedFiles: Array.from(modifiedSet).sort(),
    untrackedFiles: Array.from(untrackedSet).sort(),
    conflictedFiles: Array.from(conflictedSet).sort(),
  };
}

function getStagedChangesAgainstHead(state: GitState): string[] {
  const head = getHeadSnapshot(state);
  const allKeys = Array.from(
    new Set([...Object.keys(state.staging), ...Object.keys(head)]),
  ).sort();

  const changed: string[] = [];
  for (const file of allKeys) {
    const inStaging = Object.prototype.hasOwnProperty.call(state.staging, file);
    const inHead = Object.prototype.hasOwnProperty.call(head, file);
    if (inStaging !== inHead || state.staging[file] !== head[file]) {
      changed.push(file);
    }
  }
  return changed;
}

function getUnstagedDiffFiles(state: GitState, requestedFiles: string[]): string[] {
  const head = getHeadSnapshot(state);
  const candidates =
    requestedFiles.length > 0
      ? Array.from(new Set(requestedFiles)).sort()
      : Object.keys(state.working).sort();

  const diffFiles: string[] = [];
  for (const file of candidates) {
    if (state.ignored.includes(file)) continue;
    if (!Object.prototype.hasOwnProperty.call(state.working, file)) continue;

    const inStaging = Object.prototype.hasOwnProperty.call(state.staging, file);
    const inHead = Object.prototype.hasOwnProperty.call(head, file);

    if (inStaging && state.working[file] !== state.staging[file]) {
      diffFiles.push(file);
    } else if (!inStaging && inHead && state.working[file] !== head[file]) {
      diffFiles.push(file);
    }
  }
  return diffFiles;
}

function walkCommitHistory(state: GitState): string[] {
  const startId = state.branches[state.headBranch];
  if (!startId || !state.commits[startId]) return [];

  const visited = new Set<string>();
  const queue: string[] = [startId];
  const order: string[] = [];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (!currentId || visited.has(currentId)) continue;
    const commit = state.commits[currentId];
    if (!commit) continue;

    visited.add(currentId);
    order.push(currentId);

    for (const parentId of commit.parentIds) {
      if (!visited.has(parentId)) {
        queue.push(parentId);
      }
    }
  }

  return order;
}

export function runInit(state: GitState, _args: string[], command: string): CommandResult {
  if (state.initialized) {
    return makeError(
      state,
      command,
      'This folder is already a Git repository.',
      'Your `.git` Local Repo is already initialized—try `git status` or `git log` to inspect it.',
    );
  }

  return {
    ok: true,
    command,
    newState: {
      ...state,
      initialized: true,
    },
    events: [
      {
        type: 'ZONE_SCANNED',
        command: 'init',
        zones: ['local'],
      },
    ],
    explanation:
      'Initialized an empty Git repository in Local Repo (`.git`). Now Git can start tracking snapshots and commit history.',
  };
}

export function runConfig(state: GitState, args: string[], command: string): CommandResult {
  const hasGlobal = args.includes('--global');
  const positional = args.filter((arg) => arg !== '--global');

  if (positional.length === 0) {
    return makeError(
      state,
      command,
      'Missing config key and value.',
      'Try `git config user.name "Your Name"` or `git config user.email "you@example.com"`.',
    );
  }

  const [key, ...valueParts] = positional;

  if (key !== 'user.name' && key !== 'user.email') {
    return makeError(
      state,
      command,
      `"${key}" isn't a supported config key here.`,
      'You can configure `user.name` or `user.email` (with or without `--global`).',
    );
  }

  const rawValue = valueParts.join(' ').trim();
  const value =
    key === 'user.name'
      ? sanitizePlayerName(rawValue, '')
      : sanitizeDisplayText(rawValue, 80);
  if (!value) {
    return makeError(
      state,
      command,
      `Missing a value for \`${key}\`.`,
      key === 'user.name'
        ? 'Pass your name in quotes, like `git config user.name "Ada Lovelace"`.'
        : 'Pass an email address, like `git config user.email "ada@gitsee.dev"`.',
    );
  }

  const currentConfig = state.config ?? { userName: '', userEmail: '' };
  const nextConfig =
    key === 'user.name'
      ? { ...currentConfig, userName: value }
      : { ...currentConfig, userEmail: value };

  const scopeLabel = hasGlobal ? 'global' : 'local';

  return {
    ok: true,
    command,
    newState: {
      ...state,
      config: nextConfig,
    },
    events: [
      {
        type: 'CONFIG_UPDATED',
        key,
        value,
      },
    ],
    explanation: `Saved ${scopeLabel} setting \`${key} = ${value}\` in Local Repo. Future commits will carry this author identity.`,
  };
}

export function runStatus(state: GitState, _args: string[], command: string): CommandResult {
  const { stagedFiles, modifiedFiles, untrackedFiles, conflictedFiles } = countDiffFiles(state);
  const allFiles = Array.from(
    new Set([...stagedFiles, ...modifiedFiles, ...untrackedFiles, ...conflictedFiles]),
  ).sort();

  const summaryParts = [
    `${stagedFiles.length} staged`,
    `${modifiedFiles.length} modified`,
    `${untrackedFiles.length} untracked`,
  ];
  if (conflictedFiles.length > 0) {
    summaryParts.push(`${conflictedFiles.length} conflicted`);
  }

  const explanation =
    allFiles.length === 0
      ? `On branch ${state.headBranch}: working tree clean (${summaryParts.join(', ')}).`
      : `On branch ${state.headBranch}: ${summaryParts.join(', ')}.`;

  return {
    ok: true,
    command,
    newState: state,
    events: [
      {
        type: 'ZONE_SCANNED',
        command: 'status',
        zones: ['working', 'staging', 'local'],
        files: allFiles,
      },
    ],
    explanation,
  };
}

export function runDiff(state: GitState, args: string[], command: string): CommandResult {
  const requestedFiles = args.filter((arg) => !arg.startsWith('-'));
  const diffFiles = getUnstagedDiffFiles(state, requestedFiles);

  const explanation =
    diffFiles.length === 0
      ? 'Compared unstaged edits (Working Folder vs Staging Area): no unstaged differences found.'
      : `Compared unstaged edits (Working Folder vs Staging Area): found changes in ${formatFileList(diffFiles)}.`;

  return {
    ok: true,
    command,
    newState: state,
    events: [
      {
        type: 'ZONE_SCANNED',
        command: 'diff',
        zones: ['working', 'staging'],
        files: diffFiles,
      },
    ],
    explanation,
  };
}

export function runCommit(state: GitState, args: string[], command: string): CommandResult {
  let message: string | null = null;
  let foundMessageFlag = false;

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '-m' || token === '--message') {
      foundMessageFlag = true;
      if (i + 1 < args.length) {
        message = args[i + 1];
        i += 1;
      } else {
        message = '';
      }
      continue;
    }
    if (token.startsWith('--message=')) {
      foundMessageFlag = true;
      message = token.slice('--message='.length);
      continue;
    }
    if (token.startsWith('-m') && token.length > 2) {
      foundMessageFlag = true;
      message = token.slice(2);
    }
  }

  if (!foundMessageFlag) {
    return makeError(
      state,
      command,
      'Commit needs a message using `-m`.',
      'Describe what changed with `git commit -m "Add homepage"`.',
    );
  }

  const trimmedMessage = sanitizeCommitMessage(message ?? '');
  if (!trimmedMessage) {
    return makeError(
      state,
      command,
      'Commit message cannot be empty.',
      'Write a short summary inside the quotes, like `git commit -m "Update README"`.',
    );
  }

  const changedFiles = getStagedChangesAgainstHead(state);
  const completingMerge = Boolean(state.mergeInProgress);

  if (!completingMerge && changedFiles.length === 0) {
    return makeError(
      state,
      command,
      'Nothing staged to commit yet.',
      'Stage your edits first with `git add <file>` or `git add .`, then run `git commit -m "..."`.',
    );
  }

  const headCommitId = state.branches[state.headBranch];
  const parentIds: string[] = [];
  if (headCommitId) {
    parentIds.push(headCommitId);
  }
  if (state.mergeInProgress && !parentIds.includes(state.mergeInProgress.sourceCommitId)) {
    parentIds.push(state.mergeInProgress.sourceCommitId);
  }

  const commitId = hashCommitId(state.headBranch, parentIds, trimmedMessage, state.staging);
  const author = state.config?.userName?.trim() || 'gitsee-host';
  const authorColor = state.config?.userColor;
  const authorAvatar = state.config?.userAvatar;

  const newCommit: Commit = {
    id: commitId,
    message: trimmedMessage,
    parentIds,
    snapshot: { ...state.staging },
    author,
    ...(authorColor ? { authorColor } : {}),
    ...(authorAvatar ? { authorAvatar } : {}),
  };

  const nextState: GitState = {
    ...state,
    commits: {
      ...state.commits,
      [commitId]: newCommit,
    },
    branches: {
      ...state.branches,
      [state.headBranch]: commitId,
    },
    mergeInProgress: completingMerge ? null : state.mergeInProgress,
  };

  const explanation = completingMerge
    ? `Created merge commit ${commitId} on ${state.headBranch}: "${trimmedMessage}" and completed the merge from ${state.mergeInProgress?.sourceBranch}.`
    : `Created commit ${commitId} on ${state.headBranch}: "${trimmedMessage}" with ${formatFileList(changedFiles)} from Staging.`;

  return {
    ok: true,
    command,
    newState: nextState,
    events: [
      {
        type: 'COMMIT_CREATED',
        commitId,
        message: trimmedMessage,
        branch: state.headBranch,
        parentIds,
        files: changedFiles,
      },
    ],
    explanation,
  };
}

export function runLog(state: GitState, args: string[], command: string): CommandResult {
  const oneline = args.includes('--oneline');
  const graph = args.includes('--graph');
  const commitIds = walkCommitHistory(state);

  if (commitIds.length === 0) {
    return {
      ok: true,
      command,
      newState: state,
      events: [
        {
          type: 'ZONE_SCANNED',
          command: 'log',
          zones: ['local'],
          commitIds: [],
        },
      ],
      explanation: `No commits on branch ${state.headBranch} yet—stage files and run \`git commit -m "..."\` to create your first commit.`,
    };
  }

  const lines = commitIds.map((id) => {
    const commit = state.commits[id];
    const prefix = graph ? '* ' : '';
    const mergeTag = commit.parentIds.length > 1 ? ` (merge: ${commit.parentIds.map((p) => p.slice(0, 7)).join(', ')})` : '';
    if (oneline) {
      return `${prefix}${id.slice(0, 7)} ${commit.message}${mergeTag}`;
    }
    return `${prefix}${id.slice(0, 7)} — "${commit.message}" (${commit.author})${mergeTag}`;
  });

  const modeNote =
    oneline && graph
      ? 'compact graph'
      : oneline
        ? 'oneline'
        : graph
          ? 'graph'
          : 'full';

  return {
    ok: true,
    command,
    newState: state,
    events: [
      {
        type: 'ZONE_SCANNED',
        command: 'log',
        zones: ['local'],
        commitIds,
      },
    ],
    explanation: `Showing ${commitIds.length} commit${commitIds.length === 1 ? '' : 's'} on ${state.headBranch} (${modeNote}): ${lines.join(' | ')}.`,
  };
}
