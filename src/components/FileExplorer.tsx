import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { getFileStatus, type FileStatus, type GitState } from '../engine';
import {
  MAX_REPO_FILES,
  formatBytes,
  getUtf8ByteLength,
  listAllFolders,
  type FileOpEffect,
} from '../engine/fileOps';

interface FileEditorPresence {
  playerName: string;
  color: string;
  avatar?: string;
}

interface FileExplorerProps {
  state: GitState;
  selectedFile: string | null;
  lastEffect: { id: number; effect: FileOpEffect } | null;
  editingPresence?: Record<string, FileEditorPresence[]>;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onCreateFolder: (path: string) => void;
  onUploadFile: (name: string, content: string) => void;
  onRename: (oldPath: string, newPath: string, isFolder: boolean) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string, isFolder: boolean) => void;
  onCollapse?: () => void;
  hideClose?: boolean;
}

const STATUS_BADGE: Record<FileStatus, { label: string; className: string }> = {
  untracked: { label: 'untracked', className: 'fx-badge-untracked' },
  modified: { label: 'modified', className: 'fx-badge-modified' },
  staged: { label: 'staged', className: 'fx-badge-staged' },
  'staged-modified': { label: 're-edit', className: 'fx-badge-modified' },
  conflicted: { label: 'conflict', className: 'fx-badge-conflict' },
  ignored: { label: 'ignored', className: 'fx-badge-ignored' },
  clean: { label: 'clean', className: 'fx-badge-clean' },
};

type PromptMode =
  | { kind: 'new-file' }
  | { kind: 'new-folder' }
  | { kind: 'rename'; target: string; isFolder: boolean }
  | null;

