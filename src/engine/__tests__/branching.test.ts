import { describe, expect, it } from 'vitest';
import {
  findCommonAncestor,
  runBranch,
  runMerge,
  runSwitch,
} from '../commands/branching';
import { createInitialState } from '../initialState';
import { validateRoomMessage } from '../sanitize';
import { getFileStatus } from '../status';
import type { Commit, GitState } from '../types';

function makeCleanState(snapshot: Record<string, string> = { 'README.md': '# GitSee\n' }): GitState {
  const base = createInitialState();
  const rootCommit: Commit = {
    id: 'c100001',
    message: 'Initial commit',
    parentIds: [],
    snapshot: { ...snapshot },
    author: 'gitsee-host',
  };

  return {
    ...base,
    working: {
      ...snapshot,
      '.env': 'SECRET_KEY=keep-me-private\n',
      'notes.txt': 'untracked scratch\n',
    },
    staging: { ...snapshot },
    ignored: ['.env'],
    commits: {
      [rootCommit.id]: rootCommit,
    },
    branches: {
      main: rootCommit.id,
    },
    headBranch: 'main',
    mergeInProgress: null,
  };
}

function addCommitToBranch(
  state: GitState,
  branch: string,
  id: string,
  message: string,
  snapshot: Record<string, string>,
): GitState {
  const parentId = state.branches[branch];
  const commit: Commit = {
    id,
    message,
    parentIds: parentId ? [parentId] : [],
    snapshot: { ...snapshot },
    author: 'gitsee-player',
  };
  const nextCommits = { ...state.commits, [id]: commit };
  const nextBranches = { ...state.branches, [branch]: id };

  if (state.headBranch === branch) {
    return {
      ...state,
      commits: nextCommits,
      branches: nextBranches,
      working: {
        ...snapshot,
        '.env': state.working['.env'],
        'notes.txt': state.working['notes.txt'],
      },
      staging: { ...snapshot },
    };
  }

  return {
    ...state,
    commits: nextCommits,
    branches: nextBranches,
  };
}

