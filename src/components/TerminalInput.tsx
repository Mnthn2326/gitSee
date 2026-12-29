import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';

export interface TerminalLogEntry {
  id: string;
  command: string;
  output: string;
  tone: 'success' | 'error' | 'info';
}

interface TerminalInputProps {
  onSubmitCommand: (command: string) => void;
  disabled?: boolean;
  history: string[];
  outputLog: TerminalLogEntry[];
  completionFiles: string[];
  branches: string[];
  prefill?: { id: number; text: string } | null;
}

const COMMAND_SUGGESTIONS = [
  'git init',
  'git status',
  'git diff',
  'git add .',
  'git add ',
  'git commit -m "',
  'git log --oneline',
  'git branch ',
  'git switch ',
  'git switch -c ',
  'git merge ',
  'git restore ',
  'git restore --staged ',
  'git stash',
  'git stash pop',
  'git stash apply',
  'git stash list',
  'git stash drop',
  'git remote add origin ',
  'git clone ',
  'git fetch',
  'git pull',
  'git push',
  'git push -u origin ',
  'git config user.name "',
  'git config user.email "',
  'gh repo create ',
  'gh pr create --title "',
  'gh pr review ',
  'gh pr merge ',
  'gh pr resolve ',
];

function computeTabCompletion(
  input: string,
  files: string[],
  branches: string[],
): string | null {
  const trimmedStart = input.trimStart();
  if (!trimmedStart) return 'git status';

  // Complete file path arguments for add/restore/diff
  if (/^git\s+(add|restore|diff)(\s+--staged)?\s+/.test(trimmedStart)) {
    const parts = trimmedStart.split(/\s+/);
    const partial = parts[parts.length - 1] ?? '';
    const match = files.find((f) => f.startsWith(partial) && f !== partial);
    if (match) {
      parts[parts.length - 1] = match;
      return parts.join(' ');
    }
  }

  // Complete branch names for switch/merge
  if (/^git\s+(switch|merge)\s+/.test(trimmedStart)) {
    const parts = trimmedStart.split(/\s+/);
    const partial = parts[parts.length - 1] ?? '';
    const match = branches.find((b) => b.startsWith(partial) && b !== partial);
    if (match) {
      parts[parts.length - 1] = match;
      return parts.join(' ');
    }
  }

  // Complete command prefix
  const lower = trimmedStart.toLowerCase();
  const match = COMMAND_SUGGESTIONS.find(
    (cmd) => cmd.toLowerCase().startsWith(lower) && cmd.toLowerCase() !== lower,
  );
  return match ?? null;
}

export function TerminalInput({
  onSubmitCommand,
  disabled = false,
  history,
  outputLog,
  completionFiles,
  branches,
  prefill = null,
}: TerminalInputProps) {
  const [value, setValue] = useState('');
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [outputOpen, setOutputOpen] = useState(true);
  const [outputHeight, setOutputHeight] = useState(96);
  const dragStartRef = useRef<{ y: number; h: number } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setValue(prefill.text);
    setHistoryIndex(null);
    inputRef.current?.focus();
  }, [prefill?.id, prefill?.text]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value.trim() || disabled) return;
    onSubmitCommand(value);
    setValue('');
    setHistoryIndex(null);
    if (!outputOpen) setOutputOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Tab') {
      const completed = computeTabCompletion(value, completionFiles, branches);
      if (completed) {
        event.preventDefault();
        setValue(completed);
      }
      return;
    }

    if (history.length === 0) return;

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIdx = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIdx);
      setValue(history[nextIdx]);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex === null) return;
      if (historyIndex >= history.length - 1) {
        setHistoryIndex(null);
        setValue('');
      } else {
        const nextIdx = historyIndex + 1;
        setHistoryIndex(nextIdx);
        setValue(history[nextIdx]);
      }
    }
  }

  function handleResizeStart(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = { y: event.clientY, h: outputHeight };
  }

  function handleResizeMove(event: PointerEvent<HTMLButtonElement>) {
    if (!dragStartRef.current) return;
    const delta = dragStartRef.current.y - event.clientY;
    const nextH = Math.max(48, Math.min(280, dragStartRef.current.h + delta));
    setOutputHeight(nextH);
    if (!outputOpen) setOutputOpen(true);
  }

  function handleResizeEnd() {
    dragStartRef.current = null;
  }

  return (
    <section className="terminal-dock" aria-label="Simulated Git terminal">
      <div className="terminal-resize-bar">
        <button
          type="button"
          className="terminal-grip"
          aria-label="Drag to resize terminal output"
          title="Drag to resize output"
          onPointerDown={handleResizeStart}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeEnd}
          onPointerCancel={handleResizeEnd}
        />
        <button
          type="button"
          className="terminal-toggle"
          onClick={() => setOutputOpen((prev) => !prev)}
          aria-expanded={outputOpen}
        >
          {outputOpen ? '▾ Output' : '▸ Output'}
        </button>
      </div>

      {outputOpen && (
        <div
          className="terminal-output"
          style={{ height: outputHeight }}
          role="log"
          aria-live="polite"
        >
          {outputLog.length === 0 ? (
            <div className="term-line term-muted">
              Type a Git command below. Press ↑/↓ for history, Tab to autocomplete.
            </div>
          ) : (
            outputLog.slice(-20).map((item) => (
              <div key={item.id} className={`term-entry term-${item.tone}`}>
                <div className="term-cmd">$ {item.command}</div>
                <div className="term-out">{item.output.replace(/`/g, '')}</div>
              </div>
            ))
          )}
        </div>
      )}

      <form className="terminal-form" onSubmit={handleSubmit}>
        <span className="terminal-prompt" aria-hidden="true">
          &gt;
        </span>
        <input
          ref={inputRef}
          className="terminal-input"
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setHistoryIndex(null);
          }}
          onKeyDown={handleKeyDown}
          placeholder="git status (Tab completes)"
          aria-label="Git command input"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
        />
        <button className="btn btn-primary btn-sm" type="submit" disabled={disabled}>
          Run
        </button>
      </form>
    </section>
  );
}
