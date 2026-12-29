import { describe, expect, it } from 'vitest';
import { createInitialState } from '../initialState';
import { runClone, runFetch, runGh, runPull, runPush, runRemote } from '../commands/remoteGithub';
import type { Commit, GitState } from '../types';

function addLocalCommit(
  state: GitState,
  id: string,
  message: string,
  snapshotPatch: Record<string, string>,
  branch = state.headBranch,
): GitState {
  const parentId = state.branches[branch];
  const parentSnap = parentId ? state.commits[parentId]?.snapshot ?? {} : {};
  const commit: Commit = {
    id,
    message,
    parentIds: parentId ? [parentId] : [],
    snapshot: { ...parentSnap, ...snapshotPatch },
    author: 'Crew Player',
  };
  return {
    ...state,
    working: { ...state.working, ...snapshotPatch },
    staging: { ...commit.snapshot },
    commits: { ...state.commits, [id]: commit },
    branches: { ...state.branches, [branch]: id },
  };
}

function addRemoteCommit(
  state: GitState,
  id: string,
  message: string,
  snapshotPatch: Record<string, string>,
  branch = 'main',
): GitState {
  const parentId = state.remote.branches[branch];
  const parentSnap = parentId ? state.remote.commits[parentId]?.snapshot ?? {} : {};
  const commit: Commit = {
    id,
    message,
    parentIds: parentId ? [parentId] : [],
    snapshot: { ...parentSnap, ...snapshotPatch },
    author: 'teammate',
  };
  return {
    ...state,
    remote: {
      ...state.remote,
      commits: { ...state.remote.commits, [id]: commit },
      branches: { ...state.remote.branches, [branch]: id },
    },
  };
}

