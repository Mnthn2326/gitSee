import { describe, expect, it } from 'vitest';
import { runRestore, runStash } from '../commands/undoStash';
import { createInitialState } from '../initialState';
import { getFileStatus, getHeadSnapshot } from '../status';
import type { GitState } from '../types';

function withStagedFile(state: GitState, file: string, content?: string): GitState {
  const nextContent = content ?? state.working[file];
  return {
    ...state,
    working: { ...state.working, [file]: nextContent },
    staging: { ...state.staging, [file]: nextContent },
  };
}

describe('git restore command', () => {
  it('restores a modified file in working from staging without mutating original state', () => {
    const initial = createInitialState();
    const headReadme = getHeadSnapshot(initial)['README.md'];
    expect(getFileStatus(initial, 'README.md')).toBe('modified');

    const result = runRestore(initial, ['README.md'], 'git restore README.md');

    expect(result.ok).toBe(true);
    expect(result.newState.working['README.md']).toBe(headReadme);
    expect(initial.working['README.md']).not.toBe(headReadme);
    expect(getFileStatus(result.newState, 'README.md')).toBe('clean');
    expect(result.events).toEqual([
      {
        type: 'FILE_RESTORED',
        file: 'README.md',
        from: 'staging',
        to: 'working',
      },
    ]);
  });

  it('restores multiple files from staging to working in one command', () => {
    const base = withStagedFile(createInitialState(), 'index.html', '<h1>v1</h1>\n');
    const edited: GitState = {
      ...base,
      working: {
        ...base.working,
        'index.html': '<h1>v2</h1>\n',
      },
    };

    const result = runRestore(
      edited,
      ['README.md', 'index.html'],
      'git restore README.md index.html',
    );

    expect(result.ok).toBe(true);
    expect(result.newState.working['README.md']).toBe(edited.staging['README.md']);
    expect(result.newState.working['index.html']).toBe('<h1>v1</h1>\n');
    expect(result.events).toHaveLength(2);
    expect(result.events[0]).toEqual({
      type: 'FILE_RESTORED',
      file: 'README.md',
      from: 'staging',
      to: 'working',
    });
    expect(result.events[1]).toEqual({
      type: 'FILE_RESTORED',
      file: 'index.html',
      from: 'staging',
      to: 'working',
    });
  });

  it('unstages a newly staged file with --staged while leaving working untouched', () => {
    const staged = withStagedFile(createInitialState(), 'index.html');
    expect(getFileStatus(staged, 'index.html')).toBe('staged');

    const result = runRestore(staged, ['--staged', 'index.html'], 'git restore --staged index.html');

    expect(result.ok).toBe(true);
    expect(result.newState.staging['index.html']).toBeUndefined();
    expect(result.newState.working['index.html']).toBe(staged.working['index.html']);
    expect(staged.staging['index.html']).toBeDefined();
    expect(getFileStatus(result.newState, 'index.html')).toBe('untracked');
    expect(result.events).toEqual([
      {
        type: 'FILE_RESTORED',
        file: 'index.html',
        from: 'local',
        to: 'staging',
      },
    ]);
  });

  it('unstages a modified tracked file with --staged back to HEAD snapshot', () => {
    const staged = withStagedFile(createInitialState(), 'README.md');
    const headReadme = getHeadSnapshot(staged)['README.md'];

    const result = runRestore(staged, ['--staged', 'README.md'], 'git restore --staged README.md');

    expect(result.ok).toBe(true);
    expect(result.newState.staging['README.md']).toBe(headReadme);
    expect(result.newState.working['README.md']).toBe(staged.working['README.md']);
    expect(getFileStatus(result.newState, 'README.md')).toBe('modified');
    expect(result.events).toEqual([
      {
        type: 'FILE_RESTORED',
        file: 'README.md',
        from: 'local',
        to: 'staging',
      },
    ]);
  });

  it('unstages everything with git restore --staged . and leaves working intact', () => {
    const s1 = withStagedFile(createInitialState(), 'README.md');
    const s2 = withStagedFile(s1, 'index.html');
    const s3 = withStagedFile(s2, 'styles.css');
    const headReadme = getHeadSnapshot(s3)['README.md'];

    const result = runRestore(s3, ['--staged', '.'], 'git restore --staged .');

    expect(result.ok).toBe(true);
    expect(result.newState.staging['README.md']).toBe(headReadme);
    expect(result.newState.staging['index.html']).toBeUndefined();
    expect(result.newState.staging['styles.css']).toBeUndefined();
    expect(result.newState.working).toEqual(s3.working);
    expect(result.events).toEqual([
      { type: 'FILE_RESTORED', file: 'README.md', from: 'local', to: 'staging' },
      { type: 'FILE_RESTORED', file: 'index.html', from: 'local', to: 'staging' },
      { type: 'FILE_RESTORED', file: 'styles.css', from: 'local', to: 'staging' },
    ]);
  });

  it('returns friendly errors for missing args, unknown, untracked, ignored, and clean files', () => {
    const initial = createInitialState();

    const noArgs = runRestore(initial, [], 'git restore');
    expect(noArgs.ok).toBe(false);
    expect(noArgs.newState).toBe(initial);

    const stagedNoArgs = runRestore(initial, ['--staged'], 'git restore --staged');
    expect(stagedNoArgs.ok).toBe(false);
    expect(stagedNoArgs.newState).toBe(initial);

    const unknown = runRestore(initial, ['missing.js'], 'git restore missing.js');
    expect(unknown.ok).toBe(false);
    expect(unknown.newState).toBe(initial);

    const untracked = runRestore(initial, ['index.html'], 'git restore index.html');
    expect(untracked.ok).toBe(false);
    expect(untracked.newState).toBe(initial);
    if (!untracked.ok) {
      expect(untracked.error.message).toContain('untracked');
    }

    const ignored = runRestore(initial, ['.env'], 'git restore .env');
    expect(ignored.ok).toBe(false);
    expect(ignored.newState).toBe(initial);

    const stagedUntracked = runRestore(
      initial,
      ['--staged', 'index.html'],
      'git restore --staged index.html',
    );
    expect(stagedUntracked.ok).toBe(false);
    expect(stagedUntracked.newState).toBe(initial);

    const stagedClean = runRestore(
      initial,
      ['--staged', 'README.md'],
      'git restore --staged README.md',
    );
    expect(stagedClean.ok).toBe(false);
    expect(stagedClean.newState).toBe(initial);

    const stagedDotClean = runRestore(initial, ['--staged', '.'], 'git restore --staged .');
    expect(stagedDotClean.ok).toBe(false);
    expect(stagedDotClean.newState).toBe(initial);

    const restored = runRestore(initial, ['README.md'], 'git restore README.md');
    const cleanAgain = runRestore(restored.newState, ['README.md'], 'git restore README.md');
    expect(cleanAgain.ok).toBe(false);
    expect(cleanAgain.newState).toBe(restored.newState);
  });
});

