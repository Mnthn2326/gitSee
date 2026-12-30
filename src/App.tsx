import { MotionConfig } from 'motion/react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConflictConfetti, FloatingReactions } from './components/CelebrationEffects';
import { FileExplorer } from './components/FileExplorer';
import { GitBoard, type ActiveAnimation } from './components/GitBoard';
import { ProfileMenu } from './components/ProfileMenu';
import { RightPanel, type RightTabId } from './components/RightPanel';
import { StatusStrip } from './components/StatusStrip';
import { TerminalInput, type TerminalLogEntry } from './components/TerminalInput';
import { ToastStack, type ToastItem } from './components/ToastStack';

const FileEditor = lazy(() =>
  import('./components/FileEditor').then((m) => ({ default: m.FileEditor })),
);
const ManualPanel = lazy(() =>
  import('./components/ManualPanel').then((m) => ({ default: m.ManualPanel })),
);
import {
  createInitialState,
  hasConflictMarkers as textHasConflictMarkers,
  runCommand,
  type EngineEvent,
  type GitState,
} from './engine';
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
import {
  DEFAULT_FAKE_EMAIL,
  PLAYER_COLOR_CHOICES,
  computePlayerProgress,
  extractCommandName,
  makeFakeEmail,
  sanitizeEmailInput,
  type ProfileSettings,
} from './engine/profile';
import { applyChaosTeammateEdit, getQuestProgress } from './engine/quests';
import {
  applyRoomMessage,
  processRoomMessage,
  withSyncedRemote,
  type RoomFeedEntry,
  type RoomPlayer,
  type RoomReaction,
  type RoomState,
} from './engine/room';
import { sanitizePlayerName, sanitizeRoomCode } from './engine/sanitize';
import type { RoomInfoPayload } from './multiplayer/protocol';
import {
  createWebSocketTransport,
  type ConnectionState,
  type WebSocketRoomTransport,
} from './multiplayer/transport';
import {
  clearSession,
  copyTextSafe,
  loadSavedSession,
  makeSafeId,
  saveSession,
} from './utils/browserSafe';
import { playSoundCue } from './utils/sound';

type MobileView = 'files' | 'board' | 'room' | 'quests' | 'github' | 'chat';

function readUrlPlayerParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const rawPlayer = params.get('player');
  return rawPlayer ? sanitizePlayerName(rawPlayer, '') || null : null;
}

function readUrlRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  const hashParams = new URLSearchParams(hash);
  const rawFromHash = hashParams.get('room');
  if (rawFromHash) {
    return sanitizeRoomCode(rawFromHash);
  }
  const searchParams = new URLSearchParams(window.location.search);
  const rawFromSearch = searchParams.get('room');
  return rawFromSearch ? sanitizeRoomCode(rawFromSearch) : null;
}

function hasConflictMarkers(state: GitState): boolean {
  return (
    Boolean(state.mergeInProgress?.conflictedFiles.length) ||
    Object.values(state.working).some((c) => textHasConflictMarkers(c))
  );
}

