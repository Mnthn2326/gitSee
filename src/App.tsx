import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExplanationBanner } from './components/ExplanationBanner';
import { FileEditor } from './components/FileEditor';
import { FileExplorer } from './components/FileExplorer';
import { GitBoard, type ActiveAnimation } from './components/GitBoard';
import { RoomBar } from './components/RoomBar';
import { TerminalInput } from './components/TerminalInput';
import { createInitialState, runCommand, type EngineEvent, type GitState } from './engine';
import {
  createFile,
  createFolder,
  deletePath,
  duplicateFile,
  renamePath,
  saveFileContent,
  uploadTextFile,
  type FileOpEffect,
  type FileOpResult,
} from './engine/fileOps';
import { applyChaosTeammateEdit, getQuestProgress } from './engine/quests';
import {
  applyRoomMessage,
  createRoomState,
  pickPlayerColor,
  withSyncedRemote,
  type RoomPlayer,
  type RoomState,
} from './engine/room';
import { sanitizePlayerName, sanitizeRoomCode } from './engine/sanitize';
import { createBroadcastTransport, type RoomTransport } from './multiplayer/transport';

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
    'Try `git status`, `git add index.html`, `git commit -m "Add home"`, `git switch -c feat`, `git stash`, or `git push`.',
  hint: 'All v1 Git commands & GitHub `gh` PR actions animate across the five zones—simulated safely with no shell execution.',
};

function makeSelfId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return `p-${Math.random().toString(36).slice(2, 10)}`;
}

function readUrlJoinParams(): { roomCode: string | null; playerName: string | null } {
  if (typeof window === 'undefined') return { roomCode: null, playerName: null };
  const params = new URLSearchParams(window.location.search);
  const rawRoom = params.get('room');
  const rawPlayer = params.get('player');
  const room = rawRoom ? sanitizeRoomCode(rawRoom) : null;
  const player = rawPlayer ? sanitizePlayerName(rawPlayer, '') || null : null;
  return { roomCode: room, playerName: player };
}

function hasConflictMarkers(state: GitState): boolean {
  return (
    Boolean(state.mergeInProgress?.conflictedFiles.length) ||
    Object.values(state.working).some(
      (c) => c.includes('<<<<<<<') || c.includes('=======') || c.includes('>>>>>>>'),
    )
  );
}

