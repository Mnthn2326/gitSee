import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  COMMAND_REGISTRY,
  FUTURE_COMMANDS,
  FUTURE_SECTION_TITLE,
} from '../engine';

interface ManualPanelProps {
  open: boolean;
  onClose: () => void;
  onTryCommand: (example: string) => void;
}

export function ManualPanel({ open, onClose, onTryCommand }: ManualPanelProps) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const normalized = query.trim().toLowerCase();

  const matchingImplemented = useMemo(() => {
    if (!normalized) return COMMAND_REGISTRY;
    return COMMAND_REGISTRY.filter(
      (entry) =>
        entry.name.toLowerCase().includes(normalized) ||
        entry.syntax.toLowerCase().includes(normalized) ||
        entry.summary.toLowerCase().includes(normalized) ||
        entry.category.toLowerCase().includes(normalized) ||
        entry.binary.toLowerCase().includes(normalized),
    );
  }, [normalized]);

  const matchingFuture = useMemo(() => {
    if (!normalized) return FUTURE_COMMANDS;
    return FUTURE_COMMANDS.filter(
      (entry) =>
        entry.name.toLowerCase().includes(normalized) ||
        entry.syntax.toLowerCase().includes(normalized) ||
        entry.summary.toLowerCase().includes(normalized) ||
        entry.binary.toLowerCase().includes(normalized),
    );
  }, [normalized]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="drawer-backdrop manual-backdrop"
          onClick={onClose}
        >
          <motion.aside
            className="panel manual-panel"
            role="dialog"
            aria-modal="true"
            aria-label="GitSee command manual"
            initial={{ x: '100%', opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.7 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header manual-header">
              <strong>Command Manual ({COMMAND_REGISTRY.length})</strong>
              <button
                type="button"
                className="btn-icon"
                onClick={onClose}
                aria-label="Close manual"
              >
                ×
              </button>
            </div>

            <div className="manual-search-wrap">
              <input
                ref={searchRef}
                type="search"
                className="mini-input full-w"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search commands (e.g. merge, stash, pr)…"
                aria-label="Search command manual"
              />
            </div>

            <div className="panel-body">
              <div className="stack-section">
                <span className="section-label">
                  Implemented commands ({matchingImplemented.length})
                </span>
                {matchingImplemented.length === 0 ? (
                  <p className="muted-sm">No implemented commands match "{query}".</p>
                ) : (
                  <ul className="manual-list">
                    {matchingImplemented.map((entry) => (
                      <li key={entry.id} className="manual-card">
                        <div className="stack-row-between">
                          <code className="manual-syntax">{entry.syntax}</code>
                          <span className="manual-cat">{entry.category}</span>
                        </div>
                        <p className="manual-summary">{entry.summary}</p>
                        <div className="manual-example-row">
                          <code className="manual-example">$ {entry.example}</code>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => onTryCommand(entry.example)}
                          >
                            Try it
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="stack-section manual-future-section">
                <h2 className="manual-future-title">{FUTURE_SECTION_TITLE}</h2>
                {matchingFuture.length === 0 ? (
                  <p className="muted-sm">No future commands match "{query}".</p>
                ) : (
                  <ul className="manual-list">
                    {matchingFuture.map((entry) => (
                      <li key={entry.id} className="manual-card is-future">
                        <div className="stack-row-between">
                          <code className="manual-syntax">{entry.syntax}</code>
                          <span className="manual-tier">{entry.tier}</span>
                        </div>
                        <p className="manual-summary">{entry.summary}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
