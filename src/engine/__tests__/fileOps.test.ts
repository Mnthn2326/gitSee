import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_REPO_FILES,
  createFile,
  createFolder,
  deletePath,
  duplicateFile,
  listAllFolders,
  renamePath,
  saveFileContent,
  uploadTextFile,
  validatePath,
} from '../fileOps';
import { createInitialState, getFileStatus } from '../index';

describe('file explorer pure engine ops', () => {
  it('validates safe relative paths and rejects traversal / reserved names', () => {
    expect(validatePath('src/app.ts', 'file')).toEqual({ ok: true, path: 'src/app.ts' });
    expect(validatePath('../secret.txt', 'file').ok).toBe(false);
    expect(validatePath('/etc/passwd', 'file').ok).toBe(false);
    expect(validatePath('__proto__/pollute.js', 'file').ok).toBe(false);
    expect(validatePath('src\\bad.js', 'file').ok).toBe(false);
    expect(validatePath('bad name?.txt', 'file').ok).toBe(false);
  });

  it('creates untracked files and folders without mutating state', () => {
    const initial = createInitialState();
    const res = createFile(initial, 'notes/todo.md', '# Todo\n');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.commandHint).toBe('touch notes/todo.md');
    expect(res.effect.kind).toBe('created');
    expect(initial.working['notes/todo.md']).toBeUndefined();
    expect(getFileStatus(res.newState, 'notes/todo.md')).toBe('untracked');
    expect(listAllFolders(res.newState)).toContain('notes');

    const dirRes = createFolder(res.newState, 'src/utils');
    expect(dirRes.ok).toBe(true);
    if (!dirRes.ok) return;
    expect(dirRes.commandHint).toBe('mkdir -p src/utils');
    expect(listAllFolders(dirRes.newState)).toEqual(['notes', 'src', 'src/utils']);
  });

  it('enforces 100 KB file size limit, binary rejection, and 50-file repo limit', () => {
    const initial = createInitialState();
    const tooBig = 'a'.repeat(MAX_FILE_SIZE_BYTES + 1);
    const bigRes = uploadTextFile(initial, 'huge.txt', tooBig);
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.error.message).toContain('100 KB');

    const binRes = uploadTextFile(initial, 'pic.png', 'PNG\u0000binary');
    expect(binRes.ok).toBe(false);
    if (!binRes.ok) expect(binRes.error.message).toContain('binary');

    let state = initial;
    while (Object.keys(state.working).length < MAX_REPO_FILES) {
      const idx = Object.keys(state.working).length;
      const r = createFile(state, `file-${idx}.txt`, 'hi');
      expect(r.ok).toBe(true);
      state = r.newState;
    }
    const overLimit = createFile(state, 'one-too-many.txt', 'hi');
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) expect(overLimit.error.message).toContain('50 files');
  });

  it('edits file content privately, duplicates cleanly, renames tracked vs untracked, and deletes', () => {
    const initial = createInitialState();
    const edited = saveFileContent(initial, 'index.html', '<h1>Updated!</h1>\n');
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.newState.working['index.html']).toBe('<h1>Updated!</h1>\n');
    expect(edited.newState.remote).toEqual(initial.remote);

    const dup = duplicateFile(edited.newState, 'index.html');
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    expect(dup.commandHint).toBe('cp index.html index-copy.html');
    expect(getFileStatus(dup.newState, 'index-copy.html')).toBe('untracked');

    // Tracked rename shows git mv
    const renTracked = renamePath(dup.newState, 'README.md', 'docs/GUIDE.md', false);
    expect(renTracked.ok).toBe(true);
    if (!renTracked.ok) return;
    expect(renTracked.commandHint).toBe('git mv README.md docs/GUIDE.md');
    expect(renTracked.newState.working['docs/GUIDE.md']).toBeDefined();
    expect(renTracked.newState.working['README.md']).toBeUndefined();

    // Untracked rename shows plain mv
    const renUntracked = renamePath(renTracked.newState, 'index-copy.html', 'about.html', false);
    expect(renUntracked.ok).toBe(true);
    if (!renUntracked.ok) return;
    expect(renUntracked.commandHint).toBe('mv index-copy.html about.html');

    // Folder rename moves nested files
    const renDir = renamePath(renUntracked.newState, 'docs', 'guides', true);
    expect(renDir.ok).toBe(true);
    if (!renDir.ok) return;
    expect(renDir.newState.working['guides/GUIDE.md']).toBeDefined();
    expect(renDir.newState.working['docs/GUIDE.md']).toBeUndefined();

    // Tracked delete shows git rm; untracked delete shows rm
    const delTracked = deletePath(renDir.newState, 'guides/GUIDE.md', false);
    expect(delTracked.ok).toBe(true);
    if (!delTracked.ok) return;
    expect(delTracked.commandHint).toBe('git rm guides/GUIDE.md');

    const delUntracked = deletePath(delTracked.newState, 'about.html', false);
    expect(delUntracked.ok).toBe(true);
    if (!delUntracked.ok) return;
    expect(delUntracked.commandHint).toBe('rm about.html');
  });
});
