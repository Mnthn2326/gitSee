import { getHeadSnapshot } from './status';
import type { GitState } from './types';

export const MAX_FILE_SIZE_BYTES = 100 * 1024;
export const MAX_REPO_FILES = 50;

const CONTROL_AND_BIDI_PATTERN = /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
const FORBIDDEN_SEGMENTS = new Set(['.', '..', '__proto__', 'constructor', 'prototype']);
const SAFE_SEGMENT_PATTERN = /^[a-zA-Z0-9._-]+$/;

export type FileEffectKind = 'created' | 'modified' | 'renamed' | 'deleted' | 'folder-created';

export interface FileOpEffect {
  kind: FileEffectKind;
  paths: string[];
  fromPath?: string;
}

export type FileOpResult =
  | {
      ok: true;
      newState: GitState;
      commandHint: string;
      explanation: string;
      effect: FileOpEffect;
      selectedFile?: string | null;
    }
  | {
      ok: false;
      newState: GitState;
      error: { message: string; hint: string };
    };

export function getUtf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb >= 10 ? kb.toFixed(0) : kb.toFixed(1)} KB`;
}

export function containsBinaryNull(text: string): boolean {
  return text.includes('\u0000');
}

export function validatePath(
  raw: string,
  kind: 'file' | 'folder',
): { ok: true; path: string } | { ok: false; message: string; hint: string } {
  const cleaned = raw.replace(CONTROL_AND_BIDI_PATTERN, '').trim();
  if (!cleaned) {
    return {
      ok: false,
      message: `Please enter a ${kind} name.`,
      hint: kind === 'file' ? 'Example: `notes.txt` or `src/app.js`.' : 'Example: `src` or `src/components`.',
    };
  }
  if (cleaned.includes('\\')) {
    return {
      ok: false,
      message: 'Use forward slashes `/` instead of backslashes.',
      hint: 'Example: `src/app.js`.',
    };
  }
  if (cleaned.startsWith('/')) {
    return {
      ok: false,
      message: `Absolute paths aren't allowed inside this repo.`,
      hint: `Start relative to the project root, like \`${kind === 'file' ? 'src/app.js' : 'src'}\`.`,
    };
  }

  const normalized = cleaned.replace(/\/+/g, '/').replace(/\/$/, '');
  if (!normalized || normalized.length > 120) {
    return {
      ok: false,
      message: `Keep ${kind} paths under 120 characters.`,
      hint: 'Choose a shorter, clearer name.',
    };
  }

  const segments = normalized.split('/');
  for (const seg of segments) {
    if (!seg || FORBIDDEN_SEGMENTS.has(seg)) {
      return {
        ok: false,
        message: `"${seg || normalized}" isn't a safe path segment.`,
        hint: 'Avoid `..`, `.`, empty segments, or reserved names.',
      };
    }
    if (!SAFE_SEGMENT_PATTERN.test(seg)) {
      return {
        ok: false,
        message: `"${seg}" contains unsupported characters.`,
        hint: 'Use letters, numbers, dots `.`, dashes `-`, or underscores `_`.',
      };
    }
  }

  return { ok: true, path: normalized };
}

function getParentFolders(filePath: string): string[] {
  const parts = filePath.split('/');
  const folders: string[] = [];
  for (let i = 1; i < parts.length; i += 1) {
    folders.push(parts.slice(0, i).join('/'));
  }
  return folders;
}

export function listAllFolders(state: GitState): string[] {
  const set = new Set<string>(state.folders ?? []);
  for (const file of Object.keys(state.working)) {
    for (const parent of getParentFolders(file)) {
      set.add(parent);
    }
  }
  return Array.from(set).sort();
}

function isTracked(state: GitState, path: string): boolean {
  const head = getHeadSnapshot(state);
  return (
    Object.prototype.hasOwnProperty.call(head, path) ||
    Object.prototype.hasOwnProperty.call(state.staging, path)
  );
}

function validateContent(content: string, path: string): { ok: true; bytes: number } | { ok: false; message: string; hint: string } {
  if (containsBinaryNull(content)) {
    return {
      ok: false,
      message: `"${path}" looks like a binary file.`,
      hint: 'GitSee only supports plain text files (e.g. `.txt`, `.md`, `.js`, `.html`, `.css`, `.json`).',
    };
  }
  const bytes = getUtf8ByteLength(content);
  if (bytes > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      message: `"${path}" is ${formatBytes(bytes)}, over the 100 KB limit.`,
      hint: 'Split it or trim its contents under 100 KB.',
    };
  }
  return { ok: true, bytes };
}