describe('git stash command', () => {
  it('pushes tracked edits to stash, resets tracked files to HEAD, and leaves untracked/ignored untouched', () => {
    const initial = createInitialState();
    const headReadme = getHeadSnapshot(initial)['README.md'];

    const result = runStash(initial, [], 'git stash');

    expect(result.ok).toBe(true);
    expect(initial.stash).toHaveLength(0);
    expect(result.newState.stash).toHaveLength(1);
    expect(result.newState.stash[0].id).toBe('stash-1');
    expect(result.newState.stash[0].snapshot['README.md']).toBe(initial.working['README.md']);
    expect(result.newState.working['README.md']).toBe(headReadme);
    expect(result.newState.staging['README.md']).toBe(headReadme);
    // Untracked and ignored stay untouched
    expect(result.newState.working['index.html']).toBe(initial.working['index.html']);
    expect(result.newState.working['styles.css']).toBe(initial.working['styles.css']);
    expect(result.newState.working['.env']).toBe(initial.working['.env']);
    expect(result.explanation.toLowerCase()).toContain('untracked');
    expect(result.explanation.toLowerCase()).toContain('ignored');
    expect(result.events).toEqual([
      {
        type: 'STASH_PUSHED',
        stashId: 'stash-1',
        message: result.newState.stash[0].message,
        files: ['README.md'],
      },
    ]);
  });

  it('supports git stash push -m with custom message and prepends as stash@{0} with deterministic IDs', () => {
    const s0 = createInitialState();
    const p1 = runStash(s0, ['push', '-m', 'First save'], 'git stash push -m "First save"');
    expect(p1.ok).toBe(true);
    expect(p1.newState.stash[0].id).toBe('stash-1');
    expect(p1.newState.stash[0].message).toBe('First save');

    const editedAgain = withStagedFile(p1.newState, 'index.html', '<h1>WIP</h1>\n');
    const p2 = runStash(editedAgain, ['push', '-m', 'Second save'], 'git stash push -m "Second save"');
    expect(p2.ok).toBe(true);
    expect(p2.newState.stash).toHaveLength(2);
    expect(p2.newState.stash[0].id).toBe('stash-2');
    expect(p2.newState.stash[0].message).toBe('Second save');
    expect(p2.newState.stash[0].staged?.['index.html']).toBe('<h1>WIP</h1>\n');
    expect(p2.newState.stash[1].id).toBe('stash-1');
    expect(p2.newState.working['index.html']).toBeUndefined();
    expect(p2.newState.staging['index.html']).toBeUndefined();
  });

  it('pops the top stash entry back into working and staging and removes it from stash', () => {
    const s1 = withStagedFile(createInitialState(), 'index.html', '<h1>Staged</h1>\n');
    const pushed = runStash(s1, ['push', '-m', 'Save both'], 'git stash push -m "Save both"');
    expect(pushed.ok).toBe(true);

    const popped = runStash(pushed.newState, ['pop'], 'git stash pop');
    expect(popped.ok).toBe(true);
    expect(popped.newState.stash).toHaveLength(0);
    expect(pushed.newState.stash).toHaveLength(1);
    expect(popped.newState.working['README.md']).toBe(s1.working['README.md']);
    expect(popped.newState.working['index.html']).toBe('<h1>Staged</h1>\n');
    expect(popped.newState.staging['index.html']).toBe('<h1>Staged</h1>\n');
    expect(popped.events).toEqual([
      {
        type: 'STASH_POPPED',
        stashId: 'stash-1',
        files: ['README.md', 'index.html'],
        keptInStash: false,
      },
    ]);
  });

  it('applies the top stash entry while keeping it in state.stash', () => {
    const initial = createInitialState();
    const pushed = runStash(initial, ['push', '-m', 'Keep me'], 'git stash push -m "Keep me"');

    const applied = runStash(pushed.newState, ['apply'], 'git stash apply');
    expect(applied.ok).toBe(true);
    expect(applied.newState.stash).toHaveLength(1);
    expect(applied.newState.working['README.md']).toBe(initial.working['README.md']);
    expect(applied.events).toEqual([
      {
        type: 'STASH_POPPED',
        stashId: 'stash-1',
        files: ['README.md'],
        keptInStash: true,
      },
    ]);
  });

  it('lists stashes read-only and emits ZONE_SCANNED for stash', () => {
    const initial = createInitialState();
    const emptyList = runStash(initial, ['list'], 'git stash list');
    expect(emptyList.ok).toBe(true);
    expect(emptyList.newState).toBe(initial);
    expect(emptyList.explanation.toLowerCase()).toContain('empty');
    expect(emptyList.events).toEqual([
      {
        type: 'ZONE_SCANNED',
        command: 'status',
        zones: ['stash'],
      },
    ]);

    const pushed = runStash(initial, ['push', '-m', 'Navbar draft'], 'git stash push -m "Navbar draft"');
    const filledList = runStash(pushed.newState, ['list'], 'git stash list');
    expect(filledList.ok).toBe(true);
    expect(filledList.newState).toBe(pushed.newState);
    expect(filledList.explanation).toContain('stash@{0}');
    expect(filledList.explanation).toContain('Navbar draft');
    expect(filledList.events).toEqual([
      {
        type: 'ZONE_SCANNED',
        command: 'status',
        zones: ['stash'],
      },
    ]);
  });

  it('drops the top stash or a specific stash@{N}', () => {
    const s0 = createInitialState();
    const p1 = runStash(s0, ['push', '-m', 'First'], 'git stash push -m "First"');
    const s1 = {
      ...p1.newState,
      working: { ...p1.newState.working, 'README.md': '# Second edit\n' },
    };
    const p2 = runStash(s1, ['push', '-m', 'Second'], 'git stash push -m "Second"');

    const dropIndexed = runStash(p2.newState, ['drop', 'stash@{1}'], 'git stash drop stash@{1}');
    expect(dropIndexed.ok).toBe(true);
    expect(dropIndexed.newState.stash).toHaveLength(1);
    expect(dropIndexed.newState.stash[0].id).toBe('stash-2');
    expect(dropIndexed.events).toEqual([
      {
        type: 'STASH_DROPPED',
        stashId: 'stash-1',
      },
    ]);

    const dropTop = runStash(dropIndexed.newState, ['drop'], 'git stash drop');
    expect(dropTop.ok).toBe(true);
    expect(dropTop.newState.stash).toHaveLength(0);
    expect(dropTop.events).toEqual([
      {
        type: 'STASH_DROPPED',
        stashId: 'stash-2',
      },
    ]);
  });

  it('returns friendly errors when there is nothing to stash, pop, apply, or drop, or on bad index', () => {
    const initial = createInitialState();
    const clean = runStash(initial, [], 'git stash');
    const nothingToStash = runStash(clean.newState, [], 'git stash');
    expect(nothingToStash.ok).toBe(false);
    expect(nothingToStash.newState).toBe(clean.newState);

    const emptyPop = runStash(initial, ['pop'], 'git stash pop');
    expect(emptyPop.ok).toBe(false);
    expect(emptyPop.newState).toBe(initial);

    const emptyApply = runStash(initial, ['apply'], 'git stash apply');
    expect(emptyApply.ok).toBe(false);
    expect(emptyApply.newState).toBe(initial);

    const emptyDrop = runStash(initial, ['drop'], 'git stash drop');
    expect(emptyDrop.ok).toBe(false);
    expect(emptyDrop.newState).toBe(initial);

    const badIndex = runStash(clean.newState, ['drop', 'stash@{5}'], 'git stash drop stash@{5}');
    expect(badIndex.ok).toBe(false);
    expect(badIndex.newState).toBe(clean.newState);

    const badFormat = runStash(clean.newState, ['drop', 'nope'], 'git stash drop nope');
    expect(badFormat.ok).toBe(false);
    expect(badFormat.newState).toBe(clean.newState);

    const missingMsg = runStash(initial, ['push', '-m'], 'git stash push -m');
    expect(missingMsg.ok).toBe(false);
    expect(missingMsg.newState).toBe(initial);

    const unknownSub = runStash(initial, ['yeet'], 'git stash yeet');
    expect(unknownSub.ok).toBe(false);
    expect(unknownSub.newState).toBe(initial);
  });
});
