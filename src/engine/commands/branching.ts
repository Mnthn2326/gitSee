import { getFileStatus, getHeadSnapshot } from '../status';
import type { CommandResult, Commit, EngineEvent, GitState } from '../types';

function hasOwn(obj: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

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

function formatList(items: string[]): string {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

const FORBIDDEN_BRANCH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

function isValidBranchName(name: string): boolean {
  if (!name || name === '@') return false;
  if (name.startsWith('-') || name.startsWith('.') || name.startsWith('/')) return false;
  if (name.endsWith('.') || name.endsWith('/') || name.endsWith('.lock')) return false;
  if (name.includes('..') || name.includes('//') || name.includes('@{')) return false;
  if (/[\s~^:?*[\\\x00-\x1f\x7f]/.test(name)) return false;
  if (name.split('/').some((seg) => FORBIDDEN_BRANCH_SEGMENTS.has(seg))) return false;
  return true;
}

/**
 * Pure deterministic 7-hex-char commit ID generator (FNV-1a style dual-lane mix).
 * Never uses Math.random() or Date.now().
 */
function deterministicCommitId(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const mixed = (h1 ^ (h2 >>> 13) ^ (h2 << 7)) >>> 0;
  return mixed.toString(16).padStart(7, '0').slice(0, 7);
}

function createMergeCommitId(
  targetBranch: string,
  parentIds: string[],
  message: string,
  snapshot: Record<string, string>,
): string {
  const sortedEntries = Object.keys(snapshot)
    .sort()
    .map((file) => `${JSON.stringify(file)}:${JSON.stringify(snapshot[file])}`)
    .join('|');
  const payload = `${targetBranch}\n${parentIds.join(',')}\n${message}\n${sortedEntries}`;
  return deterministicCommitId(payload);
}

function getAncestorsWithDistance(
  commits: Record<string, Commit>,
  startId: string,
): Map<string, number> {
  const distances = new Map<string, number>();
  if (!startId || !commits[startId]) return distances;

  const queue: Array<{ id: string; dist: number }> = [{ id: startId, dist: 0 }];
  distances.set(startId, 0);

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    const commit = commits[current.id];
    if (!commit) continue;

    for (const parentId of commit.parentIds) {
      if (!distances.has(parentId) && commits[parentId]) {
        distances.set(parentId, current.dist + 1);
        queue.push({ id: parentId, dist: current.dist + 1 });
      }
    }
  }

  return distances;
}

/**
 * Pure BFS lowest-common-ancestor lookup across commit parent DAG.
 */
export function findCommonAncestor(
  commits: Record<string, Commit>,
  commitA: string,
  commitB: string,
): string | null {
  if (!commitA || !commitB) return null;
  if (commitA === commitB) return commits[commitA] ? commitA : null;

  const ancestorsA = getAncestorsWithDistance(commits, commitA);
  if (ancestorsA.size === 0) return null;

  const visitedB = new Set<string>();
  const queue: Array<{ id: string; dist: number }> = [{ id: commitB, dist: 0 }];
  visitedB.add(commitB);

  let bestId: string | null = null;
  let bestScore = Infinity;

  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;

    const distA = ancestorsA.get(current.id);
    if (distA !== undefined) {
      const score = distA + current.dist;
      if (score < bestScore) {
        bestScore = score;
        bestId = current.id;
      }
    }

    const commit = commits[current.id];
    if (!commit) continue;

    for (const parentId of commit.parentIds) {
      if (!visitedB.has(parentId) && commits[parentId]) {
        visitedB.add(parentId);
        queue.push({ id: parentId, dist: current.dist + 1 });
      }
    }
  }

  return bestId;
}

function isAncestor(
  commits: Record<string, Commit>,
  maybeAncestor: string,
  descendant: string,
): boolean {
  if (!maybeAncestor || !descendant) return false;
  if (maybeAncestor === descendant) return true;

  const visited = new Set<string>();
  const queue: string[] = [descendant];
  visited.add(descendant);

  let head = 0;
  while (head < queue.length) {
    const currentId = queue[head];
    head += 1;
    const commit = commits[currentId];
    if (!commit) continue;

    for (const parentId of commit.parentIds) {
      if (parentId === maybeAncestor) return true;
      if (!visited.has(parentId) && commits[parentId]) {
        visited.add(parentId);
        queue.push(parentId);
      }
    }
  }

  return false;
}

function getDirtyTrackedFiles(state: GitState): string[] {
  const head = getHeadSnapshot(state);
  const candidates = new Set<string>([...Object.keys(head), ...Object.keys(state.staging)]);
  const dirty: string[] = [];

  for (const file of Array.from(candidates).sort()) {
    if (state.ignored.includes(file)) continue;
    const status = getFileStatus(state, file);
    if (status !== 'clean' && status !== 'untracked' && status !== 'ignored') {
      dirty.push(file);
      continue;
    }
    // Also detect tracked deletions in working or staging
    if (hasOwn(head, file) && (!hasOwn(state.working, file) || !hasOwn(state.staging, file))) {
      dirty.push(file);
    }
  }

  return dirty;
}

function applySnapshotToWorkspace(
  state: GitState,
  targetSnapshot: Record<string, string>,
): { working: Record<string, string>; staging: Record<string, string> } {
  const currentHead = getHeadSnapshot(state);
  const nextWorking: Record<string, string> = {};
  const nextStaging: Record<string, string> = {};

  // Preserve ignored files and untracked files in working
  for (const file of Object.keys(state.working)) {
    const isIgnored = state.ignored.includes(file);
    const inCurrentHead = hasOwn(currentHead, file);
    const inStaging = hasOwn(state.staging, file);
    const inTarget = hasOwn(targetSnapshot, file);

    if (isIgnored) {
      nextWorking[file] = state.working[file];
    } else if (!inCurrentHead && !inStaging && !inTarget) {
      // Untracked file unaffected by switch/merge
      nextWorking[file] = state.working[file];
    } else if (inCurrentHead && inTarget && currentHead[file] === targetSnapshot[file]) {
      // Unchanged between commits: preserve current working content (e.g. same-commit switch)
      nextWorking[file] = state.working[file];
    }
  }

  // Preserve staged entries that didn't change between currentHead and targetSnapshot
  for (const file of Object.keys(state.staging)) {
    if (state.ignored.includes(file)) continue;
    const inCurrentHead = hasOwn(currentHead, file);
    const inTarget = hasOwn(targetSnapshot, file);
    if (inCurrentHead === inTarget && currentHead[file] === targetSnapshot[file]) {
      nextStaging[file] = state.staging[file];
    }
  }

  // Write files from targetSnapshot that are new or changed (or missing from workspace)
  for (const file of Object.keys(targetSnapshot)) {
    if (state.ignored.includes(file)) continue;
    const unchangedBetweenCommits =
      hasOwn(currentHead, file) && currentHead[file] === targetSnapshot[file];

    if (!unchangedBetweenCommits || !hasOwn(nextWorking, file)) {
      nextWorking[file] = targetSnapshot[file];
    }
    if (!unchangedBetweenCommits || !hasOwn(nextStaging, file)) {
      nextStaging[file] = targetSnapshot[file];
    }
  }

  return { working: nextWorking, staging: nextStaging };
}

interface EditHunk {
  start: number;
  end: number;
  replacement: string[];
}

function splitLines(content: string): { lines: string[]; trailingNewline: boolean } {
  if (content === '') {
    return { lines: [], trailingNewline: false };
  }
  const trailingNewline = content.endsWith('\n');
  const trimmed = trailingNewline ? content.slice(0, -1) : content;
  return {
    lines: trimmed.split('\n'),
    trailingNewline,
  };
}

function joinLines(lines: string[], trailingNewline: boolean): string {
  if (lines.length === 0) return '';
  return lines.join('\n') + (trailingNewline ? '\n' : '');
}

function computeLcsPairs(a: string[], b: string[]): Array<[number, number]> {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  return pairs;
}

function computeHunks(base: string[], target: string[]): EditHunk[] {
  const pairs = computeLcsPairs(base, target);
  const hunks: EditHunk[] = [];
  let basePos = 0;
  let targetPos = 0;

  for (const [bIdx, tIdx] of pairs) {
    if (bIdx > basePos || tIdx > targetPos) {
      hunks.push({
        start: basePos,
        end: bIdx,
        replacement: target.slice(targetPos, tIdx),
      });
    }
    basePos = bIdx + 1;
    targetPos = tIdx + 1;
  }

  if (basePos < base.length || targetPos < target.length) {
    hunks.push({
      start: basePos,
      end: base.length,
      replacement: target.slice(targetPos),
    });
  }

  return hunks;
}

function applyHunksToSpan(base: string[], hunks: EditHunk[], start: number, end: number): string[] {
  const out: string[] = [];
  let cursor = start;
  for (const h of hunks) {
    if (h.start > cursor) {
      out.push(...base.slice(cursor, h.start));
    }
    out.push(...h.replacement);
    cursor = h.end;
  }
  if (cursor < end) {
    out.push(...base.slice(cursor, end));
  }
  return out;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function mergeFileContent(
  baseContent: string,
  oursContent: string,
  theirsContent: string,
  sourceBranch: string,
): { content: string; hasConflict: boolean } {
  if (oursContent === theirsContent) {
    return { content: oursContent, hasConflict: false };
  }
  if (oursContent === baseContent) {
    return { content: theirsContent, hasConflict: false };
  }
  if (theirsContent === baseContent) {
    return { content: oursContent, hasConflict: false };
  }

  const base = splitLines(baseContent);
  const ours = splitLines(oursContent);
  const theirs = splitLines(theirsContent);
  const trailingNewline = ours.trailingNewline || theirs.trailingNewline || base.trailingNewline;

  const oursHunks = computeHunks(base.lines, ours.lines);
  const theirsHunks = computeHunks(base.lines, theirs.lines);

  const mergedLines: string[] = [];
  let hasConflict = false;
  let basePos = 0;
  let oi = 0;
  let ti = 0;

  while (oi < oursHunks.length || ti < theirsHunks.length) {
    const nextO = oi < oursHunks.length ? oursHunks[oi] : null;
    const nextT = ti < theirsHunks.length ? theirsHunks[ti] : null;

    if (nextO && (!nextT || nextO.end < nextT.start)) {
      // Strictly non-overlapping hunk from ours
      if (nextO.start > basePos) {
        mergedLines.push(...base.lines.slice(basePos, nextO.start));
      }
      mergedLines.push(...nextO.replacement);
      basePos = nextO.end;
      oi += 1;
      continue;
    }

    if (nextT && (!nextO || nextT.end < nextO.start)) {
      // Strictly non-overlapping hunk from theirs
      if (nextT.start > basePos) {
        mergedLines.push(...base.lines.slice(basePos, nextT.start));
      }
      mergedLines.push(...nextT.replacement);
      basePos = nextT.end;
      ti += 1;
      continue;
    }

    // Overlapping or adjacent hunks at the same position: expand to unified region
    const regionStart = Math.min(nextO!.start, nextT!.start);
    let regionEnd = Math.max(nextO!.end, nextT!.end);
    const regionOurs: EditHunk[] = [];
    const regionTheirs: EditHunk[] = [];

    let expanded = true;
    while (expanded) {
      expanded = false;
      while (oi < oursHunks.length && oursHunks[oi].start <= regionEnd) {
        regionOurs.push(oursHunks[oi]);
        if (oursHunks[oi].end > regionEnd) {
          regionEnd = oursHunks[oi].end;
          expanded = true;
        }
        oi += 1;
      }
      while (ti < theirsHunks.length && theirsHunks[ti].start <= regionEnd) {
        regionTheirs.push(theirsHunks[ti]);
        if (theirsHunks[ti].end > regionEnd) {
          regionEnd = theirsHunks[ti].end;
          expanded = true;
        }
        ti += 1;
      }
    }

    if (regionStart > basePos) {
      mergedLines.push(...base.lines.slice(basePos, regionStart));
    }

    const oursResult = applyHunksToSpan(base.lines, regionOurs, regionStart, regionEnd);
    const theirsResult = applyHunksToSpan(base.lines, regionTheirs, regionStart, regionEnd);

    if (arraysEqual(oursResult, theirsResult)) {
      mergedLines.push(...oursResult);
    } else {
      hasConflict = true;
      mergedLines.push('<<<<<<< HEAD');
      mergedLines.push(...oursResult);
      mergedLines.push('=======');
      mergedLines.push(...theirsResult);
      mergedLines.push(`>>>>>>> ${sourceBranch}`);
    }

    basePos = regionEnd;
  }

  if (basePos < base.lines.length) {
    mergedLines.push(...base.lines.slice(basePos));
  }

  return {
    content: joinLines(mergedLines, trailingNewline),
    hasConflict,
  };
}

function formatConflictMarkers(oursContent: string, theirsContent: string, sourceBranch: string): string {
  const ours = splitLines(oursContent);
  const theirs = splitLines(theirsContent);
  const lines = [
    '<<<<<<< HEAD',
    ...ours.lines,
    '=======',
    ...theirs.lines,
    `>>>>>>> ${sourceBranch}`,
  ];
  return joinLines(lines, true);
}

/**
 * `git branch` (list) or `git branch <name>` (create pointer at HEAD without switching).
 */
export function runBranch(state: GitState, args: string[], command: string): CommandResult {
  if (args.length === 0) {
    const branchNames = Object.keys(state.branches).sort();
    const formatted = branchNames.map((name) =>
      name === state.headBranch ? `* ${name}` : `  ${name}`,
    );
    const explanation =
      branchNames.length === 0
        ? 'No branches yet—make your first commit to start a branch.'
        : `Branches in Local Repo:\n${formatted.join('\n')}\n(* marks HEAD, currently on "${state.headBranch}".)`;

    return {
      ok: true,
      command,
      newState: state,
      events: [
        {
          type: 'ZONE_SCANNED',
          command: 'status',
          zones: ['local'],
          commitIds: branchNames.map((name) => state.branches[name]).filter(Boolean),
        },
      ],
      explanation,
    };
  }

  if (args.length > 1) {
    return makeError(
      state,
      command,
      'Branch names cannot contain spaces or extra arguments.',
      'Pass a single name like `git branch feature-login`.',
    );
  }

  const name = args[0];
  if (!isValidBranchName(name)) {
    return makeError(
      state,
      command,
      `"${name}" isn't a valid Git branch name.`,
      'Use letters, numbers, hyphens, or slashes (no spaces, leading `-`, `..`, or `.lock`).',
    );
  }

  if (hasOwn(state.branches, name)) {
    return makeError(
      state,
      command,
      `A branch named "${name}" already exists.`,
      `Use \`git switch ${name}\` to jump to it, or pick a different name.`,
    );
  }

  const headCommitId = state.branches[state.headBranch];
  if (!headCommitId) {
    return makeError(
      state,
      command,
      'Cannot create a branch before your first commit.',
      'Stage files with `git add` and run `git commit -m "Initial commit"` first.',
    );
  }

  const nextState: GitState = {
    ...state,
    branches: {
      ...state.branches,
      [name]: headCommitId,
    },
  };

  return {
    ok: true,
    command,
    newState: nextState,
    events: [
      {
        type: 'BRANCH_CREATED',
        name,
        commitId: headCommitId,
      },
    ],
    explanation: `Created branch "${name}" pointing at ${headCommitId.slice(0, 5)}—HEAD stayed on "${state.headBranch}". Run \`git switch ${name}\` when you're ready to work on it.`,
  };
}

/**
 * `git switch <name>` or `git switch -c <name>`.
 */
export function runSwitch(state: GitState, args: string[], command: string): CommandResult {
  if (args.length === 0) {
    return makeError(
      state,
      command,
      'Tell Git which branch to switch to.',
      'Try `git switch main` or create and jump with `git switch -c feature`.',
    );
  }

  const isCreate = args[0] === '-c' || args[0] === '--create';

  if (isCreate) {
    const newName = args[1];
    if (!newName) {
      return makeError(
        state,
        command,
        'Missing branch name after `git switch -c`.',
        'Pass a name for the new branch, like `git switch -c feature-header`.',
      );
    }

    if (args.length > 2) {
      return makeError(
        state,
        command,
        'Branch names cannot contain spaces or extra arguments.',
        'Use a single branch name like `git switch -c feature-header`.',
      );
    }

    if (!isValidBranchName(newName)) {
      return makeError(
        state,
        command,
        `"${newName}" isn't a valid Git branch name.`,
        'Use letters, numbers, hyphens, or slashes (no spaces, leading `-`, `..`, or `.lock`).',
      );
    }

    if (hasOwn(state.branches, newName)) {
      return makeError(
        state,
        command,
        `A branch named "${newName}" already exists.`,
        `Use \`git switch ${newName}\` to switch to it, or pick another name.`,
      );
    }

    if (state.mergeInProgress) {
      return makeError(
        state,
        command,
        'Finish the merge in progress before creating and switching branches.',
        'Resolve the conflicted files, stage them with `git add`, and run `git commit`.',
      );
    }

    const headCommitId = state.branches[state.headBranch];
    if (!headCommitId) {
      return makeError(
        state,
        command,
        'Cannot create a branch before your first commit.',
        'Stage files with `git add` and run `git commit -m "Initial commit"` first.',
      );
    }

    const fromBranch = state.headBranch;
    const nextState: GitState = {
      ...state,
      branches: {
        ...state.branches,
        [newName]: headCommitId,
      },
      headBranch: newName,
    };

    return {
      ok: true,
      command,
      newState: nextState,
      events: [
        { type: 'BRANCH_CREATED', name: newName, commitId: headCommitId },
        { type: 'HEAD_MOVED', fromBranch, toBranch: newName, commitId: headCommitId },
      ],
      explanation: `Created branch "${newName}" at ${headCommitId.slice(0, 5)} and moved HEAD from "${fromBranch}" to "${newName}".`,
    };
  }

  if (args[0].startsWith('-')) {
    return makeError(
      state,
      command,
      `Unknown option "${args[0]}" for git switch.`,
      'Use `git switch <branch>` to switch, or `git switch -c <branch>` to create and switch.',
    );
  }

  if (args.length > 1) {
    return makeError(
      state,
      command,
      'Please specify a single branch to switch to.',
      'Try `git switch main` or `git switch -c feature`.',
    );
  }

  const targetBranch = args[0];
  if (!hasOwn(state.branches, targetBranch)) {
    const available = Object.keys(state.branches).sort();
    return makeError(
      state,
      command,
      `Branch "${targetBranch}" does not exist.`,
      `Create it with \`git switch -c ${targetBranch}\` or switch to: ${available.join(', ')}.`,
    );
  }

  if (state.mergeInProgress) {
    return makeError(
      state,
      command,
      'Finish the merge in progress before switching branches.',
      'Resolve the conflicted files, stage them with `git add`, and run `git commit`.',
    );
  }

  if (targetBranch === state.headBranch) {
    return {
      ok: true,
      command,
      newState: state,
      events: [],
      explanation: `Already on "${targetBranch}"—HEAD stayed put.`,
    };
  }

  const currentHead = getHeadSnapshot(state);
  const targetCommitId = state.branches[targetBranch];
  const targetSnapshot = state.commits[targetCommitId]?.snapshot ?? {};

  // Block if switching would overwrite dirty tracked edits
  const dirtyTracked = getDirtyTrackedFiles(state);
  const blockedTracked = dirtyTracked.filter((file) => {
    const differsBetweenCommits =
      hasOwn(currentHead, file) !== hasOwn(targetSnapshot, file) ||
      currentHead[file] !== targetSnapshot[file];
    return differsBetweenCommits;
  });

  if (blockedTracked.length > 0) {
    return makeError(
      state,
      command,
      `Switching to "${targetBranch}" would overwrite your local changes to ${formatList(blockedTracked)}.`,
      'Commit your changes or tuck them away with `git stash` before switching.',
    );
  }

  // Block if an untracked file in working would be overwritten by a tracked file in target
  const blockedUntracked = Object.keys(targetSnapshot)
    .sort()
    .filter((file) => {
      if (state.ignored.includes(file)) return false;
      const inWorking = hasOwn(state.working, file);
      const inHead = hasOwn(currentHead, file);
      const inStaging = hasOwn(state.staging, file);
      return inWorking && !inHead && !inStaging && state.working[file] !== targetSnapshot[file];
    });

  if (blockedUntracked.length > 0) {
    return makeError(
      state,
      command,
      `Untracked file ${formatList(blockedUntracked)} would be overwritten by switching to "${targetBranch}".`,
      'Commit, move, or stash that file before switching branches.',
    );
  }

  const { working, staging } = applySnapshotToWorkspace(state, targetSnapshot);
  const fromBranch = state.headBranch;

  const nextState: GitState = {
    ...state,
    working,
    staging,
    headBranch: targetBranch,
  };

  return {
    ok: true,
    command,
    newState: nextState,
    events: [
      {
        type: 'HEAD_MOVED',
        fromBranch,
        toBranch: targetBranch,
        commitId: targetCommitId,
      },
    ],
    explanation: `Moved HEAD from "${fromBranch}" to "${targetBranch}" (${targetCommitId.slice(0, 5)}). Tracked files now match "${targetBranch}", and untracked or ignored files stayed safe.`,
  };
}

/**
 * `git merge <branch>`: handles already-up-to-date, fast-forward, clean 3-way merge,
 * and competing edits with conflict markers.
 */
export function runMerge(state: GitState, args: string[], command: string): CommandResult {
  if (state.mergeInProgress) {
    return makeError(
      state,
      command,
      `A merge from "${state.mergeInProgress.sourceBranch}" into "${state.mergeInProgress.targetBranch}" is already in progress.`,
      'Resolve the conflict markers, stage the files with `git add`, and run `git commit` to finish.',
    );
  }

  if (args.length === 0) {
    return makeError(
      state,
      command,
      'Tell Git which branch to merge into your current branch.',
      'Try `git merge feature` while sitting on the branch that should receive the changes.',
    );
  }

  if (args[0].startsWith('-')) {
    return makeError(
      state,
      command,
      `Option "${args[0]}" isn't supported in this merge preview.`,
      'Run `git merge <branch>` to merge another branch into your current branch.',
    );
  }

  if (args.length > 1) {
    return makeError(
      state,
      command,
      'Specify one branch at a time to merge.',
      'Try `git merge <branch>`.',
    );
  }

  const sourceBranch = args[0];
  const targetBranch = state.headBranch;

  if (!hasOwn(state.branches, sourceBranch)) {
    const available = Object.keys(state.branches).sort();
    return makeError(
      state,
      command,
      `Branch "${sourceBranch}" does not exist.`,
      `Check the branch name and try again (available: ${available.join(', ')}).`,
    );
  }

  if (sourceBranch === targetBranch) {
    return makeError(
      state,
      command,
      `Cannot merge "${sourceBranch}" into itself.`,
      'Switch to the target branch first (e.g., `git switch main`), then run `git merge <branch>`.',
    );
  }

  const dirtyTracked = getDirtyTrackedFiles(state);
  if (dirtyTracked.length > 0) {
    return makeError(
      state,
      command,
      `Your Working Folder or Staging Area has uncommitted changes (${formatList(dirtyTracked)}).`,
      'Commit your changes or save them with `git stash` before merging.',
    );
  }

  const targetCommitId = state.branches[targetBranch];
  const sourceCommitId = state.branches[sourceBranch];
  const targetCommit = state.commits[targetCommitId];
  const sourceCommit = state.commits[sourceCommitId];

  if (!targetCommit || !sourceCommit) {
    return makeError(
      state,
      command,
      'One of the branches points to a missing commit.',
      'Switch to a valid branch and try again.',
    );
  }

  // (a) Already up to date
  if (
    targetCommitId === sourceCommitId ||
    isAncestor(state.commits, sourceCommitId, targetCommitId)
  ) {
    return {
      ok: true,
      command,
      newState: state,
      events: [],
      explanation: `Already up to date — "${targetBranch}" already includes every commit from "${sourceBranch}".`,
    };
  }

  // (b) Fast-forward merge
  if (isAncestor(state.commits, targetCommitId, sourceCommitId)) {
    const { working, staging } = applySnapshotToWorkspace(state, sourceCommit.snapshot);
    const nextState: GitState = {
      ...state,
      working,
      staging,
      branches: {
        ...state.branches,
        [targetBranch]: sourceCommitId,
      },
      mergeInProgress: null,
    };

    return {
      ok: true,
      command,
      newState: nextState,
      events: [
        {
          type: 'MERGE_COMPLETED',
          source: sourceBranch,
          target: targetBranch,
          strategy: 'ff',
          commitId: sourceCommitId,
        },
      ],
      explanation: `Fast-forwarded "${targetBranch}" to "${sourceBranch}" (${sourceCommitId.slice(0, 5)})—no extra merge commit needed!`,
    };
  }

  // (c) / (d) 3-way merge using pure BFS findCommonAncestor
  const baseCommitId = findCommonAncestor(state.commits, targetCommitId, sourceCommitId);
  const baseSnapshot = baseCommitId ? state.commits[baseCommitId]?.snapshot ?? {} : {};
  const oursSnapshot = targetCommit.snapshot;
  const theirsSnapshot = sourceCommit.snapshot;

  const allFiles = Array.from(
    new Set([
      ...Object.keys(baseSnapshot),
      ...Object.keys(oursSnapshot),
      ...Object.keys(theirsSnapshot),
    ]),
  ).sort();

  const mergedSnapshot: Record<string, string> = {};
  const conflictedFiles: string[] = [];
  const workingConflicts: Record<string, string> = {};

  for (const file of allFiles) {
    const inBase = hasOwn(baseSnapshot, file);
    const inOurs = hasOwn(oursSnapshot, file);
    const inTheirs = hasOwn(theirsSnapshot, file);

    const baseVal = inBase ? baseSnapshot[file] : undefined;
    const oursVal = inOurs ? oursSnapshot[file] : undefined;
    const theirsVal = inTheirs ? theirsSnapshot[file] : undefined;

    if (inOurs === inTheirs && oursVal === theirsVal) {
      if (inOurs && oursVal !== undefined) mergedSnapshot[file] = oursVal;
      continue;
    }

    if (inBase === inOurs && baseVal === oursVal) {
      // Only source changed/added/deleted this file
      if (inTheirs && theirsVal !== undefined) mergedSnapshot[file] = theirsVal;
      continue;
    }

    if (inBase === inTheirs && baseVal === theirsVal) {
      // Only target changed/added/deleted this file
      if (inOurs && oursVal !== undefined) mergedSnapshot[file] = oursVal;
      continue;
    }

    // Both sides changed this file differently
    if (!inOurs || !inTheirs) {
      // Delete vs modify conflict
      conflictedFiles.push(file);
      workingConflicts[file] = formatConflictMarkers(
        oursVal ?? '',
        theirsVal ?? '',
        sourceBranch,
      );
      continue;
    }

    const merged = mergeFileContent(
      baseVal ?? '',
      oursVal ?? '',
      theirsVal ?? '',
      sourceBranch,
    );

    if (merged.hasConflict) {
      conflictedFiles.push(file);
      workingConflicts[file] = merged.content;
    } else {
      mergedSnapshot[file] = merged.content;
    }
  }

  // (d) Conflict case
  if (conflictedFiles.length > 0) {
    const { working, staging } = applySnapshotToWorkspace(state, mergedSnapshot);
    const nextWorking: Record<string, string> = {
      ...working,
      ...workingConflicts,
    };

    const nextState: GitState = {
      ...state,
      working: nextWorking,
      staging,
      mergeInProgress: {
        sourceBranch,
        targetBranch,
        sourceCommitId,
        conflictedFiles,
      },
    };

    return {
      ok: true,
      command,
      newState: nextState,
      events: [
        {
          type: 'MERGE_CONFLICT',
          source: sourceBranch,
          target: targetBranch,
          files: conflictedFiles,
        },
      ],
      explanation: `Merge conflict in ${formatList(conflictedFiles)} while merging "${sourceBranch}" into "${targetBranch}". Look for <<<<<<< HEAD, =======, and >>>>>>> ${sourceBranch} markers in your Working Folder, resolve them, stage with \`git add\`, and commit to finish.`,
    };
  }

  // (c) Clean 3-way merge commit
  const message = `Merge branch '${sourceBranch}' into ${targetBranch}`;
  const parentIds = [targetCommitId, sourceCommitId];
  const mergeCommitId = createMergeCommitId(targetBranch, parentIds, message, mergedSnapshot);
  const author = state.config?.userName || 'Crew Player';

  const mergeCommit: Commit = {
    id: mergeCommitId,
    message,
    parentIds,
    snapshot: mergedSnapshot,
    author,
  };

  const { working, staging } = applySnapshotToWorkspace(state, mergedSnapshot);
  const nextState: GitState = {
    ...state,
    working,
    staging,
    commits: {
      ...state.commits,
      [mergeCommitId]: mergeCommit,
    },
    branches: {
      ...state.branches,
      [targetBranch]: mergeCommitId,
    },
    mergeInProgress: null,
  };

  return {
    ok: true,
    command,
    newState: nextState,
    events: [
      {
        type: 'MERGE_COMPLETED',
        source: sourceBranch,
        target: targetBranch,
        strategy: 'three-way',
        commitId: mergeCommitId,
      },
    ],
    explanation: `Merged "${sourceBranch}" into "${targetBranch}" with a clean 3-way merge commit (${mergeCommitId.slice(0, 5)}) pointing to both parent commits.`,
  };
}