export function makeDuplicatePath(srcPath: string, working: Record<string, string>): string {
  const slashIdx = srcPath.lastIndexOf('/');
  const dir = slashIdx >= 0 ? srcPath.slice(0, slashIdx + 1) : '';
  const name = slashIdx >= 0 ? srcPath.slice(slashIdx + 1) : srcPath;
  const dotIdx = name.lastIndexOf('.');
  const hasExt = dotIdx > 0;
  const stem = hasExt ? name.slice(0, dotIdx) : name;
  const ext = hasExt ? name.slice(dotIdx) : '';

  let candidate = `${dir}${stem}-copy${ext}`;
  let counter = 2;
  while (Object.prototype.hasOwnProperty.call(working, candidate)) {
    candidate = `${dir}${stem}-copy-${counter}${ext}`;
    counter += 1;
  }
  return candidate;
}

export function createFile(state: GitState, rawPath: string, content = ''): FileOpResult {
  const valid = validatePath(rawPath, 'file');
  if (!valid.ok) {
    return { ok: false, newState: state, error: { message: valid.message, hint: valid.hint } };
  }
  const { path } = valid;
  if (Object.prototype.hasOwnProperty.call(state.working, path)) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `"${path}" already exists.`,
        hint: 'Click it to edit, or choose a different file name.',
      },
    };
  }
  if (Object.keys(state.working).length >= MAX_REPO_FILES) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `Repo limit reached (${MAX_REPO_FILES} files max).`,
        hint: 'Delete an unused file before adding another.',
      },
    };
  }
  const contentCheck = validateContent(content, path);
  if (!contentCheck.ok) {
    return {
      ok: false,
      newState: state,
      error: { message: contentCheck.message, hint: contentCheck.hint },
    };
  }

  const nextFolders = Array.from(
    new Set([...(state.folders ?? []), ...getParentFolders(path)]),
  ).sort();

  return {
    ok: true,
    newState: {
      ...state,
      working: { ...state.working, [path]: content },
      folders: nextFolders,
    },
    commandHint: `touch ${path}`,
    explanation: `Created "${path}" in your Working Folder (private until you commit and push). Next: try \`git add ${path}\`.`,
    effect: { kind: 'created', paths: [path] },
    selectedFile: path,
  };
}

export function createFolder(state: GitState, rawPath: string): FileOpResult {
  const valid = validatePath(rawPath, 'folder');
  if (!valid.ok) {
    return { ok: false, newState: state, error: { message: valid.message, hint: valid.hint } };
  }
  const { path } = valid;
  if (Object.prototype.hasOwnProperty.call(state.working, path)) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `A file named "${path}" already exists.`,
        hint: 'Choose a different folder name.',
      },
    };
  }
  const existing = listAllFolders(state);
  if (existing.includes(path)) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `Folder "${path}" already exists.`,
        hint: 'Create a file inside it or pick a new folder name.',
      },
    };
  }

  const nextFolders = Array.from(
    new Set([...existing, ...getParentFolders(path), path]),
  ).sort();

  return {
    ok: true,
    newState: {
      ...state,
      folders: nextFolders,
    },
    commandHint: `mkdir -p ${path}`,
    explanation: `Created folder "${path}/" in your Working Folder (Git tracks files inside folders, not empty folders).`,
    effect: { kind: 'folder-created', paths: [path] },
  };
}

export function uploadTextFile(
  state: GitState,
  rawName: string,
  content: string,
  targetFolder = '',
): FileOpResult {
  const joined = targetFolder ? `${targetFolder.replace(/\/$/, '')}/${rawName}` : rawName;
  const result = createFile(state, joined, content);
  if (!result.ok) return result;
  const bytes = getUtf8ByteLength(content);
  return {
    ...result,
    explanation: `Uploaded "${result.effect.paths[0]}" (${formatBytes(bytes)}) as untracked plain text in your Working Folder.`,
  };
}

export function saveFileContent(state: GitState, path: string, content: string): FileOpResult {
  if (!Object.prototype.hasOwnProperty.call(state.working, path)) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `"${path}" no longer exists.`,
        hint: 'Create the file first before saving.',
      },
    };
  }
  const contentCheck = validateContent(content, path);
  if (!contentCheck.ok) {
    return {
      ok: false,
      newState: state,
      error: { message: contentCheck.message, hint: contentCheck.hint },
    };
  }

  return {
    ok: true,
    newState: {
      ...state,
      working: { ...state.working, [path]: content },
    },
    commandHint: `git diff ${path}`,
    explanation: `Saved "${path}" (${formatBytes(contentCheck.bytes)}) privately to your Working Folder. Stage it with \`git add ${path}\` when ready.`,
    effect: { kind: 'modified', paths: [path] },
    selectedFile: path,
  };
}

