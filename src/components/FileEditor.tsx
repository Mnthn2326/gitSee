import { useEffect, useRef, useState } from 'react';
import { MAX_FILE_SIZE_BYTES, formatBytes, getUtf8ByteLength } from '../engine/fileOps';

interface FileEditorProps {
  file: string;
  content: string;
  onSave: (file: string, nextContent: string) => void;
  onClose: () => void;
}

function resolveConflicts(raw: string, mode: 'head' | 'incoming' | 'both'): string {
  const lines = raw.split('\n');
  const out: string[] = [];
  let section: 'normal' | 'head' | 'incoming' = 'normal';

  for (const line of lines) {
    if (line.startsWith('<<<<<<<')) {
      section = 'head';
      continue;
    }
    if (line.startsWith('=======') && section === 'head') {
      section = 'incoming';
      continue;
    }
    if (line.startsWith('>>>>>>>') && section !== 'normal') {
      section = 'normal';
      continue;
    }

    if (section === 'normal') {
      out.push(line);
    } else if (section === 'head' && (mode === 'head' || mode === 'both')) {
      out.push(line);
    } else if (section === 'incoming' && (mode === 'incoming' || mode === 'both')) {
      out.push(line);
    }
  }

  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

export function FileEditor({ file, content, onSave, onClose }: FileEditorProps) {
  const [draft, setDraft] = useState(content);
  const gutterRef = useRef<HTMLPreElement | null>(null);

  const hasConflict =
    draft.includes('<<<<<<<') || draft.includes('=======') || draft.includes('>>>>>>>');

  useEffect(() => {
    setDraft(content);
  }, [file, content]);

  const lines = draft.split('\n');
  const lineNumbers = lines.map((_, idx) => String(idx + 1)).join('\n');
  const bytes = getUtf8ByteLength(draft);
  const overLimit = bytes > MAX_FILE_SIZE_BYTES;
  const dirty = draft !== content;

  return (
    <section className="editor-card" aria-label={`Plain text editor for ${file}`}>
      <div className="editor-header">
        <div>
          <div className="editor-title-row">
            <strong>{file}</strong>
            <span className={`fx-meta ${overLimit ? 'is-over-limit' : ''}`}>
              {lines.length} line{lines.length === 1 ? '' : 's'} · {formatBytes(bytes)} / 100 KB ·
              plain text
            </span>
          </div>
          <span className="editor-sub">
            {hasConflict
              ? 'Conflict markers detected — pick a resolution or edit the lines directly.'
              : dirty
                ? 'Unsaved edits — click Save (or Ctrl/Cmd+S) to update your Working Folder.'
                : 'Edits stay private to you until you commit and push.'}
          </span>
        </div>

        <div className="editor-actions">
          {hasConflict && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDraft((prev) => resolveConflicts(prev, 'head'))}
              >
                Keep HEAD
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDraft((prev) => resolveConflicts(prev, 'incoming'))}
              >
                Keep incoming
              </button>
              <button
                type="button"
                className="btn btn-sm btn-active"
                onClick={() => setDraft((prev) => resolveConflicts(prev, 'both'))}
              >
                Keep both lines
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={overLimit}
            onClick={() => onSave(file, draft)}
          >
            Save
          </button>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      <div className="editor-surface">
        <pre ref={gutterRef} className="editor-gutter" aria-hidden="true">
          {lineNumbers}
        </pre>
        <textarea
          className="editor-textarea editor-textarea-lined"
          aria-label={`File contents for ${file}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onScroll={(e) => {
            if (gutterRef.current) {
              gutterRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
              e.preventDefault();
              if (!overLimit) onSave(file, draft);
            }
            if (e.key === 'Escape') {
              onClose();
            }
          }}
          rows={Math.min(12, Math.max(5, lines.length + 1))}
          spellCheck={false}
        />
      </div>
    </section>
  );
}