describe('branching & merging engine', () => {
  describe('git branch', () => {
    it('lists branches read-only and emits ZONE_SCANNED on local', () => {
      const state = makeCleanState();
      const withFeature = runBranch(state, ['feature'], 'git branch feature').newState;
      const result = runBranch(withFeature, [], 'git branch');

      expect(result.ok).toBe(true);
      expect(result.newState).toBe(withFeature);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'status',
          zones: ['local'],
          commitIds: ['c100001', 'c100001'],
        },
      ]);
      expect(result.explanation).toContain('* main');
      expect(result.explanation).toContain('feature');
    });

    it('creates a branch at HEAD without switching and preserves immutability', () => {
      const state = makeCleanState();
      const result = runBranch(state, ['feature'], 'git branch feature');

      expect(result.ok).toBe(true);
      expect(result.newState.branches.feature).toBe('c100001');
      expect(result.newState.headBranch).toBe('main');
      expect(state.branches.feature).toBeUndefined();
      expect(result.events).toEqual([
        { type: 'BRANCH_CREATED', name: 'feature', commitId: 'c100001' },
      ]);
      expect(result.explanation).toContain('HEAD stayed on "main"');
    });

    it('returns friendly errors for duplicate, invalid, and multi-arg branch names', () => {
      const state = makeCleanState();

      const dup = runBranch(state, ['main'], 'git branch main');
      expect(dup.ok).toBe(false);
      expect(dup.newState).toBe(state);
      if (!dup.ok) expect(dup.error.message).toContain('already exists');

      const invalidCases = ['-bad', 'has space', 'a..b', 'bad.lock', '/leading', 'trailing/'];
      for (const name of invalidCases) {
        const res = runBranch(state, [name], `git branch ${name}`);
        expect(res.ok).toBe(false);
        expect(res.newState).toBe(state);
        expect(res.events[0]?.type).toBe('ERROR');
      }

      const extra = runBranch(state, ['one', 'two'], 'git branch one two');
      expect(extra.ok).toBe(false);
      expect(extra.newState).toBe(state);
    });
  });

  describe('git switch', () => {
    it('switches to an existing branch, updates tracked files, and keeps untracked/ignored files', () => {
      let state = makeCleanState({ 'README.md': 'v1\n', 'old.txt': 'only on main\n' });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      state = addCommitToBranch(state, 'feature', 'c200002', 'Feature work', {
        'README.md': 'v2 from feature\n',
        'feature.js': 'export const hi = true;\n',
      });

      const result = runSwitch(state, ['feature'], 'git switch feature');

      expect(result.ok).toBe(true);
      expect(result.newState.headBranch).toBe('feature');
      expect(result.newState.working['README.md']).toBe('v2 from feature\n');
      expect(result.newState.working['feature.js']).toBe('export const hi = true;\n');
      expect(result.newState.working['old.txt']).toBeUndefined();
      expect(result.newState.staging['README.md']).toBe('v2 from feature\n');
      expect(result.newState.staging['feature.js']).toBe('export const hi = true;\n');
      expect(result.newState.staging['old.txt']).toBeUndefined();
      // Untracked and ignored stay safe
      expect(result.newState.working['notes.txt']).toBe('untracked scratch\n');
      expect(result.newState.working['.env']).toBe('SECRET_KEY=keep-me-private\n');
      expect(result.events).toEqual([
        { type: 'HEAD_MOVED', fromBranch: 'main', toBranch: 'feature', commitId: 'c200002' },
      ]);
      // Immutability check
      expect(state.headBranch).toBe('main');
      expect(state.working['README.md']).toBe('v1\n');
    });

    it('creates and switches with git switch -c, emitting BRANCH_CREATED then HEAD_MOVED', () => {
      const state = makeCleanState();
      const result = runSwitch(state, ['-c', 'login'], 'git switch -c login');

      expect(result.ok).toBe(true);
      expect(result.newState.headBranch).toBe('login');
      expect(result.newState.branches.login).toBe('c100001');
      expect(state.branches.login).toBeUndefined();
      expect(result.events).toEqual([
        { type: 'BRANCH_CREATED', name: 'login', commitId: 'c100001' },
        { type: 'HEAD_MOVED', fromBranch: 'main', toBranch: 'login', commitId: 'c100001' },
      ]);
    });

    it('blocks switching when tracked dirty edits would be overwritten', () => {
      let state = makeCleanState({ 'README.md': 'v1\n' });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      state = addCommitToBranch(state, 'feature', 'c200002', 'Feature README', {
        'README.md': 'v2\n',
      });
      // Dirty tracked file in working
      const dirty: GitState = {
        ...state,
        working: {
          ...state.working,
          'README.md': 'unsaved local edit\n',
        },
      };

      const result = runSwitch(dirty, ['feature'], 'git switch feature');

      expect(result.ok).toBe(false);
      expect(result.newState).toBe(dirty);
      expect(result.events[0]?.type).toBe('ERROR');
      if (!result.ok) {
        expect(result.error.message).toContain('README.md');
        expect(result.error.hint).toContain('stash');
      }
    });

    it('returns friendly error if an untracked file collides with target branch', () => {
      let state = makeCleanState({ 'README.md': 'v1\n' });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      state = addCommitToBranch(state, 'feature', 'c200002', 'Add notes', {
        'README.md': 'v1\n',
        'notes.txt': 'tracked on feature\n',
      });

      const result = runSwitch(state, ['feature'], 'git switch feature');
      expect(result.ok).toBe(false);
      expect(result.newState).toBe(state);
      if (!result.ok) {
        expect(result.error.message).toContain('notes.txt');
      }
    });

    it('allows switching to a branch at the same commit while carrying dirty edits', () => {
      const state = createInitialState(); // README.md is dirty
      const branched = runBranch(state, ['wip'], 'git branch wip').newState;
      const switched = runSwitch(branched, ['wip'], 'git switch wip');

      expect(switched.ok).toBe(true);
      expect(switched.newState.headBranch).toBe('wip');
      expect(switched.newState.working['README.md']).toBe(state.working['README.md']);
    });

    it('returns friendly errors for unknown branch, missing -c name, and duplicate -c name', () => {
      const state = makeCleanState();

      const unknown = runSwitch(state, ['missing'], 'git switch missing');
      expect(unknown.ok).toBe(false);
      expect(unknown.newState).toBe(state);
      if (!unknown.ok) expect(unknown.error.hint).toContain('git switch -c missing');

      const missingName = runSwitch(state, ['-c'], 'git switch -c');
      expect(missingName.ok).toBe(false);
      expect(missingName.newState).toBe(state);

      const dup = runSwitch(state, ['-c', 'main'], 'git switch -c main');
      expect(dup.ok).toBe(false);
      expect(dup.newState).toBe(state);
      if (!dup.ok) expect(dup.error.message).toContain('already exists');

      const empty = runSwitch(state, [], 'git switch');
      expect(empty.ok).toBe(false);
      expect(empty.newState).toBe(state);
    });
  });

  describe('git merge', () => {
    it('finds common ancestors via pure BFS', () => {
      const commits: Record<string, Commit> = {
        c0: { id: 'c0', message: 'root', parentIds: [], snapshot: {}, author: 'a' },
        c1: { id: 'c1', message: 'm1', parentIds: ['c0'], snapshot: {}, author: 'a' },
        c2: { id: 'c2', message: 'f1', parentIds: ['c0'], snapshot: {}, author: 'a' },
        c3: { id: 'c3', message: 'm2', parentIds: ['c1'], snapshot: {}, author: 'a' },
        c4: { id: 'c4', message: 'merge', parentIds: ['c3', 'c2'], snapshot: {}, author: 'a' },
      };

      expect(findCommonAncestor(commits, 'c3', 'c2')).toBe('c0');
      expect(findCommonAncestor(commits, 'c4', 'c2')).toBe('c2');
      expect(findCommonAncestor(commits, 'c1', 'c1')).toBe('c1');
    });

    it('reports already up to date when source is an ancestor of target', () => {
      let state = makeCleanState({ 'README.md': 'v1\n' });
      state = runBranch(state, ['old'], 'git branch old').newState;
      state = addCommitToBranch(state, 'main', 'c200002', 'Advance main', {
        'README.md': 'v2\n',
      });

      const result = runMerge(state, ['old'], 'git merge old');
      expect(result.ok).toBe(true);
      expect(result.newState).toBe(state);
      expect(result.events).toEqual([]);
      expect(result.explanation).toContain('Already up to date');
    });

    it('performs a fast-forward merge without creating a new commit', () => {
      let state = makeCleanState({ 'README.md': 'v1\n' });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      state = addCommitToBranch(state, 'feature', 'c200002', 'Feat 1', {
        'README.md': 'v2\n',
        'app.js': 'console.log("hi");\n',
      });

      const result = runMerge(state, ['feature'], 'git merge feature');

      expect(result.ok).toBe(true);
      expect(result.newState.branches.main).toBe('c200002');
      expect(Object.keys(result.newState.commits)).toEqual(Object.keys(state.commits));
      expect(result.newState.working['README.md']).toBe('v2\n');
      expect(result.newState.working['app.js']).toBe('console.log("hi");\n');
      expect(result.newState.staging['app.js']).toBe('console.log("hi");\n');
      expect(result.newState.working['notes.txt']).toBe('untracked scratch\n');
      expect(result.newState.working['.env']).toBe('SECRET_KEY=keep-me-private\n');
      expect(result.events).toEqual([
        {
          type: 'MERGE_COMPLETED',
          source: 'feature',
          target: 'main',
          strategy: 'ff',
          commitId: 'c200002',
        },
      ]);
      // Original state unmutated
      expect(state.branches.main).toBe('c100001');
    });

    it('performs a clean deterministic 3-way merge commit with 2 parents', () => {
      let state = makeCleanState({
        'README.md': 'line 1\nline 2\nline 3\n',
      });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      // Diverge main and feature with non-overlapping edits + distinct files
      state = addCommitToBranch(state, 'main', 'c200002', 'Main edits', {
        'README.md': 'line 1 (main)\nline 2\nline 3\n',
        'main.txt': 'from main\n',
      });
      state = addCommitToBranch(state, 'feature', 'c300003', 'Feature edits', {
        'README.md': 'line 1\nline 2\nline 3 (feature)\n',
        'feature.txt': 'from feature\n',
      });

      const result1 = runMerge(state, ['feature'], 'git merge feature');
      const result2 = runMerge(state, ['feature'], 'git merge feature');

      expect(result1.ok).toBe(true);
      expect(result1.newState.mergeInProgress).toBeNull();
      const mergeId = result1.newState.branches.main;
      expect(mergeId).toBe(result2.newState.branches.main); // deterministic!
      expect(mergeId).not.toBe('c200002');
      expect(mergeId).not.toBe('c300003');

      const mergeCommit = result1.newState.commits[mergeId];
      expect(mergeCommit.parentIds).toEqual(['c200002', 'c300003']);
      expect(mergeCommit.snapshot['README.md']).toBe('line 1 (main)\nline 2\nline 3 (feature)\n');
      expect(mergeCommit.snapshot['main.txt']).toBe('from main\n');
      expect(mergeCommit.snapshot['feature.txt']).toBe('from feature\n');
      expect(result1.newState.working['main.txt']).toBe('from main\n');
      expect(result1.newState.working['feature.txt']).toBe('from feature\n');
      expect(result1.events).toEqual([
        {
          type: 'MERGE_COMPLETED',
          source: 'feature',
          target: 'main',
          strategy: 'three-way',
          commitId: mergeId,
        },
      ]);
      // Immutability check
      expect(state.commits[mergeId]).toBeUndefined();
      expect(state.branches.main).toBe('c200002');
    });

    it('detects competing line edits, writes conflict markers, and sets mergeInProgress', () => {
      let state = makeCleanState({
        'README.md': 'title\nhello world\nfooter\n',
        'clean.txt': 'same\n',
      });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      state = addCommitToBranch(state, 'main', 'c200002', 'Main greeting', {
        'README.md': 'title\nhello main\nfooter\n',
        'clean.txt': 'same\n',
      });
      state = addCommitToBranch(state, 'feature', 'c300003', 'Feature greeting', {
        'README.md': 'title\nhello feature\nfooter\n',
        'clean.txt': 'updated cleanly\n',
      });

      const result = runMerge(state, ['feature'], 'git merge feature');

      expect(result.ok).toBe(true);
      expect(result.events).toEqual([
        {
          type: 'MERGE_CONFLICT',
          source: 'feature',
          target: 'main',
          files: ['README.md'],
        },
      ]);
      expect(result.newState.mergeInProgress).toEqual({
        sourceBranch: 'feature',
        targetBranch: 'main',
        sourceCommitId: 'c300003',
        conflictedFiles: ['README.md'],
      });
      expect(result.newState.working['README.md']).toBe(
        [
          'title',
          '<<<<<<< HEAD',
          'hello main',
          '=======',
          'hello feature',
          '>>>>>>> feature',
          'footer',
          '',
        ].join('\n'),
      );
      expect(result.newState.working['clean.txt']).toBe('updated cleanly\n');
      expect(result.newState.staging['clean.txt']).toBe('updated cleanly\n');
      expect(getFileStatus(result.newState, 'README.md')).toBe('conflicted');
      // Immutability
      expect(state.mergeInProgress).toBeNull();
      expect(state.working['README.md']).toBe('title\nhello main\nfooter\n');
    });

    it('detects delete-vs-modify conflicts with markers', () => {
      let state = makeCleanState({ 'shared.txt': 'original\n' });
      state = runBranch(state, ['feature'], 'git branch feature').newState;
      state = addCommitToBranch(state, 'main', 'c200002', 'Delete shared', {});
      state = addCommitToBranch(state, 'feature', 'c300003', 'Edit shared', {
        'shared.txt': 'edited on feature\n',
      });

      const result = runMerge(state, ['feature'], 'git merge feature');
      expect(result.ok).toBe(true);
      expect(result.events).toEqual([
        {
          type: 'MERGE_CONFLICT',
          source: 'feature',
          target: 'main',
          files: ['shared.txt'],
        },
      ]);
      expect(result.newState.working['shared.txt']).toContain('<<<<<<< HEAD');
      expect(result.newState.working['shared.txt']).toContain('edited on feature');
      expect(result.newState.working['shared.txt']).toContain('>>>>>>> feature');
    });

    it('returns friendly errors for unknown branch, self merge, dirty tree, and active merge', () => {
      const state = makeCleanState();

      const missing = runMerge(state, [], 'git merge');
      expect(missing.ok).toBe(false);
      expect(missing.newState).toBe(state);

      const unknown = runMerge(state, ['ghost'], 'git merge ghost');
      expect(unknown.ok).toBe(false);
      expect(unknown.newState).toBe(state);
      if (!unknown.ok) expect(unknown.error.message).toContain('ghost');

      const self = runMerge(state, ['main'], 'git merge main');
      expect(self.ok).toBe(false);
      expect(self.newState).toBe(state);
      if (!self.ok) expect(self.error.message).toContain('itself');

      const dirty = createInitialState();
      const dirtyWithBranch = runBranch(dirty, ['feature'], 'git branch feature').newState;
      const dirtyRes = runMerge(dirtyWithBranch, ['feature'], 'git merge feature');
      expect(dirtyRes.ok).toBe(false);
      expect(dirtyRes.newState).toBe(dirtyWithBranch);
      if (!dirtyRes.ok) expect(dirtyRes.error.hint).toContain('stash');

      const activeMerge: GitState = {
        ...runBranch(state, ['feature'], 'git branch feature').newState,
        mergeInProgress: {
          sourceBranch: 'feature',
          targetBranch: 'main',
          sourceCommitId: 'c100001',
          conflictedFiles: ['README.md'],
        },
      };
      const activeRes = runMerge(activeMerge, ['feature'], 'git merge feature');
      expect(activeRes.ok).toBe(false);
      expect(activeRes.newState).toBe(activeMerge);
      if (!activeRes.ok) expect(activeRes.error.message).toContain('already in progress');
    });
  });

  describe('forbidden prototype branch names and sync impact', () => {
    it('shows that forbidden branch keys cause validateRoomMessage COMMAND_SYNC to drop the sync', () => {
      const base = createInitialState();
      const tipId = base.branches.main;

      for (const badBranch of ['__proto__', 'constructor', 'prototype']) {
        const remote = {
          ...base.remote,
          branches: Object.defineProperty({ ...base.remote.branches }, badBranch, {
            value: tipId,
            enumerable: true,
            configurable: true,
          }),
        };
        const synced = validateRoomMessage({
          type: 'COMMAND_SYNC',
          roomCode: 'AB12CD',
          player: {
            id: 'p1',
            name: 'Sam',
            color: '#2563eb',
            branch: 'main',
            lastSeenAt: 1000,
          },
          remote,
          entry: {
            id: 'e1',
            playerId: 'p1',
            playerName: 'Sam',
            color: '#2563eb',
            command: `git push -u origin ${badBranch}`,
            summary: `Sam pushed ${badBranch}`,
            kind: 'command',
            timestamp: 1000,
          },
        });
        expect(synced).toBeNull();
      }
    });

    it('rejects __proto__, constructor, prototype (and path segments) in git branch and git switch -c', () => {
      const state = makeCleanState();
      const forbidden = [
        '__proto__',
        'constructor',
        'prototype',
        'feat/__proto__',
        'feat/constructor',
        'feat/prototype',
      ];

      for (const name of forbidden) {
        const branchRes = runBranch(state, [name], `git branch ${name}`);
        expect(branchRes.ok).toBe(false);
        expect(branchRes.newState).toBe(state);

        const switchRes = runSwitch(state, ['-c', name], `git switch -c ${name}`);
        expect(switchRes.ok).toBe(false);
        expect(switchRes.newState).toBe(state);
      }
    });
  });
});
