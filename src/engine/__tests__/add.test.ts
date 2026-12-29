import { describe, expect, it } from 'vitest';
import { createInitialState, getFileStatus, runCommand } from '../index';

describe('git add engine', () => {
  it('stages a single untracked file without mutating original state', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add index.html');

    expect(result.ok).toBe(true);
    expect(result.newState.staging['index.html']).toBe(initial.working['index.html']);
    expect(initial.staging['index.html']).toBeUndefined();
    expect(result.events).toEqual([
      {
        type: 'FILE_COPIED',
        file: 'index.html',
        from: 'working',
        to: 'staging',
        status: 'untracked',
      },
    ]);
    expect(result.explanation).toContain('Working Folder');
    expect(result.explanation).toContain('Staging');
    expect(getFileStatus(result.newState, 'index.html')).toBe('staged');
    // Original file stays in Working Folder
    expect(result.newState.working['index.html']).toBe(initial.working['index.html']);
  });

  it('stages a modified tracked file', () => {
    const initial = createInitialState();
    expect(getFileStatus(initial, 'README.md')).toBe('modified');

    const result = runCommand(initial, 'git add README.md');

    expect(result.ok).toBe(true);
    expect(result.newState.staging['README.md']).toBe(initial.working['README.md']);
    expect(result.events).toEqual([
      {
        type: 'FILE_COPIED',
        file: 'README.md',
        from: 'working',
        to: 'staging',
        status: 'modified',
      },
    ]);
    expect(getFileStatus(result.newState, 'README.md')).toBe('staged');
  });

  it('stages all ready files with git add . and skips .gitignore entries', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add .');

    expect(result.ok).toBe(true);
    expect(result.newState.staging['README.md']).toBe(initial.working['README.md']);
    expect(result.newState.staging['index.html']).toBe(initial.working['index.html']);
    expect(result.newState.staging['styles.css']).toBe(initial.working['styles.css']);
    expect(result.newState.staging['.env']).toBeUndefined();

    expect(result.events).toEqual([
      {
        type: 'FILE_COPIED',
        file: 'README.md',
        from: 'working',
        to: 'staging',
        status: 'modified',
      },
      {
        type: 'FILE_COPIED',
        file: 'index.html',
        from: 'working',
        to: 'staging',
        status: 'untracked',
      },
      {
        type: 'FILE_COPIED',
        file: 'styles.css',
        from: 'working',
        to: 'staging',
        status: 'untracked',
      },
      {
        type: 'FILE_IGNORED',
        file: '.env',
        zone: 'working',
        reason: 'Listed in .gitignore',
      },
    ]);
    expect(result.explanation).toContain('.gitignore');
  });

  it('stages multiple explicit files in one command and handles quotes', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add "index.html" styles.css');

    expect(result.ok).toBe(true);
    expect(result.events).toHaveLength(2);
    expect(result.newState.staging['index.html']).toBeDefined();
    expect(result.newState.staging['styles.css']).toBeDefined();
  });

  it('reports staged-modified when a staged file is edited again and allows re-staging', () => {
    const initial = createInitialState();
    const first = runCommand(initial, 'git add index.html');
    const edited = {
      ...first.newState,
      working: {
        ...first.newState.working,
        'index.html': '<h1>Hello again!</h1>\n',
      },
    };

    expect(getFileStatus(edited, 'index.html')).toBe('staged-modified');

    const second = runCommand(edited, 'git add index.html');
    expect(second.ok).toBe(true);
    expect(second.newState.staging['index.html']).toBe('<h1>Hello again!</h1>\n');
    expect(getFileStatus(second.newState, 'index.html')).toBe('staged');
  });

  it('returns a friendly error when no file is given', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add');

    expect(result.ok).toBe(false);
    expect(result.newState).toBe(initial);
    expect(result.events[0]?.type).toBe('ERROR');
    if (!result.ok) {
      expect(result.error.hint).toContain('git add .');
    }
  });

  it('returns a friendly error for a missing file without mutating state', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add nope.js');

    expect(result.ok).toBe(false);
    expect(result.newState).toBe(initial);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ type: 'ERROR' });
    if (!result.ok) {
      expect(result.error.message).toContain('nope.js');
    }
  });

  it('emits FILE_IGNORED and refuses to stage .env directly', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add .env');

    expect(result.ok).toBe(false);
    expect(result.newState).toBe(initial);
    expect(result.newState.staging['.env']).toBeUndefined();
    expect(result.events.map((e) => e.type)).toEqual(['FILE_IGNORED', 'ERROR']);
  });

  it('returns a friendly error when a file is already staged with no new edits', () => {
    const initial = createInitialState();
    const first = runCommand(initial, 'git add index.html');
    const second = runCommand(first.newState, 'git add index.html');

    expect(second.ok).toBe(false);
    expect(second.newState).toBe(first.newState);
    if (!second.ok) {
      expect(second.error.message).toContain('no new edits');
    }
  });

  it('returns a friendly error when running git add . with nothing left to stage', () => {
    const initial = createInitialState();
    const first = runCommand(initial, 'git add .');
    const second = runCommand(first.newState, 'git add .');

    expect(second.ok).toBe(false);
    expect(second.newState).toBe(first.newState);
    expect(second.events.map((e) => e.type)).toEqual(['FILE_IGNORED', 'ERROR']);
  });

  it('blocks shell operators safely', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git add index.html && rm -rf /');

    expect(result.ok).toBe(false);
    expect(result.newState).toBe(initial);
    if (!result.ok) {
      expect(result.error.message).toContain('blocked');
    }
  });

  it('tells players clearly that only git add is unlocked right now', () => {
    const initial = createInitialState();
    const result = runCommand(initial, 'git commit -m "hi"');

    expect(result.ok).toBe(false);
    expect(result.newState).toBe(initial);
    if (!result.ok) {
      expect(result.error.hint).toContain('git add');
    }
  });
});
