import { useEffect, useState } from 'react';

interface FileEditorProps {
  file: string;
  content: string;
  onSave: (file: string, nextContent: string) => void;
  onClose: () => void;
}

function mergeBothSides(raw: string): string {
  const lines = raw.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if (
      line.startsWith('<<<<<<<') ||
      line.startsWith('=======') ||
      line.startsWith('>>>>>>>')
    ) {
      continue;
    }
    if (!out.includes(line) || line.trim() === '') {
      out.push(line);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

export function FileEditor({ file, content, onSave, onClose }: FileEditorProps) {
  const [draft, setDraft] = useState(content);
  const hasConflict =
    draft.includes('<<<<<<<') || draft.includes('=======') || draft.includes('>>>>>>>');

  useEffect(() => {
    setDraft(content);
  }, [file, content]);

  return (
    <section className="editor-card" aria-label={`Editing ${file}`}>
      <div className="editor-header">
        <div>
          <strong>Editing {file}</strong>
          <span className="editor-sub">
            {hasConflict
              ? 'Conflict markers detected — remove them or click Keep both lines.'
              : 'Changes save directly to your Working Folder.'}
          </span>
        </div>
        <div className="editor-actions">
          {hasConflict && (
            <button
              type="button"
              className="btn btn-sm btn-active"
              onClick={() => setDraft((prev) => mergeBothSides(prev))}
            >
              Keep both lines
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onSave(file, draft)}
          >
            Save to Working Folder
          </button>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <textarea
        className="editor-textarea"
        aria-label={`File contents for ${file}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={5}
        spellCheck={false}
      />
    </section>
  );
}
