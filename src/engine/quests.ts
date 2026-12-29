import type { Commit, GitState, PullRequest, RemoteState } from './types';

export interface QuestStep {
  id: 'branch-commit' | 'push-remote' | 'conflict' | 'resolve-ship';
  title: string;
  hint: string;
  done: boolean;
}

export interface QuestSnapshot {
  title: string;
  steps: QuestStep[];
  completed: boolean;
  completedCount: number;
  totalCount: number;
}

function hasConflictMarkers(content: string | undefined): boolean {
  if (!content) return false;
  return content.includes('<<<<<<<') || content.includes('=======') || content.includes('>>>>>>>');
}

export function getQuestProgress(params: {
  localState: GitState;
  remoteState: RemoteState;
  conflictSeen: boolean;
  resolvedAfterConflict: boolean;
}): QuestSnapshot {
  const { localState, remoteState, conflictSeen, resolvedAfterConflict } = params;

  const commitCount = Object.keys(localState.commits).length;
  const remoteCommitCount = Object.keys(remoteState.commits).length;
  const branchCount = Object.keys(localState.branches).length;

  const branchOrCommitDone = branchCount >= 2 || commitCount >= 2 || remoteCommitCount >= 2;
  const pushRemoteDone = remoteCommitCount >= 2;
  const conflictDone =
    conflictSeen ||
    Boolean(localState.mergeInProgress?.conflictedFiles.length) ||
    Object.values(localState.working).some((c) => hasConflictMarkers(c));

  const mainTipId = remoteState.branches.main;
  const mainTipCommit = mainTipId ? remoteState.commits[mainTipId] : undefined;
  const remoteClean =
    !hasConflictMarkers(mainTipCommit?.snapshot['README.md']) &&
    !Object.values(mainTipCommit?.snapshot ?? {}).some((c) => hasConflictMarkers(c));
  const resolveShipDone = conflictDone && resolvedAfterConflict && remoteClean;

  const steps: QuestStep[] = [
    {
      id: 'branch-commit',
      title: 'Branch & commit',
      hint: 'Try `git add index.html`, `git commit -m "Add home"`, or `git switch -c feat`.',
      done: branchOrCommitDone,
    },
    {
      id: 'push-remote',
      title: 'Push to origin',
      hint: 'Run `git push` (or `git push -u origin <branch>`) so the shared Remote moves ahead.',
      done: pushRemoteDone,
    },
    {
      id: 'conflict',
      title: 'Trigger a merge conflict',
      hint: 'Have two players edit `README.md` differently, commit, and push—then the second runs `git pull`.',
      done: conflictDone,
    },
    {
      id: 'resolve-ship',
      title: 'Resolve & push clean',
      hint: 'Edit `README.md` to remove conflict markers, run `git add README.md`, `git commit -m "Resolve"`, then `git push`.',
      done: resolveShipDone,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  return {
    title: 'Team Quest: Ship & Resolve',
    steps,
    completed: completedCount === steps.length,
    completedCount,
    totalCount: steps.length,
  };
}

/**
 * Pure helper simulating a teammate committing a conflicting edit to `README.md`
 * directly on the shared Remote `main` branch (useful for Chaos Events / solo testing).
 */
export function applyChaosTeammateEdit(remote: RemoteState, author = 'Teammate-Bot'): RemoteState {
  const tipId = remote.branches.main;
  const tip = tipId ? remote.commits[tipId] : undefined;
  const baseSnapshot = tip?.snapshot ?? {};
  const existingReadme = baseSnapshot['README.md'] ?? '# Git Crew\nWelcome aboard!\n';
  const chaosId = `ch${Object.keys(remote.commits).length + 1}a0f${tipId ? tipId.slice(0, 2) : '00'}`;

  const nextReadme = `${existingReadme.trimEnd()}\nChaos update by ${author}: rockets enabled!\n`;
  const chaosCommit: Commit = {
    id: chaosId,
    message: `Update README (${author})`,
    parentIds: tipId ? [tipId] : [],
    snapshot: {
      ...baseSnapshot,
      'README.md': nextReadme,
    },
    author,
  };

  const prs: PullRequest[] = [...(remote.prs ?? [])];

  return {
    ...remote,
    branches: {
      ...remote.branches,
      main: chaosId,
    },
    commits: {
      ...remote.commits,
      [chaosId]: chaosCommit,
    },
    prs,
  };
}
