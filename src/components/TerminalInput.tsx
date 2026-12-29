import { useState, type FormEvent, type KeyboardEvent } from 'react';

interface TerminalInputProps {
  onSubmitCommand: (command: string) => void;
  disabled?: boolean;
  history: string[];
}

const QUICK_COMMANDS = [
  { label: 'git status', warn: false },
  { label: 'git add index.html', warn: false },
  { label: 'git commit -m "Add home"', warn: false },
  { label: 'git switch -c feat', warn: false },
  { label: 'git stash', warn: false },
  { label: 'git push', warn: false },
  { label: 'git add .env', warn: true },
];

export function TerminalInput({ onSubmitCommand, disabled = false, history }: TerminalInputProps) {
  const [value, setValue] = useState('git add index.html');
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value.trim() || disabled) return;
    onSubmitCommand(value);
    setValue('');
    setHistoryIndex(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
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

  return (
    <section className="terminal-card" aria-label="Simulated Git terminal">
      <form className="terminal-form" onSubmit={handleSubmit}>
        <span className="terminal-prompt" aria-hidden="true">
          $
        </span>
        <input
          className="terminal-input"
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setHistoryIndex(null);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Type any v1 Git command or gh pr command…"
          aria-label="Git command input"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
        />
        <button className="btn btn-primary" type="submit" disabled={disabled}>
          Run
        </button>
      </form>
      <div className="chips-row">
        <span className="chips-label">Try:</span>
        {QUICK_COMMANDS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            className={`chip ${chip.warn ? 'chip-warn' : ''}`}
            onClick={() => {
              setValue(chip.label);
              setHistoryIndex(null);
              if (!disabled) {
                onSubmitCommand(chip.label);
              }
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </section>
  );
}
