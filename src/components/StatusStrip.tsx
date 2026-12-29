import { getFileStatus, type GitState } from '../engine';

interface StatusStripProps {
  state: GitState;
  slowMo: boolean;
  canReplay: boolean;
  isAnimating: boolean;
  onReplay: () => void;
  onToggleSlowMo: () => void;
  onReset: () => void;
}

function getAncestors(commits: GitState['commits'], startId: string | undefined): Set<string> {
  const visited = new Set<string>();
  const queue = startId ? [startId] : [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    const commit = commits[id];
    if (!commit) continue;
    visited.add(id);
    for (const pid of commit.parentIds) {
      if (!visited.has(pid)) queue.push(pid);
    }
  }
  return visited;
}

function computeAheadBehind(state: GitState): { ahead: number; behind: number } {
  const localTip = state.branches[state.headBranch];
  const remoteTip = state.remote.branches[state.headBranch];
  if (!localTip && !remoteTip) return { ahead: 0, behind: 0 };
  if (localTip === remoteTip) return { ahead: 0, behind: 0 };

  const allCommits: GitState['commits'] = { ...state.remote.commits, ...state.commits };
  const localAnc = getAncestors(allCommits, localTip);
  const remoteAnc = getAncestors(allCommits, remoteTip);

  let ahead = 0;
  for (const id of localAnc) {
    if (!remoteAnc.has(id)) ahead += 1;
  }
  let behind = 0;
  for (const id of remoteAnc) {
    if (!localAnc.has(id)) behind += 1;
  }
  return { ahead, behind };
}

export function StatusStrip({
  state,
  slowMo,
  canReplay,
  isAnimating,
  onReplay,
  onToggleSlowMo,
  onReset,
}: StatusStripProps) {
  const { ahead, behind } = computeAheadBehind(state);
  const changedCount = Object.keys(state.working).filter((file) => {
    const s = getFileStatus(state, file);
    return s !== 'clean' && s !== 'ignored';
  }).length;

  return (
    <div className="panel-header status-strip" role="status" aria-label="Repository status strip">
      <div className="status-metrics">
        <span className="status-chip status-branch" title="Current branch">
          ⎇ {state.headBranch}
        </span>
        <span className="status-chip" title="Commits ahead / behind origin">
          ↑{ahead} ↓{behind}
        </span>
        <span
          className={`status-chip ${changedCount > 0 ? 'status-dirty' : ''}`}
          title="Changed or untracked files"
        >
          {changedCount} changed
        </span>
        {isAnimating && (
          <span className="status-chip status-live">
            {slowMo ? 'Slow-mo' : 'Playing'}
          </span>
        )}
      </div>

      <div className="status-controls" role="toolbar" aria-label="Animation controls">
        <button
          type="button"
          className="btn btn-sm"
          onClick={onReplay}
          disabled={!canReplay}
          title="Replay last animation"
        >
          ↻ Replay
        </button>
        <button
          type="button"
          className={`btn btn-sm ${slowMo ? 'btn-active' : ''}`}
          aria-pressed={slowMo}
          onClick={onToggleSlowMo}
          title="Toggle slow-motion (0.3×)"
        >
          {slowMo ? '0.3×' : 'Slow'}
        </button>
        <button type="button" className="btn btn-sm" onClick={onReset} title="Reset demo">
          Reset
        </button>
      </div>
    </div>
  );
}
