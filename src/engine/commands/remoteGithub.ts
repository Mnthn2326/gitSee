import type { CommandResult, Commit, EngineEvent, GitState, PullRequest } from '../types';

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

function getRemotesMap(state: GitState): Record<string, string> {
  if (state.remotes) {
    return { ...state.remotes };
  }
  if (state.remote.url) {
    return { [state.remote.name]: state.remote.url };
  }
  return {};
}

function copyCommit(commit: Commit): Commit {
  return {
    id: commit.id,
    message: commit.message,
    parentIds: [...commit.parentIds],
    snapshot: { ...commit.snapshot },
    author: commit.author,
  };
}

function copyPr(pr: PullRequest): PullRequest {
  return {
    ...pr,
    reviews: pr.reviews.map((review) => ({ ...review })),
  };
}

function copyCommitsMap(commits: Record<string, Commit>): Record<string, Commit> {
  const out: Record<string, Commit> = {};
  for (const [id, commit] of Object.entries(commits)) {
    out[id] = copyCommit(commit);
  }
  return out;
}

function createCommitId(
  seed: string,
  existingCommits: Record<string, Commit>,
  extraCommits: Record<string, Commit> = {},
): string {
  let salt = 0;
  while (salt < 1000) {
    const input = salt === 0 ? seed : `${seed}:${salt}`;
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b1;
    for (let i = 0; i < input.length; i += 1) {
      const code = input.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    const hex = ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 7);
    if (!existingCommits[hex] && !extraCommits[hex]) {
      return hex;
    }
    salt += 1;
  }
  return `c${Object.keys(existingCommits).length + Object.keys(extraCommits).length}`.slice(0, 7);
}

function getAncestors(commits: Record<string, Commit>, startId: string | undefined): Set<string> {
  const visited = new Set<string>();
  if (!startId) return visited;
  const queue: string[] = [startId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const commit = commits[id];
    if (!commit) continue;
    for (const parentId of commit.parentIds) {
      if (!visited.has(parentId)) {
        queue.push(parentId);
      }
    }
  }
  return visited;
}

function isAncestor(
  commits: Record<string, Commit>,
  possibleAncestor: string,
  descendant: string,
): boolean {
  if (possibleAncestor === descendant) return true;
  return getAncestors(commits, descendant).has(possibleAncestor);
}

function findMergeBase(
  commits: Record<string, Commit>,
  a: string,
  b: string,
): string | null {
  const ancestorsA = getAncestors(commits, a);
  const visited = new Set<string>();
  const queue: string[] = [b];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    if (ancestorsA.has(id)) {
      return id;
    }
    const commit = commits[id];
    if (!commit) continue;
    for (const parentId of commit.parentIds) {
      if (!visited.has(parentId)) {
        queue.push(parentId);
      }
    }
  }
  return null;
}

function collectMissingCommits(
  sourceCommits: Record<string, Commit>,
  targetCommits: Record<string, Commit>,
  tipId: string | undefined,
): string[] {
  if (!tipId || !sourceCommits[tipId]) return [];
  const order: string[] = [];
  const visited = new Set<string>();

  function visit(id: string): void {
    if (visited.has(id) || targetCommits[id] || !sourceCommits[id]) return;
    visited.add(id);
    for (const parentId of sourceCommits[id].parentIds) {
      visit(parentId);
    }
    order.push(id);
  }

  visit(tipId);
  return order;
}

function threeWayMergeSnapshots(
  base: Record<string, string>,
  ours: Record<string, string>,
  theirs: Record<string, string>,
  sourceLabel: string,
): { merged: Record<string, string>; conflictedFiles: string[] } {
  const files = Array.from(
    new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)]),
  ).sort();

  const merged: Record<string, string> = {};
  const conflictedFiles: string[] = [];

  for (const file of files) {
    const hasBase = Object.prototype.hasOwnProperty.call(base, file);
    const hasOurs = Object.prototype.hasOwnProperty.call(ours, file);
    const hasTheirs = Object.prototype.hasOwnProperty.call(theirs, file);
    const b = hasBase ? base[file] : undefined;
    const o = hasOurs ? ours[file] : undefined;
    const t = hasTheirs ? theirs[file] : undefined;

    if (o === t) {
      if (hasOurs && o !== undefined) {
        merged[file] = o;
      }
      continue;
    }

    if (o === b) {
      if (hasTheirs && t !== undefined) {
        merged[file] = t;
      }
      continue;
    }

    if (t === b) {
      if (hasOurs && o !== undefined) {
        merged[file] = o;
      }
      continue;
    }

    conflictedFiles.push(file);
    merged[file] = `<<<<<<< HEAD\n${o ?? ''}\n=======\n${t ?? ''}\n>>>>>>> ${sourceLabel}\n`;
  }

  return { merged, conflictedFiles };
}

function applySnapshotToWorking(
  working: Record<string, string>,
  oldTracked: Record<string, string>,
  newTracked: Record<string, string>,
  ignored: string[],
): Record<string, string> {
  const next: Record<string, string> = { ...working };
  for (const file of Object.keys(oldTracked)) {
    if (!Object.prototype.hasOwnProperty.call(newTracked, file) && !ignored.includes(file)) {
      delete next[file];
    }
  }
  for (const [file, content] of Object.entries(newTracked)) {
    if (!ignored.includes(file)) {
      next[file] = content;
    }
  }
  return next;
}

