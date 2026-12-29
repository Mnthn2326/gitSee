import { MotionConfig } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { ExplanationBanner } from './components/ExplanationBanner';
import { GitBoard, type ActiveAnimation } from './components/GitBoard';
import { TerminalInput } from './components/TerminalInput';
import { createInitialState, runCommand, type EngineEvent, type GitState } from './engine';

interface BannerState {
  tone: 'idle' | 'success' | 'error';
  command: string | null;
  explanation: string;
  hint?: string;
}

const DEFAULT_BANNER: BannerState = {
  tone: 'idle',
  command: null,
  explanation:
    'Type `git add index.html` (or click a chip below) to watch a file snapshot slide from Working Folder into Staging.',
  hint: 'Git is simulated safely here. Try `git add .` too—watch what happens to `.env`!',
};

export function App() {
  const [gitState, setGitState] = useState<GitState>(() => createInitialState());
  const [banner, setBanner] = useState<BannerState>(DEFAULT_BANNER);
  const [slowMo, setSlowMo] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [animation, setAnimation] = useState<ActiveAnimation | null>(null);
  const [arrivedFiles, setArrivedFiles] = useState<string[]>([]);
  const [lastReplay, setLastReplay] = useState<{
    fromState: GitState;
    toState: GitState;
    events: EngineEvent[];
    command: string;
    explanation: string;
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);

  function clearTimers() {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }

  useEffect(() => clearTimers, []);

  function playEvents(
    fromState: GitState,
    toState: GitState,
    events: EngineEvent[],
    useSlowMo: boolean,
  ) {
    clearTimers();
    const copied = events.filter(
      (e): e is Extract<EngineEvent, { type: 'FILE_COPIED' }> => e.type === 'FILE_COPIED',
    );
    const hasIgnored = events.some((e) => e.type === 'FILE_IGNORED');

    if (copied.length === 0 && !hasIgnored) {
      setAnimation(null);
      setArrivedFiles([]);
      return;
    }

    runIdRef.current += 1;
    const id = runIdRef.current;
    const durationMs = useSlowMo ? 2400 : 780;
    const staggerMs = useSlowMo ? 550 : 160;

    setArrivedFiles([]);
    setAnimation({ id, fromState, toState, events });

    copied.forEach((event, idx) => {
      const t = window.setTimeout(() => {
        setArrivedFiles((prev) => (prev.includes(event.file) ? prev : [...prev, event.file]));
      }, idx * staggerMs + durationMs);
      timersRef.current.push(t);
    });

    const totalMs =
      copied.length > 0
        ? (copied.length - 1) * staggerMs + durationMs + 320
        : useSlowMo
          ? 1200
          : 550;

    const doneTimer = window.setTimeout(() => {
      setAnimation((current) => (current?.id === id ? null : current));
      setArrivedFiles([]);
    }, totalMs);
    timersRef.current.push(doneTimer);
  }

  function handleCommand(rawInput: string) {
    const trimmed = rawInput.trim();
    if (!trimmed) return;

    const result = runCommand(gitState, trimmed);
    setHistory((prev) => [...prev, trimmed]);

    if (result.ok) {
      const prevState = gitState;
      setGitState(result.newState);
      setBanner({
        tone: 'success',
        command: result.command,
        explanation: result.explanation,
      });
      setLastReplay({
        fromState: prevState,
        toState: result.newState,
        events: result.events,
        command: result.command,
        explanation: result.explanation,
      });
      playEvents(prevState, result.newState, result.events, slowMo);
    } else {
      setBanner({
        tone: 'error',
        command: result.command || null,
        explanation: result.error.message,
        hint: result.error.hint,
      });
      // Still animate FILE_IGNORED bounce if e.g. `git add .env` was typed!
      if (result.events.some((e) => e.type === 'FILE_IGNORED')) {
        playEvents(gitState, gitState, result.events, slowMo);
      }
    }
  }

  function handleReplay() {
    if (!lastReplay) return;
    setBanner({
      tone: 'success',
      command: lastReplay.command,
      explanation: `Replaying: ${lastReplay.explanation}`,
    });
    playEvents(lastReplay.fromState, lastReplay.toState, lastReplay.events, slowMo);
  }

  function handleReset() {
    clearTimers();
    setGitState(createInitialState());
    setAnimation(null);
    setArrivedFiles([]);
    setLastReplay(null);
    setBanner(DEFAULT_BANNER);
  }

  const isAnimating = animation !== null;

  return (
    <MotionConfig reducedMotion="user">
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              GC
            </div>
            <div>
              <h1>
                Git Crew <span className="scope-pill">git add slice</span>
              </h1>
              <p>See every simulated command move across the five Git zones</p>
            </div>
          </div>

          <div className="toolbar" role="toolbar" aria-label="Animation controls">
            <button
              type="button"
              className="btn"
              onClick={handleReplay}
              disabled={!lastReplay}
              title="Replay the last git add animation"
            >
              ↻ Replay
            </button>
            <button
              type="button"
              className={`btn ${slowMo ? 'btn-active' : ''}`}
              onClick={() => setSlowMo((prev) => !prev)}
              aria-pressed={slowMo}
              title="Slow down the sliding card animation to 0.3× speed"
            >
              {slowMo ? 'Slow-mo: ON (0.3×)' : 'Slow-mo: OFF'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={handleReset}
              title="Reset files back to the starting demo state"
            >
              Reset
            </button>
          </div>
        </header>

        <section className="board-card" aria-label="Git Crew five-zone visual board">
          <div className="board-header">
            <span className="board-caption">Five-Zone Repository Board</span>
            <span
              className={`speed-badge ${isAnimating ? 'is-playing' : slowMo ? 'is-slow' : ''}`}
            >
              {isAnimating
                ? slowMo
                  ? 'Animating · Slow-mo 0.3×'
                  : 'Animating · 1× speed'
                : slowMo
                  ? 'Speed: Slow-mo 0.3×'
                  : 'Speed: Normal 1×'}
            </span>
          </div>

          <GitBoard
            displayState={gitState}
            animation={animation}
            slowMo={slowMo}
            arrivedFiles={arrivedFiles}
          />
        </section>

        <ExplanationBanner
          tone={banner.tone}
          command={banner.command}
          explanation={banner.explanation}
          hint={banner.hint}
        />

        <TerminalInput onSubmitCommand={handleCommand} history={history} />
      </main>
    </MotionConfig>
  );
}