export function duplicateFile(state: GitState, srcPath: string): FileOpResult {
  if (!Object.prototype.hasOwnProperty.call(state.working, srcPath)) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `Could not find "${srcPath}" to duplicate.`,
        hint: 'Refresh the explorer and try again.',
      },
    };
  }
  if (Object.keys(state.working).length >= MAX_REPO_FILES) {
    return {
      ok: false,
      newState: state,
      error: {
        message: `Repo limit reached (${MAX_REPO_FILES} files max).`,
        hint: 'Delete an unused file before duplicating.',
      },
    };
  }

  const destPath = makeDuplicatePath(srcPath, state.working);
  return {
    ok: true,
    newState: {
      ...state,
      working: { ...state.working, [destPath]: state.working[srcPath] },
    },
    commandHint: `cp ${srcPath} ${destPath}`,
    explanation: `Duplicated "${srcPath}" to untracked "${destPath}" in your Working Folder.`,
    effect: { kind: 'created', paths: [destPath] },
    selectedFile: destPath,
  };
}

export function renamePath(
  state: GitState,
  oldPath: string,
  rawNewPath: string,
  isFolder: boolean,
): FileOpResult {
  const valid = validatePath(rawNewPath, isFolder ? 'folder' : 'file');
  if (!valid.ok) {
    return { ok: false, newState: state, error: { message: valid.message, hint: valid.hint } };
  }
  const newPath = valid.path;
  if (newPath === oldPath) {
    return {
      ok: false,
      newState: state,
      error: { message: 'Choose a different name to rename.', hint: 'The new name matches the current name.' },
    };
  }

  if (!isFolder) {
    if (!Object.prototype.hasOwnProperty.call(state.working, oldPath)) {
      return {
        ok: false,
        newState: state,
        error: { message: `Could not find "${oldPath}".`, hint: 'Try selecting another file.' },
      };
    }
    if (Object.prototype.hasOwnProperty.call(state.working, newPath)) {
      return {
        ok: false,
        newState: state,
        error: { message: `"${newPath}" already exists.`, hint: 'Pick a unique name.' },
      };
    }

    const nextWorking = { ...state.working };
    nextWorking[newPath] = nextWorking[oldPath];
    delete nextWorking[oldPath];

    const tracked = isTracked(state, oldPath);
    const nextStaging = { ...state.staging };
    if (Object.prototype.hasOwnProperty.call(nextStaging, oldPath)) {
      nextStaging[newPath] = nextStaging[oldPath];
      delete nextStaging[oldPath];
    }
    const nextIgnored = state.ignored.map((p) => (p === oldPath ? newPath : p));
    const nextFolders = Array.from(
      new Set([...(state.folders ?? []), ...getParentFolders(newPath)]),
    ).sort();

    return {
      ok: true,
      newState: {
        ...state,
        working: nextWorking,
        staging: nextStaging,
        ignored: nextIgnored,
        folders: nextFolders,
      },
      commandHint: tracked ? `git mv ${oldPath} ${newPath}` : `mv ${oldPath} ${newPath}`,
      explanation: tracked
        ? `Renamed tracked "${oldPath}" → "${newPath}" (equivalent to \`git mv\`).`
        : `Renamed untracked "${oldPath}" → "${newPath}" in your Working Folder.`,
      effect: { kind: 'renamed', paths: [newPath], fromPath: oldPath },
      selectedFile: newPath,
    };
  }

  // Folder rename
  const prefix = `${oldPath}/`;
  const allFolders = listAllFolders(state);
  if (!allFolders.includes(oldPath)) {
    return {
      ok: false,
      newState: state,
      error: { message: `Could not find folder "${oldPath}".`, hint: 'Pick an existing folder.' },
    };
  }
  if (newPath.startsWith(prefix)) {
    return {
      ok: false,
      newState: state,
      error: { message: "Can't move a folder inside itself.", hint: 'Choose a sibling or parent path.' },
    };
  }

  const nextWorking: Record<string, string> = {};
  const nextStaging: Record<string, string> = {};
  const renamedPaths: string[] = [];
  let anyTracked = false;

  for (const [k, v] of Object.entries(state.working)) {
    if (k.startsWith(prefix)) {
      const target = `${newPath}/${k.slice(prefix.length)}`;
      if (Object.prototype.hasOwnProperty.call(state.working, target)) {
        return {
          ok: false,
          newState: state,
          error: { message: `"${target}" already exists.`, hint: 'Pick another folder name.' },
        };
      }
      if (isTracked(state, k)) anyTracked = true;
      nextWorking[target] = v;
      renamedPaths.push(target);
    } else {
      nextWorking[k] = v;
    }
  }

  for (const [k, v] of Object.entries(state.staging)) {
    if (k.startsWith(prefix)) {
      nextStaging[`${newPath}/${k.slice(prefix.length)}`] = v;
    } else {
      nextStaging[k] = v;
    }
  }

  const nextFolders = Array.from(
    new Set(
      allFolders.map((f) => {
        if (f === oldPath) return newPath;
        if (f.startsWith(prefix)) return `${newPath}/${f.slice(prefix.length)}`;
        return f;
      }),
    ),
  ).sort();

  const nextIgnored = state.ignored.map((p) =>
    p.startsWith(prefix) ? `${newPath}/${p.slice(prefix.length)}` : p,
  );

  return {
    ok: true,
    newState: {
      ...state,
      working: nextWorking,
      staging: nextStaging,
      folders: nextFolders,
      ignored: nextIgnored,
    },
    commandHint: anyTracked ? `git mv ${oldPath} ${newPath}` : `mv ${oldPath} ${newPath}`,
    explanation: `Renamed folder "${oldPath}/" → "${newPath}/" (${renamedPaths.length} file${renamedPaths.length === 1 ? '' : 's'} moved).`,
    effect: { kind: 'renamed', paths: [newPath, ...renamedPaths], fromPath: oldPath },
  };
}