function resolveUpstream(upstream: string): { remoteName: string; branch: string } | null {
  const slashIdx = upstream.indexOf('/');
  if (slashIdx <= 0 || slashIdx === upstream.length - 1) return null;
  return {
    remoteName: upstream.slice(0, slashIdx),
    branch: upstream.slice(slashIdx + 1),
  };
}

function hasRemote(remotes: Record<string, string>, remoteName: string): boolean {
  return Object.prototype.hasOwnProperty.call(remotes, remoteName);
}

function formatCommitWord(count: number): string {
  return count === 1 ? 'commit' : 'commits';
}

function parseFlagValue(args: string[], flags: string[]): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    if (flags.includes(args[i]) && args[i + 1] !== undefined) {
      return args[i + 1];
    }
    for (const flag of flags) {
      if (args[i].startsWith(`${flag}=`)) {
        return args[i].slice(flag.length + 1);
      }
    }
  }
  return undefined;
}

function hasSnapshotConflict(
  commits: Record<string, Commit>,
  targetTip: string,
  sourceTip: string,
  sourceLabel: string,
): boolean {
  if (targetTip === sourceTip || isAncestor(commits, sourceTip, targetTip) || isAncestor(commits, targetTip, sourceTip)) {
    return false;
  }
  const baseId = findMergeBase(commits, targetTip, sourceTip);
  const base = baseId ? commits[baseId]?.snapshot ?? {} : {};
  const targetSnap = commits[targetTip]?.snapshot ?? {};
  const sourceSnap = commits[sourceTip]?.snapshot ?? {};
  return threeWayMergeSnapshots(base, targetSnap, sourceSnap, sourceLabel).conflictedFiles.length > 0;
}

function resolveCleanMergedSnapshot(
  commits: Record<string, Commit>,
  targetTip: string,
  sourceTip: string,
  sourceLabel: string,
): Record<string, string> {
  if (isAncestor(commits, targetTip, sourceTip)) {
    return { ...(commits[sourceTip]?.snapshot ?? {}) };
  }
  if (isAncestor(commits, sourceTip, targetTip)) {
    return { ...(commits[targetTip]?.snapshot ?? {}) };
  }
  const baseId = findMergeBase(commits, targetTip, sourceTip);
  const base = baseId ? commits[baseId]?.snapshot ?? {} : {};
  const targetSnap = commits[targetTip]?.snapshot ?? {};
  const sourceSnap = commits[sourceTip]?.snapshot ?? {};
  const { merged, conflictedFiles } = threeWayMergeSnapshots(base, targetSnap, sourceSnap, sourceLabel);
  if (conflictedFiles.length === 0) {
    return merged;
  }
  // When a PR conflict was previously marked resolved, keep source changes cleanly.
  const resolved = { ...targetSnap, ...sourceSnap };
  return resolved;
}

export function runRemote(state: GitState, args: string[], command: string): CommandResult {
  const remotes = getRemotesMap(state);

  if (args.length === 0) {
    const names = Object.keys(remotes);
    return {
      ok: true,
      command,
      newState: state,
      events: [],
      explanation:
        names.length > 0
          ? `Configured remotes: ${names.join(', ')}.`
          : 'No remotes configured yet—try `git remote add origin <url>`.',
    };
  }

  if (args[0] === '-v' || args[0] === '--verbose') {
    const entries = Object.entries(remotes);
    return {
      ok: true,
      command,
      newState: state,
      events: [],
      explanation:
        entries.length > 0
          ? entries.map(([name, url]) => `${name} → ${url}`).join('; ')
          : 'No remotes configured yet—try `git remote add origin <url>`.',
    };
  }

  if (args[0] === 'add') {
    const name = args[1];
    const url = args[2];
    if (!name || !url) {
      return makeError(
        state,
        command,
        'Missing remote name or URL.',
        'Use `git remote add <name> <url>`, e.g. `git remote add origin https://github.com/team/repo.git`.',
      );
    }

    if (hasRemote(remotes, name)) {
      return makeError(
        state,
        command,
        `Remote "${name}" already exists.`,
        `Pick a different alias (like \`upstream\`) or inspect existing ones with \`git remote -v\`.`,
      );
    }

    const nextRemotes = { ...remotes, [name]: url };
    const nextRemote =
      name === state.remote.name && !state.remote.url
        ? { ...state.remote, url }
        : state.remote;

    return {
      ok: true,
      command,
      newState: {
        ...state,
        remotes: nextRemotes,
        remote: nextRemote,
      },
      events: [{ type: 'REMOTE_ADDED', name, url }],
      explanation: `Added remote "${name}" pointing to ${url}. You can now fetch, pull, or push using that alias.`,
    };
  }

  return makeError(
    state,
    command,
    `Unsupported remote subcommand "${args[0]}".`,
    'Try `git remote`, `git remote -v`, or `git remote add <name> <url>`.',
  );
}

