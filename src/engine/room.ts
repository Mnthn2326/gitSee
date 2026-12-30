import type { Commit, GitState, RemoteState } from './types';

export interface RoomPlayer {
  id: string;
  name: string;
  color: string;
  avatar?: string;
  branch: string;
  editingFile?: string;
  lastCommand?: string;
  lastSeenAt: number;
}

export interface RoomReaction {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  emoji: string;
  timestamp: number;
}

export const REACTION_EMOJIS = ['🎉', '🔥', '💡', '🤯', '❤️', '🙌'] as const;

export interface RoomFeedEntry {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  command: string;
  summary: string;
  kind: 'command' | 'conflict' | 'error' | 'system' | 'quest';
  timestamp: number;
}

export interface RoomState {
  code: string;
  players: Record<string, RoomPlayer>;
  remote: RemoteState;
  feed: RoomFeedEntry[];
  reactions?: RoomReaction[];
  conflictSeen: boolean;
  resolvedAfterConflict: boolean;
}

export type RoomMessage =
  | { type: 'JOIN'; roomCode: string; player: RoomPlayer; sessionToken?: string }
  | { type: 'LEAVE'; roomCode: string; playerId: string; timestamp?: number }
  | { type: 'REQUEST_SYNC'; roomCode: string; fromPlayerId: string }
  | { type: 'STATE_SYNC'; roomCode: string; room: RoomState }
  | { type: 'REACTION'; roomCode: string; reaction: RoomReaction }
  | { type: 'EDITING'; roomCode: string; playerId: string; file: string | null; timestamp: number }
  | {
      type: 'COMMAND_SYNC';
      roomCode: string;
      player: RoomPlayer;
      remote: RemoteState;
      entry: RoomFeedEntry;
      conflictSeen?: boolean;
      resolvedAfterConflict?: boolean;
    };

export const PLAYER_COLORS = ['#2563eb', '#1f8a5b', '#c23b4f', '#6d47d9', '#b4690e', '#0d9488'];

export function pickPlayerColor(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return PLAYER_COLORS[sum % PLAYER_COLORS.length];
}

/**
 * Ensures a joining player's name is unique (case-insensitively) within the room,
 * ignoring the player's own id so refreshes keep the exact same name.
 */