export function deletePath(state: GitState, targetPath: string, isFolder: boolean): FileOpResult {
  if (!isFolder) {
    if (!Object.prototype.hasOwnProperty.call(state.working, targetPath)) {
      return {
        ok: false,
        newState: state,
        error: { message: `Could not find "${targetPath}".`, hint: 'It may already be deleted.' },
      };
    }

    const tracked = isTracked(state, targetPath);
    const nextWorking = { ...state.working };
    delete nextWorking[targetPath];
    const nextStaging = { ...state.staging };
    if (Object.prototype.hasOwnProperty.call(nextStaging, targetPath)) {
      delete nextStaging[targetPath];
    }
    const nextIgnored = state.ignored.filter((p) => p !== targetPath);

    return {
      ok: true,
      newState: {
        ...state,
        working: nextWorking,
        staging: nextStaging,
        ignored: nextIgnored,
      },
      commandHint: tracked ? `git rm ${targetPath}` : `rm ${targetPath}`,
      explanation: tracked
        ? `Removed tracked "${targetPath}" from Working Folder and Staging (commit to save the deletion).`
        : `Deleted untracked "${targetPath}" from your Working Folder.`,
      effect: { kind: 'deleted', paths: [targetPath] },
      selectedFile: null,
    };
  }

  // Folder delete
  const prefix = `${targetPath}/`;
  const deletedFiles: string[] = [];
  let anyTracked = false;
  const nextWorking: Record<string, string> = {};
  for (const [k, v] of Object.entries(state.working)) {
    if (k.startsWith(prefix)) {
      deletedFiles.push(k);
      if (isTracked(state, k)) anyTracked = true;
    } else {
      nextWorking[k] = v;
    }
  }
  const nextStaging: Record<string, string> = {};
  for (const [k, v] of Object.entries(state.staging)) {
    if (!k.startsWith(prefix)) {
      nextStaging[k] = v;
    }
  }
  const nextFolders = listAllFolders(state).filter(
    (f) => f !== targetPath && !f.startsWith(prefix),
  );
  const nextIgnored = state.ignored.filter((p) => !p.startsWith(prefix));

  return {
    ok: true,
    newState: {
      ...state,
      working: nextWorking,
      staging: nextStaging,
      folders: nextFolders,
      ignored: nextIgnored,
    },
    commandHint: anyTracked ? `git rm -r ${targetPath}` : `rm -r ${targetPath}`,
    explanation: `Removed folder "${targetPath}/" (${deletedFiles.length} file${deletedFiles.length === 1 ? '' : 's'} deleted).`,
    effect: { kind: 'deleted', paths: [targetPath, ...deletedFiles] },
    selectedFile: null,
  };
}