export function runClone(state: GitState, args: string[], command: string): CommandResult {
  const url = args[0];
  if (!url) {
    return makeError(
      state,
      command,
      'Missing repository URL to clone.',
      'Provide a URL like `git clone https://github.com/git-crew/playground.git`.',
    );
  }

  const remoteName = state.remote.name || 'origin';
  const remoteBranches = { ...state.remote.branches };
  const branchNames = Object.keys(remoteBranches);
  const defaultBranch = remoteBranches.main ? 'main' : (branchNames[0] ?? 'main');
  const defaultTip = remoteBranches[defaultBranch];

  const copiedCommits = copyCommitsMap(state.remote.commits);
  const remoteTracking: Record<string, string> = {};
  for (const [branch, tipId] of Object.entries(remoteBranches)) {
    remoteTracking[`${remoteName}/${branch}`] = tipId;
  }

  const defaultSnapshot = defaultTip ? { ...(copiedCommits[defaultTip]?.snapshot ?? {}) } : {};
  const localBranches: Record<string, string> = defaultTip ? { [defaultBranch]: defaultTip } : {};
  const upstreams: Record<string, string> = defaultTip
    ? { [defaultBranch]: `${remoteName}/${defaultBranch}` }
    : {};

  const commitIds = defaultTip
    ? collectMissingCommits(copiedCommits, {}, defaultTip)
    : Object.keys(copiedCommits);

  const nextState: GitState = {
    ...state,
    working: { ...defaultSnapshot },
    staging: { ...defaultSnapshot },
    commits: copiedCommits,
    branches: localBranches,
    headBranch: defaultBranch,
    stash: [],
    remote: {
      ...state.remote,
      name: remoteName,
      url,
      branches: remoteBranches,
      commits: copyCommitsMap(state.remote.commits),
      prs: (state.remote.prs ?? []).map(copyPr),
    },
    remotes: { [remoteName]: url },
    remoteTracking,
    upstreams,
    mergeInProgress: null,
    initialized: true,
  };

  return {
    ok: true,
    command,
    newState: nextState,
    events: [
      {
        type: 'COMMITS_SYNCED',
        direction: 'clone',
        branch: defaultBranch,
        commitIds,
      },
    ],
    explanation: `Cloned ${url} into your Local Repo, populated Working Folder and Staging from "${defaultBranch}", and wired up "${remoteName}" tracking.`,
  };
}

export function runFetch(state: GitState, args: string[], command: string): CommandResult {
  const remotes = getRemotesMap(state);
  const remoteName = args[0] ?? state.remote.name ?? 'origin';

  if (!hasRemote(remotes, remoteName)) {
    return makeError(
      state,
      command,
      `Remote "${remoteName}" does not exist.`,
      `Add it first with \`git remote add ${remoteName} <url>\` or check \`git remote -v\`.`,
    );
  }

  const targetBranch = args[1];
  const nextCommits = copyCommitsMap(state.commits);
  const nextRemoteTracking: Record<string, string> = { ...(state.remoteTracking ?? {}) };
  const fetchedIds: string[] = [];

  const branchesToFetch = targetBranch
    ? (state.remote.branches[targetBranch] ? [targetBranch] : null)
    : Object.keys(state.remote.branches);

  if (!branchesToFetch) {
    return makeError(
      state,
      command,
      `Couldn't find branch "${targetBranch}" on "${remoteName}".`,
      `Available remote branches: ${Object.keys(state.remote.branches).join(', ') || 'none'}.`,
    );
  }

  for (const branch of branchesToFetch) {
    const tipId = state.remote.branches[branch];
    const missing = collectMissingCommits(state.remote.commits, nextCommits, tipId);
    for (const id of missing) {
      nextCommits[id] = copyCommit(state.remote.commits[id]);
      fetchedIds.push(id);
    }
    nextRemoteTracking[`${remoteName}/${branch}`] = tipId;
  }

  const eventBranch =
    targetBranch ??
    (state.remote.branches[state.headBranch]
      ? state.headBranch
      : (state.remote.branches.main ? 'main' : (branchesToFetch[0] ?? state.headBranch)));

  return {
    ok: true,
    command,
    newState: {
      ...state,
      commits: nextCommits,
      remoteTracking: nextRemoteTracking,
    },
    events: [
      {
        type: 'COMMITS_SYNCED',
        direction: 'fetch',
        branch: eventBranch,
        commitIds: fetchedIds,
      },
    ],
    explanation:
      fetchedIds.length > 0
        ? `Fetched ${fetchedIds.length} new ${formatCommitWord(fetchedIds.length)} into ${remoteName}/* tracking refs. Working Folder, Staging, and local branches were left completely untouched!`
        : `Fetched from ${remoteName}—your tracking refs are already up to date. Working Folder, Staging, and local branches stayed untouched.`,
  };
}