describe('remote & GitHub engine', () => {
  describe('git remote', () => {
    it('lists remotes and adds a new remote without mutating original state', () => {
      const initial = createInitialState();

      const listRes = runRemote(initial, [], 'git remote');
      expect(listRes.ok).toBe(true);
      expect(listRes.newState).toBe(initial);
      expect(listRes.explanation).toContain('origin');

      const verboseRes = runRemote(initial, ['-v'], 'git remote -v');
      expect(verboseRes.ok).toBe(true);
      expect(verboseRes.explanation).toContain('https://github.com/git-crew/playground.git');

      const addRes = runRemote(
        initial,
        ['add', 'upstream', 'https://github.com/upstream/repo.git'],
        'git remote add upstream https://github.com/upstream/repo.git',
      );
      expect(addRes.ok).toBe(true);
      expect(addRes.newState.remotes?.upstream).toBe('https://github.com/upstream/repo.git');
      expect(initial.remotes?.upstream).toBeUndefined();
      expect(addRes.events).toEqual([
        {
          type: 'REMOTE_ADDED',
          name: 'upstream',
          url: 'https://github.com/upstream/repo.git',
        },
      ]);
    });

    it('returns friendly errors for missing args and duplicate remote names', () => {
      const initial = createInitialState();

      const missingRes = runRemote(initial, ['add', 'upstream'], 'git remote add upstream');
      expect(missingRes.ok).toBe(false);
      expect(missingRes.newState).toBe(initial);
      expect(missingRes.events[0]?.type).toBe('ERROR');

      const dupRes = runRemote(
        initial,
        ['add', 'origin', 'https://github.com/other/repo.git'],
        'git remote add origin https://github.com/other/repo.git',
      );
      expect(dupRes.ok).toBe(false);
      expect(dupRes.newState).toBe(initial);
      if (!dupRes.ok) {
        expect(dupRes.error.message).toContain('already exists');
      }
    });
  });

  describe('git clone', () => {
    it('populates local repo, working, staging, tracking refs, and upstreams from remote', () => {
      const base = addRemoteCommit(createInitialState(), 'r2b3c4d', 'Remote feature', {
        'app.js': 'console.log("hi");\n',
      });
      const blankLocal: GitState = {
        ...base,
        working: {},
        staging: {},
        commits: {},
        branches: {},
        remotes: {},
        remoteTracking: {},
        upstreams: {},
        initialized: false,
      };

      const res = runClone(
        blankLocal,
        ['https://github.com/git-crew/app.git'],
        'git clone https://github.com/git-crew/app.git',
      );

      expect(res.ok).toBe(true);
      expect(res.newState.headBranch).toBe('main');
      expect(res.newState.branches.main).toBe('r2b3c4d');
      expect(res.newState.remoteTracking?.['origin/main']).toBe('r2b3c4d');
      expect(res.newState.upstreams?.main).toBe('origin/main');
      expect(res.newState.remotes?.origin).toBe('https://github.com/git-crew/app.git');
      expect(res.newState.working['app.js']).toBe('console.log("hi");\n');
      expect(res.newState.staging['app.js']).toBe('console.log("hi");\n');
      expect(res.newState.commits['r2b3c4d']).toBeDefined();
      expect(blankLocal.commits['r2b3c4d']).toBeUndefined();
      expect(res.events).toEqual([
        {
          type: 'COMMITS_SYNCED',
          direction: 'clone',
          branch: 'main',
          commitIds: ['c1a2b3d', 'r2b3c4d'],
        },
      ]);
    });

    it('returns a friendly error when URL is missing', () => {
      const initial = createInitialState();
      const res = runClone(initial, [], 'git clone');
      expect(res.ok).toBe(false);
      expect(res.newState).toBe(initial);
    });
  });

  describe('git fetch', () => {
    it('copies missing commits and updates origin/* WITHOUT touching working, staging, or local branches', () => {
      const initial = addRemoteCommit(createInitialState(), 'r999999', 'Teammate commit', {
        'team.md': 'hello team\n',
      });

      const res = runFetch(initial, ['origin'], 'git fetch origin');

      expect(res.ok).toBe(true);
      expect(res.newState.commits['r999999']).toBeDefined();
      expect(res.newState.remoteTracking?.['origin/main']).toBe('r999999');

      // Critical invariant: WF, ST, and local branch refs untouched
      expect(res.newState.working).toBe(initial.working);
      expect(res.newState.staging).toBe(initial.staging);
      expect(res.newState.branches).toBe(initial.branches);
      expect(res.newState.branches.main).toBe('c1a2b3d');
      expect(initial.commits['r999999']).toBeUndefined();

      expect(res.events).toEqual([
        {
          type: 'COMMITS_SYNCED',
          direction: 'fetch',
          branch: 'main',
          commitIds: ['r999999'],
        },
      ]);
    });
  });

  describe('git pull', () => {
    it('fast-forwards when local is behind remote', () => {
      const initial = addRemoteCommit(createInitialState(), 'r222222', 'Remote update', {
        'notes.txt': 'fresh notes\n',
      });

      const res = runPull(initial, ['origin', 'main'], 'git pull origin main');

      expect(res.ok).toBe(true);
      expect(res.newState.branches.main).toBe('r222222');
      expect(res.newState.remoteTracking?.['origin/main']).toBe('r222222');
      expect(res.newState.working['notes.txt']).toBe('fresh notes\n');
      expect(res.newState.staging['notes.txt']).toBe('fresh notes\n');
      // Preserves untracked & ignored files
      expect(res.newState.working['.env']).toBe(initial.working['.env']);
      expect(res.events).toEqual([
        {
          type: 'COMMITS_SYNCED',
          direction: 'fetch',
          branch: 'main',
          commitIds: ['r222222'],
        },
        {
          type: 'MERGE_COMPLETED',
          source: 'origin/main',
          target: 'main',
          strategy: 'ff',
          commitId: 'r222222',
        },
      ]);
    });

    it('creates a 3-way merge commit when diverged cleanly', () => {
      let state = createInitialState();
      state = addLocalCommit(state, 'l111111', 'Local file', { 'local.txt': 'local\n' });
      state = addRemoteCommit(state, 'r111111', 'Remote file', { 'remote.txt': 'remote\n' });

      const res = runPull(state, [], 'git pull');

      expect(res.ok).toBe(true);
      expect(res.events[0]).toMatchObject({
        type: 'COMMITS_SYNCED',
        direction: 'fetch',
        branch: 'main',
        commitIds: ['r111111'],
      });
      expect(res.events[1]).toMatchObject({
        type: 'MERGE_COMPLETED',
        source: 'origin/main',
        target: 'main',
        strategy: 'three-way',
      });
      const mergeTip = res.newState.branches.main;
      expect(res.newState.commits[mergeTip].parentIds).toEqual(['l111111', 'r111111']);
      expect(res.newState.working['local.txt']).toBe('local\n');
      expect(res.newState.working['remote.txt']).toBe('remote\n');
    });

    it('emits MERGE_CONFLICT and writes conflict markers when both sides edit the same file', () => {
      let state = createInitialState();
      state = addLocalCommit(state, 'lconfl1', 'Local README', { 'README.md': 'LOCAL VERSION\n' });
      state = addRemoteCommit(state, 'rconfl1', 'Remote README', { 'README.md': 'REMOTE VERSION\n' });

      const res = runPull(state, ['origin', 'main'], 'git pull origin main');

      expect(res.ok).toBe(true);
      expect(res.events.map((e) => e.type)).toEqual(['COMMITS_SYNCED', 'MERGE_CONFLICT']);
      expect(res.newState.working['README.md']).toContain('<<<<<<< HEAD');
      expect(res.newState.working['README.md']).toContain('LOCAL VERSION');
      expect(res.newState.working['README.md']).toContain('REMOTE VERSION');
      expect(res.newState.working['README.md']).toContain('>>>>>>> origin/main');
      expect(res.newState.mergeInProgress?.conflictedFiles).toEqual(['README.md']);
      // Conflicted file is NOT staged
      expect(res.newState.staging['README.md']).toBeUndefined();
    });
  });

  describe('git push', () => {
    it('pushes commits fast-forward on a branch with upstream', () => {
      const state = addLocalCommit(createInitialState(), 'lpush01', 'Add page', {
        'index.html': '<h1>Shipped!</h1>\n',
      });

      const res = runPush(state, [], 'git push');

      expect(res.ok).toBe(true);
      expect(res.newState.remote.branches.main).toBe('lpush01');
      expect(res.newState.remote.commits['lpush01']).toBeDefined();
      expect(res.newState.remoteTracking?.['origin/main']).toBe('lpush01');
      expect(state.remote.branches.main).toBe('c1a2b3d');
      expect(res.events).toEqual([
        {
          type: 'COMMITS_SYNCED',
          direction: 'push',
          branch: 'main',
          commitIds: ['lpush01'],
        },
      ]);
    });

    it('requires upstream for bare git push and sets it with -u', () => {
      const initial = createInitialState();
      const onFeature: GitState = {
        ...initial,
        headBranch: 'feat-nav',
        branches: { ...initial.branches, 'feat-nav': 'c1a2b3d' },
      };
      const committed = addLocalCommit(
        onFeature,
        'lfeat01',
        'Add nav',
        { 'nav.html': '<nav />\n' },
        'feat-nav',
      );

      const noUpstream = runPush(committed, [], 'git push');
      expect(noUpstream.ok).toBe(false);
      expect(noUpstream.newState).toBe(committed);
      if (!noUpstream.ok) {
        expect(noUpstream.error.hint).toContain('git push -u origin feat-nav');
      }

      const withU = runPush(
        committed,
        ['-u', 'origin', 'feat-nav'],
        'git push -u origin feat-nav',
      );
      expect(withU.ok).toBe(true);
      expect(withU.newState.remote.branches['feat-nav']).toBe('lfeat01');
      expect(withU.newState.upstreams?.['feat-nav']).toBe('origin/feat-nav');
      expect(withU.newState.remoteTracking?.['origin/feat-nav']).toBe('lfeat01');
      expect(withU.events).toEqual([
        {
          type: 'COMMITS_SYNCED',
          direction: 'push',
          branch: 'feat-nav',
          commitIds: ['lfeat01'],
        },
      ]);
    });

    it('rejects non-fast-forward push with rejected event and leaves remote unchanged', () => {
      let state = createInitialState();
      state = addLocalCommit(state, 'llocal9', 'Local edit', { 'a.txt': 'local' });
      state = addRemoteCommit(state, 'rremot9', 'Remote edit', { 'b.txt': 'remote' });

      const res = runPush(state, ['origin', 'main'], 'git push origin main');

      expect(res.ok).toBe(false);
      expect(res.newState).toBe(state);
      expect(res.newState.remote.branches.main).toBe('rremot9');
      expect(res.newState.remote.commits['llocal9']).toBeUndefined();
      expect(res.events[0]).toEqual({
        type: 'COMMITS_SYNCED',
        direction: 'push',
        branch: 'main',
        commitIds: ['llocal9'],
        rejected: true,
      });
      expect(res.events[1]?.type).toBe('ERROR');
      if (!res.ok) {
        expect(res.error.message).toContain('Pull first!');
      }
    });
  });

  describe('gh simulated GitHub actions', () => {
    function setupFeatureBranchOnRemote(): GitState {
      const initial = createInitialState();
      const onFeature: GitState = {
        ...initial,
        headBranch: 'feat-ui',
        branches: { ...initial.branches, 'feat-ui': 'c1a2b3d' },
      };
      const c1 = addLocalCommit(onFeature, 'feat001', 'Add button', { 'btn.css': '.btn{}\n' }, 'feat-ui');
      const c2 = addLocalCommit(c1, 'feat002', 'Style button', { 'btn.css': '.btn{color:red}\n' }, 'feat-ui');
      const pushed = runPush(c2, ['-u', 'origin', 'feat-ui'], 'git push -u origin feat-ui');
      expect(pushed.ok).toBe(true);
      return pushed.newState;
    }

    it('creates a remote repository with gh repo create', () => {
      const initial = createInitialState();
      const res = runGh(initial, ['repo', 'create', 'my-crew-app'], 'gh repo create my-crew-app');

      expect(res.ok).toBe(true);
      expect(res.newState.remote.url).toBe('https://github.com/git-crew/my-crew-app.git');
      expect(initial.remote.url).toBe('https://github.com/git-crew/playground.git');
      expect(res.events).toEqual([
        { type: 'PR_UPDATED', id: 0, action: 'repo-create', title: 'my-crew-app' },
      ]);
    });

    it('opens, reviews, and validates PR creation errors', () => {
      const initial = createInitialState();

      // Same source & target error
      const selfPr = runGh(initial, ['pr', 'create', '--title', 'Oops'], 'gh pr create --title "Oops"');
      expect(selfPr.ok).toBe(false);
      expect(selfPr.newState).toBe(initial);

      // Unpushed branch error
      const unpushed: GitState = {
        ...initial,
        headBranch: 'unpushed',
        branches: { ...initial.branches, unpushed: 'c1a2b3d' },
      };
      const unpushedRes = runGh(unpushed, ['pr', 'create', '--title', 'Nope'], 'gh pr create --title "Nope"');
      expect(unpushedRes.ok).toBe(false);
      expect(unpushedRes.newState).toBe(unpushed);

      // Valid PR flow
      const ready = setupFeatureBranchOnRemote();
      const opened = runGh(ready, ['pr', 'create', '--title', 'Add button'], 'gh pr create --title "Add button"');
      expect(opened.ok).toBe(true);
      expect(opened.newState.remote.prs).toHaveLength(1);
      expect(opened.events).toEqual([
        { type: 'PR_UPDATED', id: 1, action: 'open', title: 'Add button' },
      ]);

      const commented = runGh(
        opened.newState,
        ['pr', 'review', '1', '--comment', 'Nice start!'],
        'gh pr review 1 --comment "Nice start!"',
      );
      expect(commented.ok).toBe(true);
      expect(commented.newState.remote.prs?.[0].status).toBe('open');
      expect(commented.events).toEqual([
        { type: 'PR_UPDATED', id: 1, action: 'review', title: 'Add button', verdict: 'comment' },
      ]);

      const requested = runGh(
        commented.newState,
        ['pr', 'review', '1', '--request-changes'],
        'gh pr review 1 --request-changes',
      );
      expect(requested.ok).toBe(true);
      expect(requested.newState.remote.prs?.[0].status).toBe('changes-requested');

      const approved = runGh(
        requested.newState,
        ['pr', 'review', '1', '--approve'],
        'gh pr review 1 --approve',
      );
      expect(approved.ok).toBe(true);
      expect(approved.newState.remote.prs?.[0].status).toBe('approved');
      expect(approved.newState.remote.prs?.[0].reviews).toHaveLength(3);
      expect(opened.newState.remote.prs?.[0].reviews).toHaveLength(0);
    });

    it('merges a PR with merge-commit, squash, and rebase strategies', () => {
      const ready = setupFeatureBranchOnRemote();
      const opened = runGh(ready, ['pr', 'create', '--title', 'Add button'], 'gh pr create --title "Add button"');
      expect(opened.ok).toBe(true);

      // 1. Merge commit
      const merged = runGh(opened.newState, ['pr', 'merge', '1', '--merge'], 'gh pr merge 1 --merge');
      expect(merged.ok).toBe(true);
      expect(merged.newState.remote.prs?.[0].status).toBe('merged');
      const mergeTip = merged.newState.remote.branches.main;
      expect(merged.newState.remote.commits[mergeTip].parentIds).toEqual(['c1a2b3d', 'feat002']);
      expect(merged.events).toEqual([
        { type: 'PR_UPDATED', id: 1, action: 'merge', title: 'Add button', strategy: 'merge-commit' },
      ]);

      // Already merged error
      const twice = runGh(merged.newState, ['pr', 'merge', '1'], 'gh pr merge 1');
      expect(twice.ok).toBe(false);
      expect(twice.newState).toBe(merged.newState);

      // 2. Squash
      const squashed = runGh(opened.newState, ['pr', 'merge', '1', '--squash'], 'gh pr merge 1 --squash');
      expect(squashed.ok).toBe(true);
      const squashTip = squashed.newState.remote.branches.main;
      expect(squashed.newState.remote.commits[squashTip].parentIds).toEqual(['c1a2b3d']);
      expect(squashed.newState.remote.commits[squashTip].snapshot['btn.css']).toBe('.btn{color:red}\n');
      expect(squashed.events).toEqual([
        { type: 'PR_UPDATED', id: 1, action: 'merge', title: 'Add button', strategy: 'squash' },
      ]);

      // 3. Rebase
      const rebased = runGh(opened.newState, ['pr', 'merge', '1', '--rebase'], 'gh pr merge 1 --rebase');
      expect(rebased.ok).toBe(true);
      const rebaseTip = rebased.newState.remote.branches.main;
      expect(rebaseTip).not.toBe('feat002');
      const firstParent = rebased.newState.remote.commits[rebaseTip].parentIds[0];
      expect(rebased.newState.remote.commits[firstParent].parentIds).toEqual(['c1a2b3d']);
      expect(rebased.events).toEqual([
        { type: 'PR_UPDATED', id: 1, action: 'merge', title: 'Add button', strategy: 'rebase' },
      ]);
    });

    it('blocks merging a conflicted PR until resolved with gh pr resolve', () => {
      let state = setupFeatureBranchOnRemote();
      // Edit btn.css on remote main to trigger conflict with feat-ui
      state = addRemoteCommit(state, 'mainc01', 'Competing btn.css', { 'btn.css': '.btn{color:blue}\n' }, 'main');

      const opened = runGh(state, ['pr', 'create', '--title', 'Button colors'], 'gh pr create --title "Button colors"');
      expect(opened.ok).toBe(true);
      expect(opened.newState.remote.prs?.[0].hasConflict).toBe(true);

      const blocked = runGh(opened.newState, ['pr', 'merge', '1'], 'gh pr merge 1');
      expect(blocked.ok).toBe(false);
      expect(blocked.newState).toBe(opened.newState);

      const resolved = runGh(opened.newState, ['pr', 'resolve', '1'], 'gh pr resolve 1');
      expect(resolved.ok).toBe(true);
      expect(resolved.newState.remote.prs?.[0].hasConflict).toBe(false);
      expect(resolved.events).toEqual([
        { type: 'PR_UPDATED', id: 1, action: 'resolve-conflict', title: 'Button colors' },
      ]);

      const merged = runGh(resolved.newState, ['pr', 'merge', '1'], 'gh pr merge 1');
      expect(merged.ok).toBe(true);
      expect(merged.newState.remote.prs?.[0].status).toBe('merged');
    });
  });
});