export function App() {
  const [gitState, setGitState] = useState<GitState>(() => createInitialState());
  const [slowMo, setSlowMo] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [terminalLog, setTerminalLog] = useState<TerminalLogEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [animation, setAnimation] = useState<ActiveAnimation | null>(null);
  const [arrivedFiles, setArrivedFiles] = useState<string[]>([]);
  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [lastFileEffect, setLastFileEffect] = useState<{ id: number; effect: FileOpEffect } | null>(
    null,
  );
  const [localConflictSeen, setLocalConflictSeen] = useState(false);
  const [localResolvedAfterConflict, setLocalResolvedAfterConflict] = useState(false);

  // Layout state
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState<RightTabId>('room');
  const [drawerOpen, setDrawerOpen] = useState<'left' | 'right' | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>('board');
  const [headerCopied, setHeaderCopied] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [terminalPrefill, setTerminalPrefill] = useState<{ id: number; text: string } | null>(null);

  const [savedSession] = useState(() => loadSavedSession());
  const [selfId, setSelfId] = useState<string>(() => savedSession?.playerId ?? makeSafeId(8));
  const [joined, setJoined] = useState(false);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [roomInfo, setRoomInfo] = useState<RoomInfoPayload | null>(null);
  const [urlRoomCode] = useState<string | null>(() => readUrlRoomCode());
  const [urlPlayerName] = useState<string | null>(() => readUrlPlayerParam());
  const [profile, setProfile] = useState<ProfileSettings>({
    name: savedSession?.name ?? urlPlayerName ?? '',
    email: savedSession?.name ? makeFakeEmail(savedSession.name) : DEFAULT_FAKE_EMAIL,
    avatar: savedSession?.avatar ?? '🦊',
    color: savedSession?.color ?? PLAYER_COLOR_CHOICES[0],
    theme: 'parchment',
    font: 'dyslexic',
    sound: true,
    reducedMotion: 'system',
  });
  const [commandsLearned, setCommandsLearned] = useState<string[]>([]);
  const [totalSuccessfulCommands, setTotalSuccessfulCommands] = useState(0);
  const [fileActionsCount, setFileActionsCount] = useState(0);
  const [localFeed, setLocalFeed] = useState<RoomFeedEntry[]>([]);
  const [activeReactions, setActiveReactions] = useState<RoomReaction[]>([]);
  const [confettiKey, setConfettiKey] = useState(0);
  const [room, setRoom] = useState<RoomState | null>(null);

  const [lastReplay, setLastReplay] = useState<{
    fromState: GitState;
    toState: GitState;
    events: EngineEvent[];
    command: string;
    explanation: string;
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const runIdRef = useRef(0);
  const fileEffectIdRef = useRef(0);
  const prefillIdRef = useRef(0);
  const seqRef = useRef(0);
  const transportRef = useRef<WebSocketRoomTransport | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const joinedRef = useRef<boolean>(false);
  const gitStateRef = useRef<GitState>(gitState);
  const profileRef = useRef<ProfileSettings>(profile);
  const savedSessionRef = useRef(savedSession);
  const selfIdRef = useRef(selfId);
  const sessionTokenRef = useRef<string | null>(savedSession?.sessionToken ?? null);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    joinedRef.current = joined;
  }, [joined]);

  useEffect(() => {
    gitStateRef.current = gitState;
  }, [gitState]);

  useEffect(() => {
    profileRef.current = profile;
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = profile.theme;
      document.documentElement.dataset.font = profile.font;
    }
  }, [profile]);

  function clearTimers() {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }

  const dismissToast = useCallback((id: string) => {
    const t = toastTimersRef.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (params: { tone: 'success' | 'error' | 'info'; message: string; command?: string | null }) => {
      seqRef.current += 1;
      const id = `toast-${seqRef.current}`;
      const nextToast: ToastItem = { id, ...params };
      setToasts((prev) => {
        if (
          prev[0] &&
          prev[0].message === params.message &&
          prev[0].command === params.command
        ) {
          return prev;
        }
        return [nextToast, ...prev].slice(0, 3);
      });
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, 4000);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const pushLog = useCallback((command: string, output: string, tone: 'success' | 'error' | 'info') => {
    seqRef.current += 1;
    const entry: TerminalLogEntry = {
      id: `log-${seqRef.current}`,
      command,
      output,
      tone,
    };
    setTerminalLog((prev) => [...prev.slice(-24), entry]);
  }, []);

  useEffect(() => {
    const onBeforeUnload = () => {
      if (transportRef.current && roomRef.current) {
        transportRef.current.send({
          type: 'LEAVE',
          roomCode: roomRef.current.code,
          playerId: selfIdRef.current,
          timestamp: Date.now(),
        });
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(null);
        setManualOpen(false);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('keydown', onKeyDown);
      clearTimers();
      for (const timer of toastTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      toastTimersRef.current.clear();
    };
  }, []);

  function pushFloatingReaction(reaction: RoomReaction) {
    setActiveReactions((prev) => {
      if (prev.some((r) => r.id === reaction.id)) return prev;
      return [reaction, ...prev].slice(0, 6);
    });
    window.setTimeout(() => {
      setActiveReactions((prev) => prev.filter((r) => r.id !== reaction.id));
    }, 2000);
  }

  const leaveRoom = useCallback(() => {
    if (transportRef.current && roomRef.current && joinedRef.current) {
      transportRef.current.send({
        type: 'LEAVE',
        roomCode: roomRef.current.code,
        playerId: selfIdRef.current,
        timestamp: Date.now(),
      });
    }
    clearSession();
    savedSessionRef.current = null;
    sessionTokenRef.current = null;
    roomRef.current = null;
    setRoom(null);
    setRoomInfo(null);
    joinedRef.current = false;
    setJoined(false);
    pushToast({ tone: 'info', message: 'Left the room.' });
  }, [pushToast]);

  const sendJoin = useCallback(
    (roomCode: string, playerName: string, color: string, avatar?: string) => {
      const safeName = sanitizePlayerName(playerName, '');
      if (!safeName || !transportRef.current) return;
      const chosenAvatar = avatar ?? profileRef.current.avatar;

      const player: RoomPlayer = {
        id: selfIdRef.current,
        name: safeName,
        color,
        avatar: chosenAvatar,
        branch: gitStateRef.current.headBranch,
        lastSeenAt: Date.now(),
      };

      setProfile((prev) => {
        const next: ProfileSettings = {
          ...prev,
          name: safeName,
          color,
          avatar: chosenAvatar,
          email: prev.email === DEFAULT_FAKE_EMAIL ? makeFakeEmail(safeName) : prev.email,
        };
        profileRef.current = next;
        return next;
      });

      setGitState((prev) => {
        const next: GitState = {
          ...prev,
          config: {
            userName: safeName,
            userEmail: prev.config?.userEmail || makeFakeEmail(safeName),
            userColor: color,
            userAvatar: chosenAvatar,
          },
        };
        gitStateRef.current = next;
        return next;
      });

      const sessionToken = sessionTokenRef.current;
      transportRef.current.send(
        sessionToken
          ? { type: 'JOIN', roomCode, player, sessionToken }
          : { type: 'JOIN', roomCode, player },
      );
    },
    [],
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string, color: string) => {
      const safeCode = sanitizeRoomCode(roomCode);
      if (!safeCode) {
        pushToast({
          tone: 'error',
          message: 'Enter a valid room code (3–12 letters or numbers).',
        });
        return;
      }
      sendJoin(safeCode, playerName, color);
    },
    [sendJoin, pushToast],
  );

  // Connect to the single auto-created room on the local Node WebSocket server
  useEffect(() => {
    const transport = createWebSocketTransport({
      onConnectionChange: (nextState) => {
        setConnectionState(nextState);
      },
      onWelcome: () => {
        // Server does not send room code or state until JOIN succeeds.
        // Auto-reconnect after refresh only when we have a saved session token.
        const saved = savedSessionRef.current;
        if (saved && saved.roomCode && saved.name && saved.sessionToken) {
          sendJoin(saved.roomCode, saved.name, saved.color, saved.avatar);
        }
      },
      onJoined: (msg) => {
        roomRef.current = msg.room;
        setRoom(msg.room);
        setRoomInfo((prev) => ({
          roomCode: msg.roomCode,
          shareUrl: msg.shareUrl ?? prev?.shareUrl ?? '',
          urls: msg.urls ?? prev?.urls ?? [],
          qrDataUrl: msg.qrDataUrl ?? prev?.qrDataUrl ?? '',
          playerCount: Object.keys(msg.room.players).length,
        }));
        setGitState((localPrev) => withSyncedRemote(localPrev, msg.room.remote));
        joinedRef.current = true;
        setJoined(true);

        const canonical = msg.player;
        selfIdRef.current = canonical.id;
        setSelfId(canonical.id);
        sessionTokenRef.current = msg.sessionToken;
        const nextEmail =
          profileRef.current.email === DEFAULT_FAKE_EMAIL
            ? makeFakeEmail(canonical.name)
            : profileRef.current.email;

        setProfile((prev) => {
          const next: ProfileSettings = {
            ...prev,
            name: canonical.name,
            color: canonical.color,
            avatar: canonical.avatar ?? prev.avatar,
            email: nextEmail,
          };
          profileRef.current = next;
          return next;
        });

        setGitState((prev) => {
          const next: GitState = {
            ...prev,
            config: {
              userName: canonical.name,
              userEmail: nextEmail,
              userColor: canonical.color,
              userAvatar: canonical.avatar ?? profileRef.current.avatar,
            },
          };
          gitStateRef.current = next;
          return next;
        });

        const nextSession = {
          playerId: canonical.id,
          name: canonical.name,
          color: canonical.color,
          avatar: canonical.avatar ?? profileRef.current.avatar,
          roomCode: msg.roomCode,
          sessionToken: msg.sessionToken,
        };
        saveSession(nextSession);
        savedSessionRef.current = nextSession;

        if (msg.renamedFrom) {
          pushToast({
            tone: 'info',
            command: `room ${msg.roomCode}`,
            message: `Name "${msg.renamedFrom}" is taken — joined as ${canonical.name}.`,
          });
        } else {
          pushToast({
            tone: 'success',
            command: `room ${msg.roomCode}`,
            message: `Joined room ${msg.roomCode} as ${canonical.name}.`,
          });
        }
      },
      onServerError: (message) => {
        if (!joinedRef.current && /session token/i.test(message)) {
          sessionTokenRef.current = null;
          savedSessionRef.current = null;
          clearSession();
        }
        pushToast({ tone: 'error', message });
      },
      onReconnect: () => {
        const currentRoom = roomRef.current;
        if (currentRoom && joinedRef.current && profileRef.current.name) {
          sendJoin(
            currentRoom.code,
            profileRef.current.name,
            profileRef.current.color,
            profileRef.current.avatar,
          );
        }
      },
    });

    const unsub = transport.subscribe((msg) => {
      const outcome = processRoomMessage(roomRef.current, msg);
      if (!outcome.nextRoom) return;

      roomRef.current = outcome.nextRoom;
      setRoom(outcome.nextRoom);
      setRoomInfo((info) => (info ? { ...info, playerCount: outcome.playerCount } : info));

      if (outcome.remoteChanged) {
        const nextRemote = outcome.nextRoom.remote;
        setGitState((localPrev) => withSyncedRemote(localPrev, nextRemote));
      }
      if (outcome.reaction) {
        pushFloatingReaction(outcome.reaction);
      }
      if (outcome.toast) {
        pushToast(outcome.toast);
      }
      if (outcome.triggerConfetti) {
        setConfettiKey((k) => k + 1);
      }
    });

    transportRef.current = transport;
    return () => {
      unsub();
      transport.close();
      transportRef.current = null;
    };
  }, [sendJoin, pushToast]);

  function handleSendReaction(emoji: string) {
    const now = Date.now();
    const current = profileRef.current;
      const reaction: RoomReaction = {
      id: `rx-${selfId}-${now}-${Math.random().toString(36).slice(2, 5)}`,
      playerId: selfId,
      playerName: current.name || 'Guest',
      color: current.color,
      emoji,
      timestamp: now,
    };
    pushFloatingReaction(reaction);
    playSoundCue('success', current.sound);

    if (roomRef.current && transportRef.current && joinedRef.current) {
      const msg = {
        type: 'REACTION' as const,
        roomCode: roomRef.current.code,
        reaction,
      };
      const updated = applyRoomMessage(roomRef.current, msg);
      roomRef.current = updated;
      setRoom(updated);
      transportRef.current.send(msg);
    }
  }

  function selectEditingFile(file: string | null) {
    setEditingFile(file);
    if (file) {
      setDrawerOpen(null);
      setMobileView('board');
    }
    if (roomRef.current && transportRef.current && joinedRef.current) {
      const msg = {
        type: 'EDITING' as const,
        roomCode: roomRef.current.code,
        playerId: selfId,
        file,
        timestamp: Date.now(),
      };
      const updated = applyRoomMessage(roomRef.current, msg);
      roomRef.current = updated;
      setRoom(updated);
      transportRef.current.send(msg);
    }
  }

  function broadcastUpdate(params: {
    nextState: GitState;
    command: string;
    summary: string;
    kind: 'command' | 'conflict' | 'error' | 'system' | 'quest';
    conflictSeen?: boolean;
    resolvedAfterConflict?: boolean;
  }) {
    const now = Date.now();
    const currentProfile = profileRef.current;
    const displayName = currentProfile.name || 'Guest';
    const entry: RoomFeedEntry = {
      id: `${selfId}-${now}-${Math.random().toString(36).slice(2, 6)}`,
      playerId: selfId,
      playerName: displayName,
      color: currentProfile.color,
      command: params.command,
      summary: params.summary,
      kind: params.kind,
      timestamp: now,
    };

    setLocalFeed((prev) => [entry, ...prev].slice(0, 20));

    const activeRoom = roomRef.current;
    const transport = transportRef.current;
    if (!activeRoom || !transport || !joinedRef.current) return;

    const player: RoomPlayer = {
      id: selfId,
      name: displayName,
      color: currentProfile.color,
      avatar: currentProfile.avatar,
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
      entry,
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
        selectEditingFile(conflictEvent.files[0] ?? 'README.md');
      }
      if (resolvedNow) {
        setLocalResolvedAfterConflict(true);
        setConfettiKey((k) => k + 1);
      }

      setGitState(result.newState);
      gitStateRef.current = result.newState;
      pushLog(
        result.command,
        conflictEvent
          ? `${result.explanation} Open editor to resolve, then git add + git commit + git push.`
          : result.explanation,
        conflictEvent ? 'error' : 'success',
      );
      pushToast({
        tone: conflictEvent ? 'error' : 'success',
        command: result.command,
        message: result.explanation,
      });

      setLastReplay({
        fromState: prevState,
        toState: result.newState,
        events: result.events,
        command: result.command,
        explanation: result.explanation,
      });
      playEvents(prevState, result.newState, result.events, slowMo);

      const cmdName = extractCommandName(result.command);
      if (cmdName) {
        setCommandsLearned((prev) => (prev.includes(cmdName) ? prev : [...prev, cmdName]));
      }
      setTotalSuccessfulCommands((prev) => prev + 1);
      playSoundCue(
        conflictEvent ? 'error' : cmdName === 'git commit' ? 'commit' : cmdName === 'git config' ? 'config' : 'success',
        profileRef.current.sound,
      );

    const actorName = profileRef.current.name || 'Guest';
    const summary = conflictEvent
        ? `${actorName} hit a merge conflict!`
        : resolvedNow
          ? `${actorName} resolved conflict & pushed to ${result.newState.headBranch}!`
          : syncedPush
            ? `${actorName} pushed to ${result.newState.headBranch}`
            : cmdName === 'git commit'
              ? `${actorName} committed on ${result.newState.headBranch}`
              : `${actorName} ran ${result.command}`;

      broadcastUpdate({
        nextState: result.newState,
        command: result.command,
        summary,
        kind: conflictEvent ? 'conflict' : resolvedNow ? 'quest' : 'command',
        conflictSeen: Boolean(conflictEvent),
        resolvedAfterConflict: resolvedNow,
      });
    } else {
      playSoundCue('error', profileRef.current.sound);
      pushLog(result.command || trimmed, `${result.error.message} ${result.error.hint}`, 'error');
      pushToast({
        tone: 'error',
        command: result.command || null,
        message: result.error.message,
      });
      if (result.events.some((e) => e.type !== 'ERROR')) {
        playEvents(prevState, prevState, result.events, slowMo);
      }
      broadcastUpdate({
        nextState: prevState,
        command: result.command,
        summary: `${profileRef.current.name || 'Guest'} blocked on ${result.command}`,
        kind: 'error',
      });
    }
  }

  function applyFileOp(result: FileOpResult) {
    if (!result.ok) {
      pushToast({ tone: 'error', message: result.error.message });
      pushLog('file', `${result.error.message} ${result.error.hint}`, 'error');
      return;
    }

    setGitState(result.newState);
    gitStateRef.current = result.newState;
    fileEffectIdRef.current += 1;
    const effectId = fileEffectIdRef.current;
    setLastFileEffect({ id: effectId, effect: result.effect });
    window.setTimeout(() => {
      setLastFileEffect((cur) => (cur?.id === effectId ? null : cur));
    }, 1500);

    if (result.selectedFile !== undefined) {
      selectEditingFile(result.selectedFile);
    }

    setFileActionsCount((prev) => prev + 1);
    playSoundCue('success', profileRef.current.sound);
    pushLog(result.commandHint, result.explanation, 'success');
    pushToast({
      tone: 'success',
      command: result.commandHint,
      message: result.explanation,
    });
  }

  function handleSaveFile(file: string, nextContent: string) {
    applyFileOp(saveFileContent(gitStateRef.current, file, nextContent));
  }

  function handleSaveIdentity(rawName: string, rawEmail: string) {
    const safeName = sanitizePlayerName(rawName, profileRef.current.name);
    const safeEmail = sanitizeEmailInput(rawEmail) || makeFakeEmail(safeName);
    const currentColor = profileRef.current.color;

    const prevState = gitStateRef.current;
    const nameCmd = `git config user.name "${safeName}"`;
    const emailCmd = `git config user.email "${safeEmail}"`;

    const nameRes = runCommand(prevState, nameCmd);
    const emailRes = runCommand(nameRes.newState, emailCmd);

    const nextState: GitState = {
      ...emailRes.newState,
      config: {
        userName: safeName,
        userEmail: safeEmail,
        userColor: currentColor,
        userAvatar: profileRef.current.avatar,
      },
    };

    setProfile((prev) => ({ ...prev, name: safeName, email: safeEmail }));
    profileRef.current = { ...profileRef.current, name: safeName, email: safeEmail };
    setGitState(nextState);
    gitStateRef.current = nextState;

    const configEvents = [...nameRes.events, ...emailRes.events].filter((e) => e.type !== 'ERROR');
    setCommandsLearned((prev) => (prev.includes('git config') ? prev : [...prev, 'git config']));
    setTotalSuccessfulCommands((prev) => prev + 1);
    playSoundCue('config', profileRef.current.sound);
    playEvents(prevState, nextState, configEvents, slowMo);

    pushLog(nameCmd, `Updated git identity to "${safeName}" (private fake email saved).`, 'success');
    pushToast({
      tone: 'success',
      command: nameCmd,
      message: `Saved git identity for ${safeName}.`,
    });

    if (roomRef.current && transportRef.current && joinedRef.current) {
      const updatedPlayer: RoomPlayer = {
        id: selfId,
        name: safeName,
        color: currentColor,
        avatar: profileRef.current.avatar,
        branch: nextState.headBranch,
        lastCommand: 'git config',
        lastSeenAt: Date.now(),
      };
      const syncMsg = {
        type: 'JOIN' as const,
        roomCode: roomRef.current.code,
        player: updatedPlayer,
      };
      transportRef.current.send(syncMsg);
    }
  }

  function handleUpdatePreferences(patch: Partial<Omit<ProfileSettings, 'name' | 'email'>>) {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      profileRef.current = next;
      return next;
    });

    if (patch.color || patch.avatar) {
      setGitState((prev) => {
        const next: GitState = {
          ...prev,
          config: {
            userName: prev.config?.userName || profileRef.current.name,
            userEmail: prev.config?.userEmail || profileRef.current.email,
            userColor: patch.color ?? profileRef.current.color,
            userAvatar: patch.avatar ?? profileRef.current.avatar,
          },
        };
        gitStateRef.current = next;
        return next;
      });
    }

    if ((patch.color || patch.avatar) && roomRef.current && transportRef.current && joinedRef.current) {
      const updatedPlayer: RoomPlayer = {
        id: selfId,
        name: profileRef.current.name,
        color: patch.color ?? profileRef.current.color,
        avatar: patch.avatar ?? profileRef.current.avatar,
        branch: gitStateRef.current.headBranch,
        lastSeenAt: Date.now(),
      };
      const syncMsg = {
        type: 'JOIN' as const,
        roomCode: roomRef.current.code,
        player: updatedPlayer,
      };
      transportRef.current.send(syncMsg);
    }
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
    pushLog(
      'chaos',
      'ChaosBot pushed a competing edit to README.md on origin/main. Try git pull!',
      'error',
    );
    pushToast({
      tone: 'error',
      command: 'chaos',
      message: 'ChaosBot pushed a competing edit to main!',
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
    pushToast({
      tone: 'info',
      command: lastReplay.command,
      message: `Replaying ${lastReplay.command}`,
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
    setTerminalLog([]);
    pushToast({ tone: 'info', message: 'Reset demo repository.' });
  }

  const handleTryCommand = useCallback((example: string) => {
    prefillIdRef.current += 1;
    setTerminalPrefill({ id: prefillIdRef.current, text: example });
    setManualOpen(false);
    setDrawerOpen(null);
    setMobileView('board');
  }, []);

  async function handleHeaderCopyRoom() {
    const targetUrl =
      roomInfo?.shareUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    if (!targetUrl) return;
    const ok = await copyTextSafe(targetUrl);
    if (ok) {
      setHeaderCopied(true);
      window.setTimeout(() => setHeaderCopied(false), 1500);
    }
  }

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

  const progress = useMemo(
    () =>
      computePlayerProgress({
        commandsLearned,
        totalSuccessfulCommands,
        fileActionsCount,
        conflictResolved: localResolvedAfterConflict || Boolean(room?.resolvedAfterConflict),
        joinedRoom: joined,
      }),
    [
      commandsLearned,
      totalSuccessfulCommands,
      fileActionsCount,
      localResolvedAfterConflict,
      room,
    ],
  );

  const editingPresence = useMemo(() => {
    const map: Record<string, Array<{ playerName: string; color: string; avatar?: string }>> = {};
    if (room) {
      for (const p of Object.values(room.players)) {
        if (!p.editingFile) continue;
        if (!map[p.editingFile]) map[p.editingFile] = [];
        map[p.editingFile].push({
          playerName: p.id === selfId ? 'You' : p.name,
          color: p.color,
          avatar: p.avatar,
        });
      }
    } else if (editingFile) {
      map[editingFile] = [{ playerName: 'You', color: profile.color, avatar: profile.avatar }];
    }
    return map;
  }, [room, selfId, editingFile, profile.color, profile.avatar]);

  const activityFeed = room?.feed ?? localFeed;
  const workingFileNames = useMemo(() => Object.keys(gitState.working).sort(), [gitState.working]);
  const branchNames = useMemo(() => Object.keys(gitState.branches).sort(), [gitState.branches]);

  const motionMode =
    profile.reducedMotion === 'on'
      ? 'always'
      : profile.reducedMotion === 'off'
        ? 'never'
        : 'user';

  const explorerNode = (hideClose = false) => (
    <FileExplorer
      state={gitState}
      selectedFile={editingFile}
      lastEffect={lastFileEffect}
      editingPresence={editingPresence}
      onSelectFile={(file) => selectEditingFile(file)}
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
          selectEditingFile(null);
        }
      }}
      onCollapse={() => setLeftOpen(false)}
      hideClose={hideClose}
    />
  );

  const rightPanelNode = (tab: RightTabId, hideClose = false) => (
    <RightPanel
      activeTab={tab}
      onChangeTab={(next) => {
        setRightTab(next);
        if (mobileView !== 'board' && mobileView !== 'files') {
          setMobileView(next);
        }
      }}
      room={room}
      roomInfo={roomInfo}
      connectionState={connectionState}
      joined={joined}
      selfId={selfId}
      initialName={profile.name}
      initialColor={profile.color}
      initialRoomCode={urlRoomCode ?? savedSession?.roomCode ?? ''}
      gitState={gitState}
      quest={quest}
      activityFeed={activityFeed}
      onJoinRoom={joinRoom}
      onLeaveRoom={leaveRoom}
      onChaosEdit={handleChaosEdit}
      onReact={handleSendReaction}
      onRunCommand={handleCommand}
      onCollapse={() => setRightOpen(false)}
      hideClose={hideClose}
    />
  );

  const gridColsClass = [
    !leftOpen ? 'is-left-collapsed' : '',
    !rightOpen ? 'is-right-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <MotionConfig reducedMotion={motionMode}>
      <div
        className={`ide-shell ${!rightOpen ? 'is-toast-top' : ''}`}
        data-mobile-view={mobileView}
      >
        {/* Top Header */}
        <header className="ide-header">
          <div className="header-left">
            <button
              type="button"
              className="btn-icon drawer-toggle"
              aria-label="Toggle files panel"
              onClick={() => setDrawerOpen((d) => (d === 'left' ? null : 'left'))}
            >
              ▤
            </button>
            {!leftOpen && (
              <button
                type="button"
                className="btn-icon desktop-reopen"
                aria-label="Open files panel"
                title="Open files panel"
                onClick={() => setLeftOpen(true)}
              >
                »
              </button>
            )}
            <div className="brand-mark" aria-hidden="true">
              GS
            </div>
            <h1 className="header-title">GitSee</h1>
          </div>

          <div className="header-center">
            {room || roomInfo ? (
              <div className="header-room-pill">
                <span className="header-room-text">
                  Room: {room?.code ?? roomInfo?.roomCode}
                </span>
                <button
                  type="button"
                  className="btn-icon header-copy-btn"
                  onClick={handleHeaderCopyRoom}
                  aria-label="Copy room invite link"
                  title="Copy LAN invite link"
                >
                  {headerCopied ? '✓' : '⧉'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRightTab('room');
                  setRightOpen(true);
                  setMobileView('room');
                }}
              >
                Join Room
              </button>
            )}

            <button
              type="button"
              className="header-quest-pill"
              onClick={() => {
                setRightTab('quests');
                setRightOpen(true);
                setMobileView('quests');
              }}
              title="Open quests tab"
            >
              <span className="quest-dot" />
              {quest.completed
                ? 'Quest Complete!'
                : `Quest ${quest.completedCount}/${quest.totalCount}`}
            </button>
          </div>

          <div className="header-right">
            {!rightOpen && (
              <button
                type="button"
                className="btn-icon desktop-reopen"
                aria-label="Open room panel"
                title="Open room panel"
                onClick={() => setRightOpen(true)}
              >
                «
              </button>
            )}
            <button
              type="button"
              className="btn-icon drawer-toggle"
              aria-label="Toggle room panel"
              onClick={() => setDrawerOpen((d) => (d === 'right' ? null : 'right'))}
            >
              ☰
            </button>
            <button
              type="button"
              className={`btn btn-sm manual-trigger-btn ${manualOpen ? 'btn-active' : ''}`}
              aria-haspopup="dialog"
              aria-expanded={manualOpen}
              onClick={() => setManualOpen((prev) => !prev)}
            >
              Manual
            </button>
            <ProfileMenu
              profile={profile}
              progress={progress}
              commandsLearned={commandsLearned}
              roomCode={joined ? (room?.code ?? roomInfo?.roomCode ?? null) : null}
              onSaveIdentity={handleSaveIdentity}
              onUpdatePreferences={handleUpdatePreferences}
              onLeaveRoom={leaveRoom}
            />
          </div>
        </header>

        {/* Three-Column Main Workspace */}
        <div className={`ide-workspace ${gridColsClass}`}>
          {/* Left: File Explorer */}
          <div className={`col-left ${mobileView === 'files' ? 'is-mobile-active' : ''}`}>
            {explorerNode(false)}
          </div>

          {/* Middle: Status Strip + Visualizer + Bottom Terminal */}
          <main
            className={`col-middle panel ${mobileView === 'board' ? 'is-mobile-active' : ''}`}
            aria-label="Visualizer and terminal"
          >
            <StatusStrip
              state={gitState}
              slowMo={slowMo}
              canReplay={Boolean(lastReplay)}
              isAnimating={animation !== null}
              onReplay={handleReplay}
              onToggleSlowMo={() => setSlowMo((prev) => !prev)}
              onReset={handleReset}
            />

            <div className="visualizer-stage">
              <ConflictConfetti triggerKey={confettiKey} />
              <FloatingReactions reactions={activeReactions} />

              <div className="visualizer-scroll">
                <GitBoard
                  displayState={gitState}
                  animation={animation}
                  slowMo={slowMo}
                  arrivedFiles={arrivedFiles}
                  playerAvatar={profile.avatar}
                  playerColor={profile.color}
                  onSelectFile={(file) => selectEditingFile(file)}
                />
              </div>

              {editingFile && Object.prototype.hasOwnProperty.call(gitState.working, editingFile) && (
                <div className="editor-overlay">
                  <Suspense fallback={null}>
                    <FileEditor
                      file={editingFile}
                      content={gitState.working[editingFile] ?? ''}
                      onSave={handleSaveFile}
                      onClose={() => selectEditingFile(null)}
                    />
                  </Suspense>
                </div>
              )}
            </div>

            <TerminalInput
              onSubmitCommand={handleCommand}
              history={history}
              outputLog={terminalLog}
              completionFiles={workingFileNames}
              branches={branchNames}
              prefill={terminalPrefill}
            />
          </main>

          {/* Right: Room / Quests / GitHub / Chat */}
          <div
            className={`col-right ${
              mobileView === 'room' ||
              mobileView === 'quests' ||
              mobileView === 'github' ||
              mobileView === 'chat'
                ? 'is-mobile-active'
                : ''
            }`}
          >
            {rightPanelNode(rightTab, false)}
          </div>
        </div>

        {/* Slide-out drawers below 1100px */}
        {drawerOpen && (
          <div
            className="drawer-backdrop"
            onClick={() => setDrawerOpen(null)}
          >
            <div
              className={`drawer-sheet drawer-${drawerOpen}`}
              role="dialog"
              aria-modal="true"
              aria-label={drawerOpen === 'left' ? 'Files drawer' : 'Room drawer'}
              onClick={(e) => e.stopPropagation()}
            >
              {drawerOpen === 'left'
                ? explorerNode(true)
                : rightPanelNode(rightTab, true)}
            </div>
          </div>
        )}

        {/* Phone Bottom Tab Navigation (< 640px) */}
        <nav className="mobile-bottom-nav" aria-label="Workspace tabs">
          {(
            [
              { id: 'files', label: 'Files', icon: '▤' },
              { id: 'board', label: 'Board', icon: '◈' },
              { id: 'room', label: 'Room', icon: '◉' },
              { id: 'quests', label: 'Quests', icon: '★' },
              { id: 'github', label: 'GitHub', icon: '⎇' },
              { id: 'chat', label: 'Chat', icon: '✎' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`mobile-tab-btn ${mobileView === item.id ? 'is-active' : ''}`}
              onClick={() => {
                setMobileView(item.id);
                if (
                  item.id === 'room' ||
                  item.id === 'quests' ||
                  item.id === 'github' ||
                  item.id === 'chat'
                ) {
                  setRightTab(item.id);
                }
              }}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Searchable Command Manual */}
        {manualOpen && (
          <Suspense fallback={null}>
            <ManualPanel
              open={manualOpen}
              onClose={() => setManualOpen(false)}
              onTryCommand={handleTryCommand}
            />
          </Suspense>
        )}

        {/* Bottom-right non-blocking Toasts (max 3, 4s auto-hide) */}
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
}
