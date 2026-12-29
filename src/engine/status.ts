import type { FileStatus, GitState } from './types';

export function getHeadSnapshot(state: GitState): Record<string, string> {
  const headCommitId = state.branches[state.headBranch];
  if (!headCommitId) return {};
  return state.commits[headCommitId]?.snapshot ?? {};
}

export function getFileStatus(state: GitState, file: string): FileStatus {
  if (state.mergeInProgress?.conflictedFiles.includes(file)) {
    return 'conflicted';
  }

  if (state.ignored.includes(file)) {
    return 'ignored';
  }

  const head = getHeadSnapshot(state);
  const inHead = Object.prototype.hasOwnProperty.call(head, file);
  const inStaging = Object.prototype.hasOwnProperty.call(state.staging, file);
  const inWorking = Object.prototype.hasOwnProperty.call(state.working, file);

  if (!inHead && !inStaging && inWorking) {
    return 'untracked';
  }

  if (inWorking && inStaging) {
    const matchesStaging = state.working[file] === state.staging[file];
    const stagingDiffersFromHead = !inHead || state.staging[file] !== head[file];

    if (stagingDiffersFromHead && matchesStaging) {
      return 'staged';
    }
    if (stagingDiffersFromHead && !matchesStaging) {
      return 'staged-modified';
    }
    if (!matchesStaging) {
      return 'modified';
    }
    return 'clean';
  }

  if (inWorking && !inStaging && inHead) {
    return 'modified';
  }

  return 'clean';
}
