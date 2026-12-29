import { describe, expect, it } from 'vitest';
import { runAdd } from '../commands/add';
import {
  runCommit,
  runConfig,
  runDiff,
  runInit,
  runLog,
  runStatus,
} from '../commands/basics';
import { createInitialState } from '../initialState';
import type { GitState } from '../types';

function makeUninitializedState(): GitState {
  const base = createInitialState();
  return {
    ...base,
    initialized: false,
  };
}

describe('basics commands engine', () => {
  describe('git init', () => {
    it('initializes an uninitialized repository and emits ZONE_SCANNED on local', () => {
      const state = makeUninitializedState();
      const result = runInit(state, [], 'git init');

      expect(result.ok).toBe(true);
      expect(result.newState.initialized).toBe(true);
      expect(state.initialized).toBe(false);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'init',
          zones: ['local'],
        },
      ]);
      expect(result.explanation).toContain('Local Repo');
    });

    it('returns a friendly error if already initialized', () => {
      const state = createInitialState();
      const result = runInit(state, [], 'git init');

      expect(result.ok).toBe(false);
      expect(result.newState).toBe(state);
      expect(result.events[0]?.type).toBe('ERROR');
      if (!result.ok) {
        expect(result.error.message).toContain('already');
        expect(result.error.hint).toContain('git status');
      }
    });
  });

  describe('git config', () => {
    it('updates user.name without mutating original state', () => {
      const state = createInitialState();
      const result = runConfig(state, ['user.name', 'Ada Lovelace'], 'git config user.name "Ada Lovelace"');

      expect(result.ok).toBe(true);
      expect(result.newState.config?.userName).toBe('Ada Lovelace');
      expect(result.newState.config?.userEmail).toBe(state.config?.userEmail);
      expect(state.config?.userName).toBe('Crew Player');
      expect(result.events).toEqual([
        {
          type: 'CONFIG_UPDATED',
          key: 'user.name',
          value: 'Ada Lovelace',
        },
      ]);
      expect(result.explanation).toContain('user.name = Ada Lovelace');
    });

    it('supports --global and updates user.email', () => {
      const state = createInitialState();
      const result = runConfig(
        state,
        ['--global', 'user.email', 'ada@gitcrew.dev'],
        'git config --global user.email ada@gitcrew.dev',
      );

      expect(result.ok).toBe(true);
      expect(result.newState.config?.userEmail).toBe('ada@gitcrew.dev');
      expect(result.events).toEqual([
        {
          type: 'CONFIG_UPDATED',
          key: 'user.email',
          value: 'ada@gitcrew.dev',
        },
      ]);
      expect(result.explanation).toContain('global');
    });

    it('returns friendly errors for missing key, missing value, or unsupported key', () => {
      const state = createInitialState();

      const missingKey = runConfig(state, [], 'git config');
      expect(missingKey.ok).toBe(false);
      expect(missingKey.newState).toBe(state);
      expect(missingKey.events[0]?.type).toBe('ERROR');

      const missingValue = runConfig(state, ['user.name'], 'git config user.name');
      expect(missingValue.ok).toBe(false);
      expect(missingValue.newState).toBe(state);

      const blankValue = runConfig(state, ['user.email', '   '], 'git config user.email "   "');
      expect(blankValue.ok).toBe(false);
      expect(blankValue.newState).toBe(state);

      const unsupported = runConfig(state, ['core.editor', 'vim'], 'git config core.editor vim');
      expect(unsupported.ok).toBe(false);
      expect(unsupported.newState).toBe(state);
      if (!unsupported.ok) {
        expect(unsupported.error.message).toContain('core.editor');
      }
    });
  });

  describe('git status', () => {
    it('scans working, staging, and local read-only with accurate counts', () => {
      const state = createInitialState();
      const result = runStatus(state, [], 'git status');

      expect(result.ok).toBe(true);
      expect(result.newState).toBe(state);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'status',
          zones: ['working', 'staging', 'local'],
          files: ['README.md', 'index.html', 'styles.css'],
        },
      ]);
      expect(result.explanation).toContain('0 staged');
      expect(result.explanation).toContain('1 modified');
      expect(result.explanation).toContain('2 untracked');
    });

    it('counts staged-modified files in both staged and modified counts', () => {
      const state = createInitialState();
      const added = runAdd(state, ['index.html'], 'git add index.html');
      const edited: GitState = {
        ...added.newState,
        working: {
          ...added.newState.working,
          'index.html': '<h1>Edited after staging</h1>\n',
        },
      };

      const result = runStatus(edited, [], 'git status');
      expect(result.ok).toBe(true);
      expect(result.explanation).toContain('1 staged');
      expect(result.explanation).toContain('2 modified');
      expect(result.explanation).toContain('1 untracked');
    });

    it('reports a clean working tree after staging and committing all tracked edits', () => {
      const state = createInitialState();
      const added = runAdd(state, ['.'], 'git add .');
      const committed = runCommit(added.newState, ['-m', 'Everything'], 'git commit -m "Everything"');
      const status = runStatus(committed.newState, [], 'git status');

      expect(status.ok).toBe(true);
      expect(status.explanation).toContain('clean');
      expect(status.explanation).toContain('0 staged, 0 modified, 0 untracked');
    });
  });

  describe('git diff', () => {
    it('compares unstaged edits between Working Folder and Staging Area read-only', () => {
      const state = createInitialState();
      const result = runDiff(state, [], 'git diff');

      expect(result.ok).toBe(true);
      expect(result.newState).toBe(state);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'diff',
          zones: ['working', 'staging'],
          files: ['README.md'],
        },
      ]);
      expect(result.explanation).toContain('unstaged');
      expect(result.explanation).toContain('Working Folder');
      expect(result.explanation).toContain('Staging Area');
      expect(result.explanation).toContain('README.md');
    });

    it('reports no unstaged differences once edits are staged', () => {
      const state = createInitialState();
      const added = runAdd(state, ['README.md'], 'git add README.md');
      const result = runDiff(added.newState, [], 'git diff');

      expect(result.ok).toBe(true);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'diff',
          zones: ['working', 'staging'],
          files: [],
        },
      ]);
      expect(result.explanation).toContain('no unstaged differences');
    });
  });

  describe('git commit', () => {
    it('creates a commit from staged changes without mutating input state', () => {
      const state = createInitialState();
      const added = runAdd(state, ['index.html'], 'git add index.html');
      const result = runCommit(added.newState, ['-m', 'Add homepage'], 'git commit -m "Add homepage"');

      expect(result.ok).toBe(true);
      const newHeadId = result.newState.branches.main;
      expect(newHeadId).not.toBe(state.branches.main);
      expect(added.newState.branches.main).toBe(state.branches.main);

      const created = result.newState.commits[newHeadId];
      expect(created.message).toBe('Add homepage');
      expect(created.parentIds).toEqual([state.branches.main]);
      expect(created.snapshot['index.html']).toBe(state.working['index.html']);
      expect(created.author).toBe('Crew Player');

      expect(result.events).toEqual([
        {
          type: 'COMMIT_CREATED',
          commitId: newHeadId,
          message: 'Add homepage',
          branch: 'main',
          parentIds: [state.branches.main],
          files: ['index.html'],
        },
      ]);
      expect(result.explanation).toContain(newHeadId);
      expect(result.explanation).toContain('Add homepage');
    });

    it('generates deterministic commit IDs for identical inputs and distinct IDs for different inputs', () => {
      const stateA = runAdd(createInitialState(), ['index.html'], 'git add index.html').newState;
      const stateB = runAdd(createInitialState(), ['index.html'], 'git add index.html').newState;

      const commitA = runCommit(stateA, ['-m', 'Same message'], 'git commit -m "Same message"');
      const commitB = runCommit(stateB, ['-m', 'Same message'], 'git commit -m "Same message"');
      const commitC = runCommit(stateA, ['-m', 'Different message'], 'git commit -m "Different message"');

      expect(commitA.ok && commitB.ok && commitC.ok).toBe(true);
      expect(commitA.newState.branches.main).toBe(commitB.newState.branches.main);
      expect(commitA.newState.branches.main).not.toBe(commitC.newState.branches.main);
    });

    it('completes a mergeInProgress, records both parents, and clears mergeInProgress', () => {
      const base = createInitialState();
      const mergeSourceId = 'f9e8d7c';
      const state: GitState = {
        ...base,
        commits: {
          ...base.commits,
          [mergeSourceId]: {
            id: mergeSourceId,
            message: 'Feature work',
            parentIds: [base.branches.main],
            snapshot: { ...base.staging },
            author: 'teammate',
          },
        },
        branches: {
          ...base.branches,
          feature: mergeSourceId,
        },
        mergeInProgress: {
          sourceBranch: 'feature',
          targetBranch: 'main',
          sourceCommitId: mergeSourceId,
          conflictedFiles: ['README.md'],
        },
      };

      const result = runCommit(state, ['-m', 'Resolve merge'], 'git commit -m "Resolve merge"');
      expect(result.ok).toBe(true);
      expect(result.newState.mergeInProgress).toBeNull();
      const mergeCommit = result.newState.commits[result.newState.branches.main];
      expect(mergeCommit.parentIds).toEqual([base.branches.main, mergeSourceId]);
      expect(result.events[0]).toMatchObject({
        type: 'COMMIT_CREATED',
        parentIds: [base.branches.main, mergeSourceId],
      });
    });

    it('returns friendly errors for missing -m, empty message, and nothing staged', () => {
      const base = createInitialState();
      const staged = runAdd(base, ['index.html'], 'git add index.html').newState;

      const missingFlag = runCommit(staged, [], 'git commit');
      expect(missingFlag.ok).toBe(false);
      expect(missingFlag.newState).toBe(staged);
      expect(missingFlag.events[0]?.type).toBe('ERROR');

      const emptyMsg = runCommit(staged, ['-m', '   '], 'git commit -m "   "');
      expect(emptyMsg.ok).toBe(false);
      expect(emptyMsg.newState).toBe(staged);

      const nothingStaged = runCommit(base, ['-m', 'No changes'], 'git commit -m "No changes"');
      expect(nothingStaged.ok).toBe(false);
      expect(nothingStaged.newState).toBe(base);
      if (!nothingStaged.ok) {
        expect(nothingStaged.error.hint).toContain('git add');
      }
    });
  });

  describe('git log', () => {
    it('walks linear parent history from HEAD and emits ZONE_SCANNED on local', () => {
      const initial = createInitialState();
      const added1 = runAdd(initial, ['index.html'], 'git add index.html').newState;
      const c1 = runCommit(added1, ['-m', 'First'], 'git commit -m "First"').newState;
      const added2 = runAdd(c1, ['styles.css'], 'git add styles.css').newState;
      const c2 = runCommit(added2, ['-m', 'Second'], 'git commit -m "Second"').newState;

      const result = runLog(c2, [], 'git log');
      expect(result.ok).toBe(true);
      expect(result.newState).toBe(c2);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'log',
          zones: ['local'],
          commitIds: [c2.branches.main, c1.branches.main, initial.branches.main],
        },
      ]);
      expect(result.explanation).toContain('First');
      expect(result.explanation).toContain('Second');
    });

    it('supports --oneline and --graph and walks merge commits without duplicates', () => {
      const initial = createInitialState();
      const rootId = initial.branches.main;
      const state: GitState = {
        ...initial,
        commits: {
          ...initial.commits,
          p1a1a1a: {
            id: 'p1a1a1a',
            message: 'Main edit',
            parentIds: [rootId],
            snapshot: { ...initial.staging },
            author: 'dev',
          },
          p2b2b2b: {
            id: 'p2b2b2b',
            message: 'Branch edit',
            parentIds: [rootId],
            snapshot: { ...initial.staging },
            author: 'dev',
          },
          m3c3c3c: {
            id: 'm3c3c3c',
            message: 'Merge branch',
            parentIds: ['p1a1a1a', 'p2b2b2b'],
            snapshot: { ...initial.staging },
            author: 'dev',
          },
        },
        branches: {
          main: 'm3c3c3c',
        },
      };

      const result = runLog(state, ['--oneline', '--graph'], 'git log --oneline --graph');
      expect(result.ok).toBe(true);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'log',
          zones: ['local'],
          commitIds: ['m3c3c3c', 'p1a1a1a', 'p2b2b2b', rootId],
        },
      ]);
      expect(result.explanation).toContain('* m3c3c3c');
      expect(result.explanation).toContain('compact graph');
    });

    it('handles an empty repository with no commits gracefully', () => {
      const base = createInitialState();
      const empty: GitState = {
        ...base,
        commits: {},
        branches: {},
      };

      const result = runLog(empty, [], 'git log');
      expect(result.ok).toBe(true);
      expect(result.events).toEqual([
        {
          type: 'ZONE_SCANNED',
          command: 'log',
          zones: ['local'],
          commitIds: [],
        },
      ]);
      expect(result.explanation).toContain('No commits');
    });
  });
});