export function runPull(state: GitState, args: string[], command: string): CommandResult {
  if (state.mergeInProgress) {
    return makeError(
      state,
      command,
      'You have unresolved merge conflicts in progress.',
      `Finish resolving ${state.mergeInProgress.conflictedFiles.join(', ')} before pulling again.`,
    );
  }

  const remotes = getRemotesMap(state);
  const currentBranch = state.headBranch;
  const upstreamRef = state.upstreams?.[currentBranch];
  const parsedUpstream = upstreamRef ? resolveUpstream(upstreamRef) : null;

  const remoteName = args[0] ?? parsedUpstream?.remoteName ?? state.remote.name ?? 'origin';
  const remoteBranch = args[1] ?? parsedUpstream?.branch ?? currentBranch;

  if (!hasRemote(remotes, remoteName)) {
    return makeError(
      state,
      command,
      `Remote "${remoteName}" does not exist.`,
      `Add it first with \`git remote add ${remoteName} <url>\` or run \`git remote -v\`.`,
    );
  }

  const remoteTip = state.remote.branches[remoteBranch];
  if (!remoteTip) {
    return makeError(
      state,
      command,
      `Remote branch "${remoteName}/${remoteBranch}" was not found.`,
      `Check available remote branches (${Object.keys(state.remote.branches).join(', ') || 'none'}) or push this branch first.`,
    );
  }

  const nextCommits = copyCommitsMap(state.commits);
  const fetchedIds = collectMissingCommits(state.remote.commits, nextCommits, remoteTip);
  for (const id of fetchedIds) {
    nextCommits[id] = copyCommit(state.remote.commits[id]);
  }

  const nextRemoteTracking: Record<string, string> = {
    ...(state.remoteTracking ?? {}),
    [`${remoteName}/${remoteBranch}`]: remoteTip,
  };

  const fetchEvent: EngineEvent = {
    type: 'COMMITS_SYNCED',
    direction: 'fetch',
    branch: remoteBranch,
    commitIds: fetchedIds,
  };

  const localTip = state.branches[currentBranch];
  const sourceLabel = `${remoteName}/${remoteBranch}`;

  if (localTip && (localTip === remoteTip || isAncestor(nextCommits, remoteTip, localTip))) {
    return {
      ok: true,
      command,
      newState: {
        ...state,
        commits: nextCommits,
        remoteTracking: nextRemoteTracking,
      },
      events: [fetchEvent],
      explanation: `Already up to date with ${sourceLabel}.`,
    };
  }

  // Fast-forward pull
  if (!localTip || isAncestor(nextCommits, localTip, remoteTip)) {
    const oldSnapshot = localTip ? nextCommits[localTip]?.snapshot ?? {} : {};
    const newSnapshot = { ...(nextCommits[remoteTip]?.snapshot ?? {}) };
    return {
      ok: true,
      command,
      newState: {
        ...state,
        working: applySnapshotToWorking(state.working, oldSnapshot, newSnapshot, state.ignored),
        staging: newSnapshot,
        commits: nextCommits,
        branches: { ...state.branches, [currentBranch]: remoteTip },
        remoteTracking: nextRemoteTracking,
      },
      events: [
        fetchEvent,
        {
          type: 'MERGE_COMPLETED',
          source: sourceLabel,
          target: currentBranch,
          strategy: 'ff',
          commitId: remoteTip,
        },
      ],
      explanation: `Fetched ${sourceLabel} and fast-forwarded "${currentBranch}" to ${remoteTip}. Working Folder and Staging are updated!`,
    };
  }

  // 3-way merge pull
  const baseId = findMergeBase(nextCommits, localTip, remoteTip);
  const baseSnapshot = baseId ? nextCommits[baseId]?.snapshot ?? {} : {};
  const oursSnapshot = nextCommits[localTip]?.snapshot ?? {};
  const theirsSnapshot = nextCommits[remoteTip]?.snapshot ?? {};

  const { merged, conflictedFiles } = threeWayMergeSnapshots(
    baseSnapshot,
    oursSnapshot,
    theirsSnapshot,
    sourceLabel,
  );

  if (conflictedFiles.length > 0) {
    const cleanStaging: Record<string, string> = {};
    for (const [file, content] of Object.entries(merged)) {
      if (!conflictedFiles.includes(file)) {
        cleanStaging[file] = content;
      }
    }

    return {
      ok: true,
      command,
      newState: {
        ...state,
        working: applySnapshotToWorking(state.working, oursSnapshot, merged, state.ignored),
        staging: cleanStaging,
        commits: nextCommits,
        remoteTracking: nextRemoteTracking,
        mergeInProgress: {
          sourceBranch: sourceLabel,
          targetBranch: currentBranch,
          sourceCommitId: remoteTip,
          conflictedFiles,
        },
      },
      events: [
        fetchEvent,
        {
          type: 'MERGE_CONFLICT',
          source: sourceLabel,
          target: currentBranch,
          files: conflictedFiles,
        },
      ],
      explanation: `Fetched ${sourceLabel}, but merging into "${currentBranch}" hit a conflict in ${conflictedFiles.join(', ')}. Open those files to resolve the <<<<<<< markers, then stage and commit.`,
    };
  }

  const author = state.config?.userName ?? 'Crew Player';
  const mergeMessage = `Merge branch '${remoteBranch}' of ${remoteName}`;
  const mergeId = createCommitId(`${localTip}:${remoteTip}:${mergeMessage}`, nextCommits);
  nextCommits[mergeId] = {
    id: mergeId,
    message: mergeMessage,
    parentIds: [localTip, remoteTip],
    snapshot: { ...merged },
    author,
  };

  return {
    ok: true,
    command,
    newState: {
      ...state,
      working: applySnapshotToWorking(state.working, oursSnapshot, merged, state.ignored),
      staging: { ...merged },
      commits: nextCommits,
      branches: { ...state.branches, [currentBranch]: mergeId },
      remoteTracking: nextRemoteTracking,
    },
    events: [
      fetchEvent,
      {
        type: 'MERGE_COMPLETED',
        source: sourceLabel,
        target: currentBranch,
        strategy: 'three-way',
        commitId: mergeId,
      },
    ],
    explanation: `Fetched ${sourceLabel} and merged it into "${currentBranch}" with merge commit ${mergeId}.`,
  };
}