export function dedupePlayerName(
  players: Record<string, RoomPlayer>,
  desiredName: string,
  selfId: string,
  maxLength = 18,
): { name: string; renamedFrom?: string } {
  const taken = new Set<string>();
  for (const player of Object.values(players)) {
    if (player.id === selfId) continue;
    taken.add(player.name.trim().toLowerCase());
  }

  const base = desiredName.trim().slice(0, maxLength);
  if (!taken.has(base.toLowerCase())) {
    return { name: base };
  }

  for (let n = 2; n <= 999; n += 1) {
    const suffix = ` ${n}`;
    const trimmedBase = base.slice(0, Math.max(1, maxLength - suffix.length)).trimEnd();
    const candidate = `${trimmedBase}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      return { name: candidate, renamedFrom: base };
    }
  }

  const fallback = `${base.slice(0, Math.max(1, maxLength - 4))} ${selfId.slice(0, 3)}`;
  return { name: fallback, renamedFrom: base };
}

export function createRoomState(code: string, initialRemote: RemoteState, host?: RoomPlayer): RoomState {
  const players: Record<string, RoomPlayer> = {};
  if (host) {
    players[host.id] = host;
  }
  return {
    code: code.toUpperCase(),
    players,
    remote: cloneRemote(initialRemote),
    feed: host
      ? [
          {
            id: `sys-${host.id}`,
            playerId: host.id,
            playerName: host.name,
            color: host.color,
            command: 'join',
            summary: `${host.name} opened room ${code.toUpperCase()}`,
            kind: 'system',
            timestamp: host.lastSeenAt,
          },
        ]
      : [],
    conflictSeen: false,
    resolvedAfterConflict: false,
  };
}

export function cloneRemote(remote: RemoteState): RemoteState {
  const commits: Record<string, Commit> = {};
  for (const [id, commit] of Object.entries(remote.commits)) {
    commits[id] = {
      ...commit,
      parentIds: [...commit.parentIds],
      snapshot: { ...commit.snapshot },
    };
  }
  return {
    ...remote,
    branches: { ...remote.branches },
    commits,
    prs: (remote.prs ?? []).map((pr) => ({
      ...pr,
      reviews: pr.reviews.map((r) => ({ ...r })),
    })),
  };
}

/**
 * Purely merges an incoming Remote snapshot into the canonical room Remote without
 * dropping commits from other players.
 */
export function mergeRemoteSnapshots(current: RemoteState, incoming: RemoteState): RemoteState {
  const mergedCommits: Record<string, Commit> = { ...cloneRemote(current).commits };
  for (const [id, commit] of Object.entries(incoming.commits)) {
    if (!mergedCommits[id]) {
      mergedCommits[id] = {
        ...commit,
        parentIds: [...commit.parentIds],
        snapshot: { ...commit.snapshot },
      };
    }
  }

  const mergedBranches: Record<string, string> = { ...current.branches };
  for (const [branch, incomingTip] of Object.entries(incoming.branches)) {
    const currentTip = mergedBranches[branch];
    if (!currentTip) {
      mergedBranches[branch] = incomingTip;
      continue;
    }
    if (currentTip === incomingTip) continue;
    // Prefer incoming if it descends from current (fast-forward) or if currentTip isn't known.
    if (isDescendant(mergedCommits, currentTip, incomingTip)) {
      mergedBranches[branch] = incomingTip;
    }
  }

  const prMap = new Map<number, NonNullable<RemoteState['prs']>[number]>();
  for (const pr of current.prs ?? []) prMap.set(pr.id, { ...pr, reviews: [...pr.reviews] });
  for (const pr of incoming.prs ?? []) prMap.set(pr.id, { ...pr, reviews: [...pr.reviews] });

  return {
    ...current,
    url: incoming.url ?? current.url,
    branches: mergedBranches,
    commits: mergedCommits,
    prs: Array.from(prMap.values()).sort((a, b) => a.id - b.id),
  };
}

function isDescendant(
  commits: Record<string, Commit>,
  ancestorId: string,
  candidateId: string,
): boolean {
  const queue = [candidateId];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === ancestorId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const commit = commits[cur];
    if (!commit) continue;
    for (const pid of commit.parentIds) {
      if (!visited.has(pid)) queue.push(pid);
    }
  }
  return false;
}

export function applyRoomMessage(room: RoomState, message: RoomMessage): RoomState {
  if (message.roomCode.toUpperCase() !== room.code) {
    return room;
  }

  switch (message.type) {
    case 'JOIN': {
      const existing = room.players[message.player.id];
      const nextPlayers = {
        ...room.players,
        [message.player.id]: message.player,
      };
      const feed = existing
        ? room.feed
        : [
            {
              id: `join-${message.player.id}-${message.player.lastSeenAt}`,
              playerId: message.player.id,
              playerName: message.player.name,
              color: message.player.color,
              command: 'join',
              summary: `${message.player.name} joined the crew`,
              kind: 'system' as const,
              timestamp: message.player.lastSeenAt,
            },
            ...room.feed,
          ].slice(0, 20);
      return { ...room, players: nextPlayers, feed };
    }
    case 'LEAVE': {
      const leaving = room.players[message.playerId];
      if (!leaving) return room;
      const nextPlayers = { ...room.players };
      delete nextPlayers[message.playerId];
      const ts = message.timestamp ?? leaving.lastSeenAt;
      return {
        ...room,
        players: nextPlayers,
        feed: [
          {
            id: `leave-${message.playerId}-${ts}`,
            playerId: leaving.id,
            playerName: leaving.name,
            color: leaving.color,
            command: 'leave',
            summary: `${leaving.name} left the room`,
            kind: 'system' as const,
            timestamp: ts,
          },
          ...room.feed,
        ].slice(0, 20),
      };
    }
    case 'STATE_SYNC': {
      const mergedPlayers: Record<string, RoomPlayer> = { ...message.room.players, ...room.players };
      for (const [id, incomingP] of Object.entries(message.room.players)) {
        if (!room.players[id] || incomingP.lastSeenAt >= room.players[id].lastSeenAt) {
          mergedPlayers[id] = incomingP;
        }
      }
      const feedMap = new Map<string, RoomFeedEntry>();
      for (const e of [...message.room.feed, ...room.feed]) {
        feedMap.set(e.id, e);
      }
      const mergedFeed = Array.from(feedMap.values())
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 20);

      return {
        code: room.code,
        players: mergedPlayers,
        remote: mergeRemoteSnapshots(room.remote, message.room.remote),
        feed: mergedFeed,
        conflictSeen: room.conflictSeen || message.room.conflictSeen,
        resolvedAfterConflict: room.resolvedAfterConflict || message.room.resolvedAfterConflict,
      };
    }
    case 'COMMAND_SYNC': {
      const nextFeed = room.feed.some((e) => e.id === message.entry.id)
        ? room.feed
        : [message.entry, ...room.feed].slice(0, 20);

      return {
        code: room.code,
        players: {
          ...room.players,
          [message.player.id]: message.player,
        },
        remote: mergeRemoteSnapshots(room.remote, message.remote),
        feed: nextFeed,
        conflictSeen: room.conflictSeen || Boolean(message.conflictSeen),
        resolvedAfterConflict:
          room.resolvedAfterConflict || Boolean(message.resolvedAfterConflict),
      };
    }
    case 'REACTION': {
      const existing = room.reactions ?? [];
      if (existing.some((r) => r.id === message.reaction.id)) return room;
      return {
        ...room,
        reactions: [message.reaction, ...existing].slice(0, 12),
      };
    }
    case 'EDITING': {
      const target = room.players[message.playerId];
      if (!target) return room;
      const updatedPlayer: RoomPlayer = {
        ...target,
        lastSeenAt: Math.max(target.lastSeenAt, message.timestamp),
      };
      if (message.file) {
        updatedPlayer.editingFile = message.file;
      } else {
        delete updatedPlayer.editingFile;
      }
      return {
        ...room,
        players: {
          ...room.players,
          [message.playerId]: updatedPlayer,
        },
      };
    }
    case 'REQUEST_SYNC':
      return room;
  }
}

export interface RoomTransitionResult {
  nextRoom: RoomState | null;
  remoteChanged: boolean;
  playerCount: number;
  reaction: RoomReaction | null;
  toast: { tone: 'error' | 'info'; message: string } | null;
  triggerConfetti: boolean;
}

/**
 * Pure transition helper computing the next room state and any UI effects
 * so React state setters never perform side effects inside updater callbacks.
 */
export function processRoomMessage(
  prev: RoomState | null,
  message: RoomMessage,
): RoomTransitionResult {
  if (!prev) {
    return {
      nextRoom: null,
      remoteChanged: false,
      playerCount: 0,
      reaction: null,
      toast: null,
      triggerConfetti: false,
    };
  }

  const next = applyRoomMessage(prev, message);
  return {
    nextRoom: next,
    remoteChanged: next.remote !== prev.remote,
    playerCount: Object.keys(next.players).length,
    reaction: message.type === 'REACTION' ? message.reaction : null,
    toast:
      message.type === 'COMMAND_SYNC'
        ? {
            tone: message.entry.kind === 'conflict' ? 'error' : 'info',
            message: message.entry.summary,
          }
        : null,
    triggerConfetti: message.type === 'COMMAND_SYNC' && Boolean(message.resolvedAfterConflict),
  };
}

export function withSyncedRemote(local: GitState, remote: RemoteState): GitState {
  return {
    ...local,
    remote: cloneRemote(remote),
  };
}