export function FileExplorer({
  state,
  selectedFile,
  lastEffect,
  editingPresence,
  onSelectFile,
  onCreateFile,
  onCreateFolder,
  onUploadFile,
  onRename,
  onDuplicate,
  onDelete,
  onCollapse,
  hideClose = false,
}: FileExplorerProps) {
  const [prompt, setPrompt] = useState<PromptMode>(null);
  const [draftName, setDraftName] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const files = Object.keys(state.working).sort();
  const folders = listAllFolders(state);

  function openPrompt(mode: PromptMode, initial = '') {
    setPrompt(mode);
    setDraftName(initial);
  }

  function handlePromptSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt) return;
    const trimmed = draftName.trim();
    if (!trimmed) return;

    if (prompt.kind === 'new-file') {
      onCreateFile(trimmed);
    } else if (prompt.kind === 'new-folder') {
      onCreateFolder(trimmed);
    } else if (prompt.kind === 'rename') {
      onRename(prompt.target, trimmed, prompt.isFolder);
    }
    setPrompt(null);
    setDraftName('');
  }

  async function readUploadedFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    for (const file of Array.from(fileList)) {
      const content = await file.text();
      onUploadFile(file.name, content);
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragActive(false);
    void readUploadedFiles(event.dataTransfer.files);
  }

  function isHiddenByCollapse(path: string): boolean {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const ancestor = parts.slice(0, i).join('/');
      if (collapsed[ancestor]) return true;
    }
    return false;
  }

  function getEffectClass(path: string): string {
    if (!lastEffect || !lastEffect.effect.paths.includes(path)) return '';
    if (lastEffect.effect.kind === 'created' || lastEffect.effect.kind === 'folder-created') {
      return 'fx-glow-created';
    }
    if (lastEffect.effect.kind === 'modified') return 'fx-glow-modified';
    if (lastEffect.effect.kind === 'renamed') return 'fx-glow-renamed';
    return '';
  }

  // Build ordered flat tree rows (folders and files sorted cleanly by path)
  const items: Array<{ kind: 'folder' | 'file'; path: string; depth: number }> = [];
  const allEntries = [
    ...folders.map((p) => ({ kind: 'folder' as const, path: p })),
    ...files.map((p) => ({ kind: 'file' as const, path: p })),
  ].sort((a, b) => {
    const aParts = a.path.split('/');
    const bParts = b.path.split('/');
    const len = Math.min(aParts.length, bParts.length);
    for (let i = 0; i < len; i += 1) {
      if (aParts[i] !== bParts[i]) {
        const aIsDir = i < aParts.length - 1 || a.kind === 'folder';
        const bIsDir = i < bParts.length - 1 || b.kind === 'folder';
        if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
        return aParts[i].localeCompare(bParts[i]);
      }
    }
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  for (const entry of allEntries) {
    if (isHiddenByCollapse(entry.path)) continue;
    items.push({ ...entry, depth: entry.path.split('/').length - 1 });
  }

  return (
    <aside
      className={`panel fx-card ${dragActive ? 'is-drag-active' : ''}`}
      aria-label="Working Folder file explorer"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragActive(false);
        }
      }}
      onDrop={handleDrop}
    >
      <div className="panel-header fx-header">
        <div className="fx-title-group">
          <strong>Files</strong>
          <span className="fx-meta">
            {files.length}/{MAX_REPO_FILES}
          </span>
        </div>

        <div className="fx-toolbar">
          <button
            type="button"
            className="btn-icon"
            title="New file (touch)"
            aria-label="New file"
            onClick={() => openPrompt({ kind: 'new-file' }, 'notes.txt')}
          >
            +
          </button>
          <button
            type="button"
            className="btn-icon"
            title="New folder (mkdir)"
            aria-label="New folder"
            onClick={() => openPrompt({ kind: 'new-folder' }, 'src')}
          >
            📁
          </button>
          <button
            type="button"
            className="btn-icon"
            title="Upload text files (drag & drop or browse)"
            aria-label="Upload file"
            onClick={() => fileInputRef.current?.click()}
          >
            ⇪
          </button>
          {!hideClose && onCollapse && (
            <button
              type="button"
              className="btn-icon"
              title="Collapse files panel"
              aria-label="Collapse files panel"
              onClick={onCollapse}
            >
              «
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept=".txt,.md,.js,.ts,.tsx,.jsx,.css,.html,.json,.yml,.yaml,.csv,.env,.gitignore,.py,.go,.rs,.sh"
            onChange={(e) => {
              void readUploadedFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="panel-body">

      {prompt && (
        <form className="fx-prompt" onSubmit={handlePromptSubmit}>
          <label className="fx-prompt-label" htmlFor="fx-name-input">
            {prompt.kind === 'new-file'
              ? 'New file path'
              : prompt.kind === 'new-folder'
                ? 'New folder path'
                : `Rename "${prompt.target}"`}
          </label>
          <input
            id="fx-name-input"
            className="mini-input fx-prompt-input"
            value={draftName}
            autoFocus
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setPrompt(null);
              }
            }}
            placeholder="e.g. src/hello.js"
          />
          <button type="submit" className="btn btn-sm btn-primary">
            {prompt.kind === 'rename' ? 'Rename' : 'Create'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setPrompt(null)}>
            Cancel
          </button>
        </form>
      )}

      {dragActive && (
        <div className="fx-drop-banner" role="status">
          Drop text files here to add them as untracked (plain text only, ≤ 100 KB)
        </div>
      )}

      <div className="fx-list" role="tree" aria-label="Repository files and folders">
        <AnimatePresence initial={false}>
          {items.map((item) => {
            const label = item.path.split('/').pop() ?? item.path;
            const indent = item.depth * 18;
            const effectClass = getEffectClass(item.path);

            if (item.kind === 'folder') {
              const isCollapsed = Boolean(collapsed[item.path]);
              return (
                <motion.div
                  key={`dir-${item.path}`}
                  layout
                  initial={{ opacity: 0, scale: 0.9, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.88, x: -16 }}
                  transition={{ duration: 0.24, ease: 'easeOut' }}
                  className={`fx-row fx-row-folder ${effectClass}`}
                  style={{ paddingLeft: 10 + indent }}
                  role="treeitem"
                  aria-expanded={!isCollapsed}
                >
                  <button
                    type="button"
                    className="fx-row-main fx-row-folder-btn"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [item.path]: !prev[item.path] }))
                    }
                  >
                    <span className="fx-icon" aria-hidden="true">
                      {isCollapsed ? '▸' : '▾'}
                    </span>
                    <span className="fx-name">{label}/</span>
                  </button>
                  <div className="fx-row-actions">
                    <button
                      type="button"
                      className="fx-act"
                      title={`Rename ${item.path}`}
                      aria-label={`Rename folder ${item.path}`}
                      onClick={() => openPrompt({ kind: 'rename', target: item.path, isFolder: true }, item.path)}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="fx-act fx-act-del"
                      title={`Delete ${item.path}`}
                      aria-label={`Delete folder ${item.path}`}
                      onClick={() => onDelete(item.path, true)}
                    >
                      Delete
                    </button>
                  </div>
                </motion.div>
              );
            }

            const status = getFileStatus(state, item.path);
            const badge = STATUS_BADGE[status];
            const bytes = getUtf8ByteLength(state.working[item.path] ?? '');
            const isSelected = selectedFile === item.path;

            return (
              <motion.div
                key={`file-${item.path}`}
                layout
                initial={{ opacity: 0, scale: 0.82, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.84, x: -18 }}
                transition={{
                  type: 'spring',
                  stiffness: 420,
                  damping: 26,
                  opacity: { duration: 0.22 },
                }}
                className={`fx-row fx-row-file ${isSelected ? 'is-selected' : ''} ${effectClass}`}
                style={{ paddingLeft: 10 + indent }}
                role="treeitem"
                aria-selected={isSelected}
              >
                <button
                  type="button"
                  className="fx-row-main"
                  onClick={() => onSelectFile(item.path)}
                  title={`Click to edit ${item.path} (${formatBytes(bytes)})`}
                >
                  <span className="fx-line-top">
                    <span className="fx-file-dot" aria-hidden="true" />
                    <span className="fx-name">{label}</span>
                    <span className="fx-size">{formatBytes(bytes)}</span>
                  </span>
                  <span className="fx-line-meta">
                    <span className={`fx-badge ${badge.className}`}>{badge.label}</span>
                    {(editingPresence?.[item.path] ?? []).map((editor) => (
                      <span
                        key={`${item.path}-${editor.playerName}`}
                        className="fx-editing-pill"
                        style={{ borderColor: editor.color, color: editor.color }}
                        title={
                          editor.playerName === 'You'
                            ? `You are editing ${item.path}`
                            : `${editor.playerName} is editing ${item.path}`
                        }
                      >
                        {editor.avatar ? `${editor.avatar} ` : ''}
                        {editor.playerName} editing
                      </span>
                    ))}
                  </span>
                </button>
                <div className="fx-row-actions">
                  <button
                    type="button"
                    className="fx-act"
                    title={`Rename ${item.path} (git mv)`}
                    aria-label={`Rename ${item.path}`}
                    onClick={() =>
                      openPrompt({ kind: 'rename', target: item.path, isFolder: false }, item.path)
                    }
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="fx-act"
                    title={`Duplicate ${item.path} (cp)`}
                    aria-label={`Duplicate ${item.path}`}
                    onClick={() => onDuplicate(item.path)}
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="fx-act fx-act-del"
                    title={`Delete ${item.path} (git rm)`}
                    aria-label={`Delete ${item.path}`}
                    onClick={() => onDelete(item.path, false)}
                  >
                    Delete
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      </div>
    </aside>
  );
}