export function runPush(state: GitState, args: string[], command: string): CommandResult {
  let setUpstream = false;
  const positionals: string[] = [];

  for (const arg of args) {
    if (arg === '-u' || arg === '--set-upstream') {
      setUpstream = true;
    } else if (!arg.startsWith('-')) {
      positionals.push(arg);
    }
  }

  const remotes = getRemotesMap(state);
  let remoteName: string;
  let branch: string;

  if (positionals.length >= 2) {
    remoteName = positionals[0];
    branch = positionals[1];
  } else if (positionals.length === 1) {
    remoteName = positionals[0];
    branch = state.headBranch;
  } else {
    const upstream = state.upstreams?.[state.headBranch];
    if (!upstream) {
      return makeError(
        state,
        command,
        `The current branch "${state.headBranch}" has no upstream branch.`,
        `Run \`git push -u origin ${state.headBranch}\` to push it and remember the tracking link for future pushes.`,
      );
    }
    const parsed = resolveUpstream(upstream);
    if (!parsed) {
      return makeError(
        state,
        command,
        `Invalid upstream configuration "${upstream}".`,
        `Re-link it with \`git push -u origin ${state.headBranch}\`.`,
      );
    }
    remoteName = parsed.remoteName;
    branch = parsed.branch;
  }

  if (!hasRemote(remotes, remoteName)) {
    return makeError(
      state,
      command,
      `Remote "${remoteName}" does not exist.`,
      `Add it first with \`git remote add ${remoteName} <url>\` or check \`git remote -v\`.`,
    );
  }

  const localTip = state.branches[branch];
  if (!localTip || !state.commits[localTip]) {
    return makeError(
      state,
      command,
      `Local branch "${branch}" has no commits to push yet.`,
      'Stage your changes and create a commit before pushing.',
    );
  }

  const remoteTip = state.remote.branches[branch];
  if (remoteTip && remoteTip !== localTip) {
    const combinedCommits: Record<string, Commit> = {
      ...state.commits,
      ...state.remote.commits,
    };
    if (!isAncestor(combinedCommits, remoteTip, localTip)) {
      const unpushedIds = collectMissingCommits(state.commits, state.remote.commits, localTip);
      const rejectedEvent: EngineEvent = {
        type: 'COMMITS_SYNCED',
        direction: 'push',
        branch,
        commitIds: unpushedIds,
        rejected: true,
      };
      return makeError(
        state,
        command,
        `Push rejected: "${remoteName}/${branch}" has newer commits. Pull first!`,
        `Run \`git pull ${remoteName} ${branch}\` to integrate remote changes, then push again.`,
        [rejectedEvent],
      );
    }
  }

  const pushedIds = collectMissingCommits(state.commits, state.remote.commits, localTip);
  const nextRemoteCommits = copyCommitsMap(state.remote.commits);
  for (const id of pushedIds) {
    nextRemoteCommits[id] = copyCommit(state.commits[id]);
  }

  const nextRemoteBranches: Record<string, string> = {
    ...state.remote.branches,
    [branch]: localTip,
  };

  const nextRemoteTracking: Record<string, string> = {
    ...(state.remoteTracking ?? {}),
    [`${remoteName}/${branch}`]: localTip,
  };

  const nextUpstreams: Record<string, string> = { ...(state.upstreams ?? {}) };
  if (setUpstream) {
    nextUpstreams[branch] = `${remoteName}/${branch}`;
  }

  const upstreamNote = setUpstream
    ? ` Upstream set to "${remoteName}/${branch}" so future \`git push\` works without flags.`
    : '';

  return {
    ok: true,
    command,
    newState: {
      ...state,
      remote: {
        ...state.remote,
        commits: nextRemoteCommits,
        branches: nextRemoteBranches,
      },
      remoteTracking: nextRemoteTracking,
      upstreams: nextUpstreams,
    },
    events: [
      {
        type: 'COMMITS_SYNCED',
        direction: 'push',
        branch,
        commitIds: pushedIds,
      },
    ],
    explanation:
      pushedIds.length > 0
        ? `Pushed ${pushedIds.length} ${formatCommitWord(pushedIds.length)} to "${remoteName}/${branch}".${upstreamNote}`
        : `Everything up-to-date on "${remoteName}/${branch}".${upstreamNote}`,
  };
}