export function App() {
  const [gitState, setGitState] = useState<GitState>(() => createInitialState());
  const [banner, setBanner] = useState<BannerState>(DEFAULT_BANNER);
  const [slowMo, setSlowMo] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [animation, setAnimation] = useState<ActiveAnimation | null>(null);
  const [arrivedFiles, setArrivedFiles] = useState<string[]>([]);
  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [lastFileEffect, setLastFileEffect] = useState<{ id: number; effect: FileOpEffect } | null>(
    null,
  );
  const [localConflictSeen, setLocalConflictSeen] = useState(false);
  const [localResolvedAfterConflict, setLocalResolvedAfterConflict] = useState(false);

  const [selfId] = useState<string>(makeSelfId);
  const [selfName, setSelfName] = useState<string>('Asha');
  const [room, setRoom] = useState<RoomState | null>(null);

  const [lastReplay, setLastReplay] = useState<{
    fromState: GitState;
    toState: GitState;
    events: EngineEvent[];
    command: string;
    explanation: string;
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);
  const transportRef = useRef<RoomTransport | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const gitStateRef = useRef<GitState>(gitState);
  const selfNameRef = useRef<string>(selfName);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    gitStateRef.current = gitState;
  }, [gitState]);

  useEffect(() => {
    selfNameRef.current = selfName;
  }, [selfName]);

  function clearTimers() {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }

  useEffect(() => {
    const onBeforeUnload = () => {
      if (transportRef.current && roomRef.current) {
        transportRef.current.send({
          type: 'LEAVE',
          roomCode: roomRef.current.code,
          playerId: selfId,
          timestamp: Date.now(),
        });
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearTimers();
    };
  }, [selfId]);

  const leaveRoom = useCallback(() => {
    if (transportRef.current && roomRef.current) {
      transportRef.current.send({
        type: 'LEAVE',
        roomCode: roomRef.current.code,
        playerId: selfId,
        timestamp: Date.now(),
      });
    }
    transportRef.current?.close();
    transportRef.current = null;
    roomRef.current = null;
    setRoom(null);
  }, [selfId]);

  const joinRoom = useCallback(
    (roomCode: string, playerName: string) => {
      const normalized = sanitizeRoomCode(roomCode);
      const safeName = sanitizePlayerName(playerName, '');
      if (!normalized || !safeName) return;
      if (roomRef.current?.code === normalized && transportRef.current) return;

      transportRef.current?.close();

      const now = Date.now();
      const player: RoomPlayer = {
        id: selfId,
        name: safeName,
        color: pickPlayerColor(safeName),
        branch: gitStateRef.current.headBranch,
        lastSeenAt: now,
      };
      setSelfName(player.name);

      const initialRoom = createRoomState(normalized, gitStateRef.current.remote, player);
      roomRef.current = initialRoom;
      setRoom(initialRoom);

      const transport = createBroadcastTransport(normalized);
      transportRef.current = transport;

      transport.subscribe((msg) => {
        if (msg.type === 'REQUEST_SYNC') {
          if (roomRef.current) {
            transport.send({ type: 'STATE_SYNC', roomCode: normalized, room: roomRef.current });
          }
          return;
        }
        setRoom((prev) => {
          if (!prev) return prev;
          const next = applyRoomMessage(prev, msg);
          roomRef.current = next;
          // Sync remote into local repo cleanly whenever a teammate updates the shared Remote
          if (next.remote !== prev.remote) {
            setGitState((localPrev) => withSyncedRemote(localPrev, next.remote));
          }
          return next;
        });
        if (msg.type === 'JOIN' && roomRef.current) {
          transport.send({ type: 'STATE_SYNC', roomCode: normalized, room: roomRef.current });
        }
      });

      transport.send({ type: 'JOIN', roomCode: normalized, player });
      transport.send({ type: 'REQUEST_SYNC', roomCode: normalized, fromPlayerId: selfId });

      setBanner({
        tone: 'success',
        command: `room ${normalized}`,
        explanation: `Joined Crew Room ${normalized} as ${player.name}. Commands that touch origin sync live across all open tabs!`,
      });
    },
    [selfId],
  );

  // Auto-join room from URL parameters (?room=CREW42&player=Maya)
  useEffect(() => {
    const { roomCode, playerName } = readUrlJoinParams();
    if (roomCode) {
      joinRoom(roomCode, playerName || `Player-${selfId.slice(0, 3)}`);
    }
  }, [joinRoom, selfId]);

  function broadcastUpdate(params: {
    nextState: GitState;
    command: string;
    summary: string;
    kind: 'command' | 'conflict' | 'error' | 'system' | 'quest';
    conflictSeen?: boolean;
    resolvedAfterConflict?: boolean;
  }) {
    const activeRoom = roomRef.current;
    const transport = transportRef.current;
    if (!activeRoom || !transport) return;

    const now = Date.now();
    const player: RoomPlayer = {
      id: selfId,
      name: selfNameRef.current,
      color: pickPlayerColor(selfNameRef.current),
      branch: params.nextState.headBranch,
      lastCommand: params.command,
      lastSeenAt: now,
    };

    const msg = {
      type: 'COMMAND_SYNC' as const,
      roomCode: activeRoom.code,
      player,
      remote: params.nextState.remote,
      conflictSeen: params.conflictSeen,
      resolvedAfterConflict: params.resolvedAfterConflict,
      entry: {
        id: `${selfId}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        playerId: selfId,
        playerName: player.name,
        color: player.color,
        command: params.command,
        summary: params.summary,
        kind: params.kind,
        timestamp: now,
      },
    };

    const updated = applyRoomMessage(activeRoom, msg);
    roomRef.current = updated;
    setRoom(updated);
    transport.send(msg);
  }

  function playEvents(
    fromState: GitState,
    toState: GitState,
    events: EngineEvent[],
    useSlowMo: boolean,
  ) {
    clearTimers();
    const animatable = events.filter((e) => e.type !== 'ERROR');
    if (animatable.length === 0) {
      setAnimation(null);
      setArrivedFiles([]);
      return;
    }

    const copied = animatable.filter(
      (e): e is Extract<EngineEvent, { type: 'FILE_COPIED' }> => e.type === 'FILE_COPIED',
    );

    runIdRef.current += 1;
    const id = runIdRef.current;
    const durationMs = useSlowMo ? 2400 : 780;
    const staggerMs = useSlowMo ? 550 : 160;

    setArrivedFiles([]);
    setAnimation({ id, fromState, toState, events: animatable });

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
          ? 2700
          : 1200;

    const doneTimer = window.setTimeout(() => {
      setAnimation((current) => (current?.id === id ? null : current));
      setArrivedFiles([]);
    }, totalMs);
    timersRef.current.push(doneTimer);
  }

  function handleCommand(rawInput: string) {
    const trimmed = rawInput.trim();
    if (!trimmed) return;

    const prevState = gitStateRef.current;
    const result = runCommand(prevState, trimmed);
    setHistory((prev) => [...prev, trimmed]);

    if (result.ok) {
      const conflictEvent = result.events.find(
        (e): e is Extract<EngineEvent, { type: 'MERGE_CONFLICT' }> => e.type === 'MERGE_CONFLICT',
      );
      const syncedPush = result.events.some(
        (e) => e.type === 'COMMITS_SYNCED' && e.direction === 'push' && !e.rejected,
      );
      const hadConflict = localConflictSeen || Boolean(roomRef.current?.conflictSeen);
      const nowClean = !hasConflictMarkers(result.newState);
      const resolvedNow = Boolean(syncedPush && hadConflict && nowClean);

      if (conflictEvent) {
        setLocalConflictSeen(true);
        setEditingFile(conflictEvent.files[0] ?? 'README.md');
      }
      if (resolvedNow) {
        setLocalResolvedAfterConflict(true);
      }

      setGitState(result.newState);
      gitStateRef.current = result.newState;
      setBanner({
        tone: conflictEvent ? 'error' : 'success',
        command: result.command,
        explanation: result.explanation,
        hint: conflictEvent
          ? 'Open the editor below, remove conflict markers, then run `git add README.md`, `git commit -m "Resolve"`, and `git push`.'
          : undefined,
      });
      setLastReplay({
        fromState: prevState,
        toState: result.newState,
        events: result.events,
        command: result.command,
        explanation: result.explanation,
      });
      playEvents(prevState, result.newState, result.events, slowMo);

      broadcastUpdate({
        nextState: result.newState,
        command: result.command,
        summary: conflictEvent
          ? `${selfNameRef.current} hit a merge conflict!`
          : resolvedNow
            ? `${selfNameRef.current} resolved & pushed ${result.newState.headBranch}!`
            : `${selfNameRef.current} ran ${result.command}`,
        kind: conflictEvent ? 'conflict' : resolvedNow ? 'quest' : 'command',
        conflictSeen: Boolean(conflictEvent),
        resolvedAfterConflict: resolvedNow,
      });
    } else {
      setBanner({
        tone: 'error',
        command: result.command || null,
        explanation: result.error.message,
        hint: result.error.hint,
      });
      if (result.events.some((e) => e.type !== 'ERROR')) {
        playEvents(prevState, prevState, result.events, slowMo);
      }
      broadcastUpdate({
        nextState: prevState,
        command: result.command,
        summary: `${selfNameRef.current} blocked on ${result.command}`,
        kind: 'error',
      });
    }
  }

  const fileEffectIdRef = useRef(0);

  function applyFileOp(result: FileOpResult) {
    if (!result.ok) {
      setBanner({
        tone: 'error',
        command: null,
        explanation: result.error.message,
        hint: result.error.hint,
      });
      return;
    }

    // Edits in Working Folder stay private to this player until they commit and push.
    setGitState(result.newState);
    gitStateRef.current = result.newState;
    fileEffectIdRef.current += 1;
    const effectId = fileEffectIdRef.current;
    setLastFileEffect({ id: effectId, effect: result.effect });
    window.setTimeout(() => {
      setLastFileEffect((cur) => (cur?.id === effectId ? null : cur));
    }, 1500);

    if (result.selectedFile !== undefined) {
      setEditingFile(result.selectedFile);
    }

    setBanner({
      tone: 'success',
      command: result.commandHint,
      explanation: result.explanation,
      hint: `Terminal equivalent: \`${result.commandHint}\` (private to your Working Folder until commit & push).`,
    });
  }

  function handleSaveFile(file: string, nextContent: string) {
    applyFileOp(saveFileContent(gitStateRef.current, file, nextContent));
  }

  function handleChaosEdit() {
    const prevState = gitStateRef.current;
    const nextRemote = applyChaosTeammateEdit(prevState.remote, 'ChaosBot');
    const nextState = withSyncedRemote(prevState, nextRemote);
    setGitState(nextState);
    gitStateRef.current = nextState;

    const chaosEvent: EngineEvent = {
      type: 'COMMITS_SYNCED',
      direction: 'push',
      branch: 'main',
      commitIds: [nextRemote.branches.main],
    };
    playEvents(prevState, nextState, [chaosEvent], slowMo);
    setBanner({
      tone: 'error',
      command: 'chaos teammate edit',
      explanation:
        'Chaos Event! A teammate pushed a competing edit to `README.md` on `origin/main`.',
      hint: 'Edit `README.md`, commit locally, then try `git push` or `git pull` to see the real conflict!',
    });

    broadcastUpdate({
      nextState,
      command: 'chaos',
      summary: 'ChaosBot pushed a competing edit to main!',
      kind: 'conflict',
    });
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
    const fresh = createInitialState();
    setGitState(fresh);
    gitStateRef.current = fresh;
    setAnimation(null);
    setArrivedFiles([]);
    setLastReplay(null);
    setEditingFile(null);
    setLastFileEffect(null);
    setLocalConflictSeen(false);
    setLocalResolvedAfterConflict(false);
    setBanner(DEFAULT_BANNER);
  }

  const conflictActive = hasConflictMarkers(gitState);
  const isAnimating = animation !== null;

  const quest = useMemo(
    () =>
      getQuestProgress({
        localState: gitState,
        remoteState: room?.remote ?? gitState.remote,
        conflictSeen: localConflictSeen || Boolean(room?.conflictSeen),
        resolvedAfterConflict:
          localResolvedAfterConflict || Boolean(room?.resolvedAfterConflict),
      }),
    [gitState, room, localConflictSeen, localResolvedAfterConflict],
  );

  return (
    <MotionConfig reducedMotion="user">
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              GS
            </div>
            <div>
              <h1>
                GitSee <span className="scope-pill">v1 animations</span>
              </h1>
              <p>See every simulated Git &amp; GitHub command move across the five zones</p>
            </div>
          </div>

          <div className="toolbar" role="toolbar" aria-label="Animation controls">
            <button
              type="button"
              className="btn"
              onClick={handleReplay}
              disabled={!lastReplay}
              title="Replay the last command animation"
            >
              ↻ Replay
            </button>
            <button
              type="button"
              className={`btn ${slowMo ? 'btn-active' : ''}`}
              onClick={() => setSlowMo((prev) => !prev)}
              aria-pressed={slowMo}
              title="Slow down animations to 0.3× speed"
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

        <RoomBar
          room={room}
          selfId={selfId}
          quest={quest}
          onJoinRoom={joinRoom}
          onLeaveRoom={leaveRoom}
          onChaosEdit={handleChaosEdit}
          onOpenEditor={(file) => setEditingFile(file)}
          hasConflict={conflictActive}
        />

        <section className="board-card" aria-label="GitSee five-zone visual board">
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
            onSelectFile={(file) => setEditingFile(file)}
          />
        </section>

        <div className={`workspace-grid ${editingFile ? 'has-editor' : ''}`}>
          <FileExplorer
            state={gitState}
            selectedFile={editingFile}
            lastEffect={lastFileEffect}
            onSelectFile={(file) => setEditingFile(file)}
            onCreateFile={(path) => applyFileOp(createFile(gitStateRef.current, path, ''))}
            onCreateFolder={(path) => applyFileOp(createFolder(gitStateRef.current, path))}
            onUploadFile={(name, content) =>
              applyFileOp(uploadTextFile(gitStateRef.current, name, content))
            }
            onRename={(oldPath, newPath, isFolder) =>
              applyFileOp(renamePath(gitStateRef.current, oldPath, newPath, isFolder))
            }
            onDuplicate={(path) => applyFileOp(duplicateFile(gitStateRef.current, path))}
            onDelete={(path, isFolder) => {
              const res = deletePath(gitStateRef.current, path, isFolder);
              applyFileOp(res);
              if (
                res.ok &&
                editingFile &&
                (editingFile === path || (isFolder && editingFile.startsWith(`${path}/`)))
              ) {
                setEditingFile(null);
              }
            }}
          />

          {editingFile && Object.prototype.hasOwnProperty.call(gitState.working, editingFile) && (
            <FileEditor
              file={editingFile}
              content={gitState.working[editingFile] ?? ''}
              onSave={handleSaveFile}
              onClose={() => setEditingFile(null)}
            />
          )}
        </div>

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