export function runGh(state: GitState, args: string[], command: string): CommandResult {
  const [group, action, ...rest] = args;

  if (group === 'repo' && action === 'create') {
    const name = rest.find((token) => !token.startsWith('-'));
    if (!name) {
      return makeError(
        state,
        command,
        'Missing repository name.',
        'Use `gh repo create <name>`, e.g. `gh repo create my-app`.',
      );
    }

    const url = name.includes('/')
      ? `https://github.com/${name}.git`
      : `https://github.com/git-crew/${name}.git`;
    const nextRemotes = getRemotesMap(state);
    if (hasRemote(nextRemotes, state.remote.name)) {
      nextRemotes[state.remote.name] = url;
    }

    return {
      ok: true,
      command,
      newState: {
        ...state,
        remote: {
          ...state.remote,
          url,
        },
        remotes: nextRemotes,
      },
      events: [
        {
          type: 'PR_UPDATED',
          id: 0,
          action: 'repo-create',
          title: name,
        },
      ],
      explanation: `Created simulated GitHub repository "${name}" at ${url}.`,
    };
  }

  if (group === 'pr' && action === 'create') {
    const title = parseFlagValue(rest, ['--title', '-t']);
    if (!title) {
      return makeError(
        state,
        command,
        'Pull Request needs a title.',
        'Use `gh pr create --title "Add feature"`.',
      );
    }

    const sourceBranch = parseFlagValue(rest, ['--head', '-H']) ?? state.headBranch;
    const targetBranch = parseFlagValue(rest, ['--base', '-B']) ?? 'main';

    if (sourceBranch === targetBranch) {
      return makeError(
        state,
        command,
        `Cannot open a PR from "${sourceBranch}" into itself.`,
        `Switch to and push a feature branch first, then run \`gh pr create --title "${title}"\`.`,
      );
    }

    const sourceTip = state.remote.branches[sourceBranch];
    if (!sourceTip) {
      return makeError(
        state,
        command,
        `Branch "${sourceBranch}" isn't on "${state.remote.name}" yet.`,
        `Push it first with \`git push -u ${state.remote.name} ${sourceBranch}\`, then open the PR.`,
      );
    }

    const targetTip = state.remote.branches[targetBranch];
    if (!targetTip) {
      return makeError(
        state,
        command,
        `Target branch "${targetBranch}" does not exist on "${state.remote.name}".`,
        `Available remote branches: ${Object.keys(state.remote.branches).join(', ') || 'none'}.`,
      );
    }

    const existingPrs = (state.remote.prs ?? []).map(copyPr);
    const nextId = existingPrs.reduce((max, pr) => Math.max(max, pr.id), 0) + 1;
    const conflict = hasSnapshotConflict(
      state.remote.commits,
      targetTip,
      sourceTip,
      sourceBranch,
    );

    const newPr: PullRequest = {
      id: nextId,
      title,
      sourceBranch,
      targetBranch,
      status: 'open',
      reviews: [],
      hasConflict: conflict,
    };

    return {
      ok: true,
      command,
      newState: {
        ...state,
        remote: {
          ...state.remote,
          prs: [...existingPrs, newPr],
        },
      },
      events: [
        {
          type: 'PR_UPDATED',
          id: nextId,
          action: 'open',
          title,
        },
      ],
      explanation: conflict
        ? `Opened PR #${nextId} "${title}" (${sourceBranch} → ${targetBranch}). Heads up: it has merge conflicts to resolve before merging.`
        : `Opened PR #${nextId} "${title}" (${sourceBranch} → ${targetBranch}) on GitHub.`,
    };
  }

  if (group === 'pr' && action === 'review') {
    const idToken = rest[0];
    const prId = idToken ? Number.parseInt(idToken, 10) : NaN;
    if (!Number.isInteger(prId) || prId <= 0) {
      return makeError(
        state,
        command,
        'Missing or invalid Pull Request number.',
        'Use `gh pr review <id> --approve | --request-changes | --comment "<msg>"`.',
      );
    }

    const prs = (state.remote.prs ?? []).map(copyPr);
    const prIndex = prs.findIndex((p) => p.id === prId);
    if (prIndex === -1) {
      return makeError(
        state,
        command,
        `Pull Request #${prId} was not found.`,
        'Open a PR first with `gh pr create --title "<title>"`.',
      );
    }

    const pr = prs[prIndex];
    if (pr.status === 'merged') {
      return makeError(
        state,
        command,
        `PR #${prId} is already merged.`,
        'Merged pull requests can no longer change review status.',
      );
    }

    const flagArgs = rest.slice(1);
    let verdict: 'approve' | 'request-changes' | 'comment' | null = null;
    let body = '';

    if (flagArgs.includes('--approve')) {
      verdict = 'approve';
      body = parseFlagValue(flagArgs, ['--body', '-b']) ?? 'Looks good to me!';
      pr.status = 'approved';
    } else if (flagArgs.includes('--request-changes')) {
      verdict = 'request-changes';
      const idx = flagArgs.indexOf('--request-changes');
      const inlineBody = flagArgs[idx + 1] && !flagArgs[idx + 1].startsWith('-') ? flagArgs[idx + 1] : undefined;
      body = parseFlagValue(flagArgs, ['--body', '-b']) ?? inlineBody ?? 'Please address the requested changes.';
      pr.status = 'changes-requested';
    } else if (flagArgs.some((f) => f === '--comment' || f.startsWith('--comment='))) {
      verdict = 'comment';
      body = parseFlagValue(flagArgs, ['--comment', '--body', '-b']) ?? 'Left a review comment.';
    }

    if (!verdict) {
      return makeError(
        state,
        command,
        'Choose a review verdict.',
        'Pass `--approve`, `--request-changes`, or `--comment "<message>"`.',
      );
    }

    const author = state.config?.userName ?? 'Crew Player';
    pr.reviews.push({ author, verdict, body });
    prs[prIndex] = pr;

    const verdictLabel =
      verdict === 'approve'
        ? 'approved'
        : verdict === 'request-changes'
          ? 'requested changes on'
          : 'commented on';

    return {
      ok: true,
      command,
      newState: {
        ...state,
        remote: {
          ...state.remote,
          prs,
        },
      },
      events: [
        {
          type: 'PR_UPDATED',
          id: prId,
          action: 'review',
          title: pr.title,
          verdict,
        },
      ],
      explanation: `You ${verdictLabel} PR #${prId} "${pr.title}".`,
    };
  }

  if (group === 'pr' && action === 'merge') {
    const idToken = rest[0];
    const prId = idToken ? Number.parseInt(idToken, 10) : NaN;
    if (!Number.isInteger(prId) || prId <= 0) {
      return makeError(
        state,
        command,
        'Missing or invalid Pull Request number.',
        'Use `gh pr merge <id> [--merge | --squash | --rebase]`.',
      );
    }

    const prs = (state.remote.prs ?? []).map(copyPr);
    const prIndex = prs.findIndex((p) => p.id === prId);
    if (prIndex === -1) {
      return makeError(
        state,
        command,
        `Pull Request #${prId} was not found.`,
        'Open a PR first with `gh pr create --title "<title>"`.',
      );
    }

    const pr = prs[prIndex];
    if (pr.status === 'merged') {
      return makeError(
        state,
        command,
        `PR #${prId} is already merged.`,
        'Run `git pull` locally to bring those merged changes down.',
      );
    }

    if (pr.hasConflict) {
      return makeError(
        state,
        command,
        `PR #${prId} has merge conflicts and cannot merge yet.`,
        `Resolve them on GitHub with \`gh pr resolve ${prId}\` first.`,
      );
    }

    const flagArgs = rest.slice(1);
    const strategy: 'merge-commit' | 'squash' | 'rebase' = flagArgs.includes('--squash')
      ? 'squash'
      : flagArgs.includes('--rebase')
        ? 'rebase'
        : 'merge-commit';

    const sourceTip = state.remote.branches[pr.sourceBranch];
    const targetTip = state.remote.branches[pr.targetBranch];
    if (!sourceTip || !targetTip) {
      return makeError(
        state,
        command,
        `One of the PR branches ("${pr.sourceBranch}" or "${pr.targetBranch}") is missing on remote.`,
        'Push the missing branch before merging.',
      );
    }

    const nextRemoteCommits = copyCommitsMap(state.remote.commits);
    const nextRemoteBranches = { ...state.remote.branches };
    const author = state.config?.userName ?? 'Crew Player';
    let newTargetTip = targetTip;

    if (strategy === 'merge-commit') {
      const mergedSnapshot = resolveCleanMergedSnapshot(
        nextRemoteCommits,
        targetTip,
        sourceTip,
        pr.sourceBranch,
      );
      const message = `Merge pull request #${prId} from ${pr.sourceBranch}`;
      const mergeId = createCommitId(`${targetTip}:${sourceTip}:${message}`, nextRemoteCommits);
      nextRemoteCommits[mergeId] = {
        id: mergeId,
        message,
        parentIds: [targetTip, sourceTip],
        snapshot: mergedSnapshot,
        author,
      };
      newTargetTip = mergeId;
    } else if (strategy === 'squash') {
      const mergedSnapshot = resolveCleanMergedSnapshot(
        nextRemoteCommits,
        targetTip,
        sourceTip,
        pr.sourceBranch,
      );
      const message = `${pr.title} (#${prId})`;
      const squashId = createCommitId(`squash:${targetTip}:${sourceTip}:${message}`, nextRemoteCommits);
      nextRemoteCommits[squashId] = {
        id: squashId,
        message,
        parentIds: [targetTip],
        snapshot: mergedSnapshot,
        author,
      };
      newTargetTip = squashId;
    } else {
      // rebase strategy: replay commits reachable from sourceTip but not targetTip
      const targetAncestors = getAncestors(nextRemoteCommits, targetTip);
      const toReplay: string[] = [];
      const visited = new Set<string>();

      function collectForRebase(id: string): void {
        if (visited.has(id) || targetAncestors.has(id) || !nextRemoteCommits[id]) return;
        visited.add(id);
        const c = nextRemoteCommits[id];
        if (c.parentIds[0]) {
          collectForRebase(c.parentIds[0]);
        }
        toReplay.push(id);
      }

      collectForRebase(sourceTip);

      let runningTip = targetTip;
      for (const origId of toReplay) {
        const orig = nextRemoteCommits[origId];
        const rebasedId = createCommitId(`rebase:${runningTip}:${origId}`, nextRemoteCommits);
        const runningSnap = nextRemoteCommits[runningTip]?.snapshot ?? {};
        const origBaseSnap = orig.parentIds[0]
          ? nextRemoteCommits[orig.parentIds[0]]?.snapshot ?? {}
          : {};
        const { merged, conflictedFiles } = threeWayMergeSnapshots(
          origBaseSnap,
          runningSnap,
          orig.snapshot,
          pr.sourceBranch,
        );
        nextRemoteCommits[rebasedId] = {
          id: rebasedId,
          message: orig.message,
          parentIds: [runningTip],
          snapshot: conflictedFiles.length === 0 ? merged : { ...runningSnap, ...orig.snapshot },
          author: orig.author,
        };
        runningTip = rebasedId;
      }
      newTargetTip = runningTip;
    }

    nextRemoteBranches[pr.targetBranch] = newTargetTip;
    pr.status = 'merged';
    pr.mergeStrategy = strategy;
    pr.hasConflict = false;
    prs[prIndex] = pr;

    const strategyText =
      strategy === 'squash'
        ? 'squash-merged'
        : strategy === 'rebase'
          ? 'rebased and merged'
          : 'merged (merge commit)';

    return {
      ok: true,
      command,
      newState: {
        ...state,
        remote: {
          ...state.remote,
          commits: nextRemoteCommits,
          branches: nextRemoteBranches,
          prs,
        },
      },
      events: [
        {
          type: 'PR_UPDATED',
          id: prId,
          action: 'merge',
          title: pr.title,
          strategy,
        },
      ],
      explanation: `PR #${prId} "${pr.title}" ${strategyText} into remote "${pr.targetBranch}". Local "${pr.targetBranch}" is behind—run \`git pull\` to sync!`,
    };
  }

  if (group === 'pr' && action === 'resolve') {
    const idToken = rest[0];
    const prId = idToken ? Number.parseInt(idToken, 10) : NaN;
    if (!Number.isInteger(prId) || prId <= 0) {
      return makeError(
        state,
        command,
        'Missing or invalid Pull Request number.',
        'Use `gh pr resolve <id>`.',
      );
    }

    const prs = (state.remote.prs ?? []).map(copyPr);
    const prIndex = prs.findIndex((p) => p.id === prId);
    if (prIndex === -1) {
      return makeError(
        state,
        command,
        `Pull Request #${prId} was not found.`,
        'Open a PR first with `gh pr create --title "<title>"`.',
      );
    }

    const pr = prs[prIndex];
    if (pr.status === 'merged') {
      return makeError(
        state,
        command,
        `PR #${prId} is already merged.`,
        'No conflicts left to resolve on a merged PR.',
      );
    }

    if (!pr.hasConflict) {
      return makeError(
        state,
        command,
        `PR #${prId} has no merge conflicts to resolve.`,
        `You can merge it directly with \`gh pr merge ${prId}\`.`,
      );
    }

    const nextRemoteCommits = copyCommitsMap(state.remote.commits);
    const nextRemoteBranches = { ...state.remote.branches };
    const sourceTip = nextRemoteBranches[pr.sourceBranch];
    const targetTip = nextRemoteBranches[pr.targetBranch];

    if (sourceTip && targetTip && nextRemoteCommits[sourceTip] && nextRemoteCommits[targetTip]) {
      const resolvedSnapshot = {
        ...nextRemoteCommits[targetTip].snapshot,
        ...nextRemoteCommits[sourceTip].snapshot,
      };
      const message = `Resolve merge conflicts for PR #${prId}`;
      const resolveId = createCommitId(`resolve:${sourceTip}:${targetTip}`, nextRemoteCommits);
      nextRemoteCommits[resolveId] = {
        id: resolveId,
        message,
        parentIds: [sourceTip, targetTip],
        snapshot: resolvedSnapshot,
        author: state.config?.userName ?? 'Crew Player',
      };
      nextRemoteBranches[pr.sourceBranch] = resolveId;
    }

    pr.hasConflict = false;
    prs[prIndex] = pr;

    return {
      ok: true,
      command,
      newState: {
        ...state,
        remote: {
          ...state.remote,
          commits: nextRemoteCommits,
          branches: nextRemoteBranches,
          prs,
        },
      },
      events: [
        {
          type: 'PR_UPDATED',
          id: prId,
          action: 'resolve-conflict',
          title: pr.title,
        },
      ],
      explanation: `Resolved merge conflicts on PR #${prId} "${pr.title}"—it's now clean and ready to merge with \`gh pr merge ${prId}\`.`,
    };
  }

  return makeError(
    state,
    command,
    `Unsupported gh command "${args.join(' ')}".`,
    'Try `gh repo create <name>`, `gh pr create --title "<t>"`, `gh pr review <id> --approve`, `gh pr merge <id>`, or `gh pr resolve <id>`.',
  );
}
