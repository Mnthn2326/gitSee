import type { Commit, PullRequest, RemoteState } from './types';
import { REACTION_EMOJIS, type RoomFeedEntry, type RoomMessage, type RoomPlayer } from './room';

export const MAX_PLAYER_NAME_LENGTH = 18;
export const MAX_ROOM_CODE_LENGTH = 12;
export const MAX_COMMIT_MESSAGE_LENGTH = 120;
export const MAX_BRANCH_NAME_LENGTH = 48;
export const MAX_SUMMARY_LENGTH = 140;
export const MAX_COMMAND_LENGTH = 200;
export const MAX_FILE_COUNT = 50;
export const MAX_FILE_BYTES = 100 * 1024;
export const MAX_COMMITS_PER_REMOTE = 200;

const CONTROL_AND_BIDI_PATTERN = /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const SAFE_BRANCH_PATTERN = /^[a-zA-Z0-9._/-]+$/;
const SAFE_ROOM_CODE_PATTERN = /^[A-Z0-9-]{3,12}$/;
const SAFE_SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hasForbiddenKey(record: Record<string, unknown>): boolean {
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
  }
  return false;
}

export function stripUnsafeChars(raw: string): string {
  return raw.replace(CONTROL_AND_BIDI_PATTERN, '');
}

export function sanitizeDisplayText(raw: string, maxLength: number): string {
  const cleaned = stripUnsafeChars(raw).replace(/\s+/g, ' ').trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…` : cleaned;
}

export function sanitizePlayerName(raw: string, fallback = 'Player'): string {
  const cleaned = stripUnsafeChars(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, MAX_PLAYER_NAME_LENGTH);
}

export function sanitizeRoomCode(raw: string): string | null {
  const cleaned = stripUnsafeChars(raw).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, MAX_ROOM_CODE_LENGTH);
  if (!SAFE_ROOM_CODE_PATTERN.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeCommitMessage(raw: string): string {
  const cleaned = stripUnsafeChars(raw).replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, MAX_COMMIT_MESSAGE_LENGTH);
}

function validatePlayer(raw: unknown): RoomPlayer | null {
  if (!isPlainRecord(raw) || hasForbiddenKey(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 64) return null;
  if (typeof raw.name !== 'string') return null;
  if (typeof raw.color !== 'string' || !HEX_COLOR_PATTERN.test(raw.color)) return null;
  if (
    typeof raw.branch !== 'string' ||
    raw.branch.length === 0 ||
    raw.branch.length > MAX_BRANCH_NAME_LENGTH ||
    !SAFE_BRANCH_PATTERN.test(raw.branch)
  ) {
    return null;
  }
  if (typeof raw.lastSeenAt !== 'number' || !Number.isFinite(raw.lastSeenAt)) return null;

  const name = sanitizePlayerName(raw.name, '');
  if (!name) return null;

  const lastCommand =
    typeof raw.lastCommand === 'string'
      ? sanitizeDisplayText(raw.lastCommand, MAX_COMMAND_LENGTH)
      : undefined;

  const avatar =
    typeof raw.avatar === 'string' && raw.avatar.length > 0 && raw.avatar.length <= 8
      ? stripUnsafeChars(raw.avatar)
      : undefined;

  const editingFile =
    typeof raw.editingFile === 'string' &&
    raw.editingFile.length > 0 &&
    raw.editingFile.length <= 120 &&
    !raw.editingFile.includes('..')
      ? stripUnsafeChars(raw.editingFile)
      : undefined;

  return {
    id: stripUnsafeChars(raw.id),
    name,
    color: raw.color,
    ...(avatar ? { avatar } : {}),
    ...(editingFile ? { editingFile } : {}),
    branch: raw.branch,
    lastCommand,
    lastSeenAt: raw.lastSeenAt,
  };
}

function validateSnapshot(raw: unknown): Record<string, string> | null {
  if (!isPlainRecord(raw) || hasForbiddenKey(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > MAX_FILE_COUNT) return null;

  const out: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (key.length === 0 || key.length > 120 || FORBIDDEN_KEYS.has(key)) return null;
    if (typeof value !== 'string' || value.length > MAX_FILE_BYTES) return null;
    out[stripUnsafeChars(key)] = value;
  }
  return out;
}

function validateCommit(raw: unknown): Commit | null {
  if (!isPlainRecord(raw) || hasForbiddenKey(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 64) return null;
  if (typeof raw.message !== 'string') return null;
  if (typeof raw.author !== 'string') return null;
  if (!Array.isArray(raw.parentIds) || raw.parentIds.length > 8) return null;
  const parentIds: string[] = [];
  for (const pid of raw.parentIds) {
    if (typeof pid !== 'string' || pid.length === 0 || pid.length > 64) return null;
    parentIds.push(pid);
  }
  const snapshot = validateSnapshot(raw.snapshot);
  if (!snapshot) return null;

  const authorColor =
    typeof raw.authorColor === 'string' && HEX_COLOR_PATTERN.test(raw.authorColor)
      ? raw.authorColor
      : undefined;

  const authorAvatar =
    typeof raw.authorAvatar === 'string' &&
    raw.authorAvatar.length > 0 &&
    raw.authorAvatar.length <= 8
      ? stripUnsafeChars(raw.authorAvatar)
      : undefined;

  return {
    id: stripUnsafeChars(raw.id),
    message: sanitizeCommitMessage(raw.message) || '(no message)',
    parentIds,
    snapshot,
    author: sanitizePlayerName(raw.author, 'unknown'),
    ...(authorColor ? { authorColor } : {}),
    ...(authorAvatar ? { authorAvatar } : {}),
  };
}

function validateRemote(raw: unknown): RemoteState | null {
  if (!isPlainRecord(raw) || hasForbiddenKey(raw)) return null;
  if (typeof raw.name !== 'string' || raw.name.length === 0 || raw.name.length > 32) return null;
  if (!isPlainRecord(raw.branches) || hasForbiddenKey(raw.branches)) return null;
  if (!isPlainRecord(raw.commits) || hasForbiddenKey(raw.commits)) return null;

  const commitEntries = Object.entries(raw.commits);
  if (commitEntries.length > MAX_COMMITS_PER_REMOTE) return null;

  const commits: Record<string, Commit> = {};
  for (const [id, c] of commitEntries) {
    if (FORBIDDEN_KEYS.has(id)) return null;
    const valid = validateCommit(c);
    if (!valid || valid.id !== id) return null;
    commits[id] = valid;
  }

  const branches: Record<string, string> = {};
  for (const [branch, tipId] of Object.entries(raw.branches)) {
    if (
      FORBIDDEN_KEYS.has(branch) ||
      branch.length === 0 ||
      branch.length > MAX_BRANCH_NAME_LENGTH ||
      !SAFE_BRANCH_PATTERN.test(branch)
    ) {
      return null;
    }
    if (typeof tipId !== 'string' || tipId.length === 0 || tipId.length > 64) return null;
    branches[branch] = tipId;
  }

  const prs: PullRequest[] = [];
  if (Array.isArray(raw.prs)) {
    const allowedStatuses = new Set(['open', 'approved', 'changes-requested', 'merged']);
    const allowedVerdicts = new Set(['comment', 'approve', 'request-changes']);
    const allowedStrategies = new Set(['merge-commit', 'squash', 'rebase']);
    for (const item of raw.prs.slice(0, 50)) {
      if (!isPlainRecord(item) || hasForbiddenKey(item)) return null;
      if (typeof item.id !== 'number' || !Number.isInteger(item.id) || item.id < 0) return null;
      if (typeof item.title !== 'string') return null;
      if (typeof item.sourceBranch !== 'string' || !SAFE_BRANCH_PATTERN.test(item.sourceBranch)) {
        return null;
      }
      if (typeof item.targetBranch !== 'string' || !SAFE_BRANCH_PATTERN.test(item.targetBranch)) {
        return null;
      }
      if (typeof item.status !== 'string' || !allowedStatuses.has(item.status)) return null;
      const reviews: PullRequest['reviews'] = [];
      if (Array.isArray(item.reviews)) {
        for (const rev of item.reviews.slice(0, 50)) {
          if (!isPlainRecord(rev) || hasForbiddenKey(rev)) return null;
          if (typeof rev.author !== 'string' || typeof rev.body !== 'string') return null;
          if (typeof rev.verdict !== 'string' || !allowedVerdicts.has(rev.verdict)) return null;
          reviews.push({
            author: sanitizePlayerName(rev.author, 'reviewer'),
            verdict: rev.verdict as PullRequest['reviews'][number]['verdict'],
            body: sanitizeDisplayText(rev.body, 280),
          });
        }
      }
      prs.push({
        id: item.id,
        title: sanitizeCommitMessage(item.title) || `PR #${item.id}`,
        sourceBranch: item.sourceBranch.slice(0, MAX_BRANCH_NAME_LENGTH),
        targetBranch: item.targetBranch.slice(0, MAX_BRANCH_NAME_LENGTH),
        status: item.status as PullRequest['status'],
        reviews,
        hasConflict: Boolean(item.hasConflict),
        mergeStrategy:
          typeof item.mergeStrategy === 'string' && allowedStrategies.has(item.mergeStrategy)
            ? (item.mergeStrategy as PullRequest['mergeStrategy'])
            : undefined,
      });
    }
  }

  return {
    name: stripUnsafeChars(raw.name),
    url: typeof raw.url === 'string' ? sanitizeDisplayText(raw.url, 200) : undefined,
    branches,
    commits,
    prs,
  };
}

function validateFeedEntry(raw: unknown): RoomFeedEntry | null {
  if (!isPlainRecord(raw) || hasForbiddenKey(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 80) return null;
  if (typeof raw.playerId !== 'string' || raw.playerId.length === 0 || raw.playerId.length > 64) {
    return null;
  }
  if (typeof raw.playerName !== 'string') return null;
  if (typeof raw.color !== 'string' || !HEX_COLOR_PATTERN.test(raw.color)) return null;
  if (typeof raw.command !== 'string') return null;
  if (typeof raw.summary !== 'string') return null;
  if (typeof raw.timestamp !== 'number' || !Number.isFinite(raw.timestamp)) return null;

  const allowedKinds = new Set(['command', 'conflict', 'error', 'system', 'quest']);
  if (typeof raw.kind !== 'string' || !allowedKinds.has(raw.kind)) return null;

  return {
    id: stripUnsafeChars(raw.id),
    playerId: stripUnsafeChars(raw.playerId),
    playerName: sanitizePlayerName(raw.playerName),
    color: raw.color,
    command: sanitizeDisplayText(raw.command, MAX_COMMAND_LENGTH),
    summary: sanitizeDisplayText(raw.summary, MAX_SUMMARY_LENGTH),
    kind: raw.kind as RoomFeedEntry['kind'],
    timestamp: raw.timestamp,
  };
}

/**
 * Runtime schema validator for untrusted cross-tab / network RoomMessages.
 * Returns a sanitized RoomMessage or null if invalid.
 */
export function validateRoomMessage(raw: unknown): RoomMessage | null {
  if (!isPlainRecord(raw) || hasForbiddenKey(raw)) return null;
  if (typeof raw.roomCode !== 'string') return null;
  const roomCode = sanitizeRoomCode(raw.roomCode);
  if (!roomCode) return null;

  switch (raw.type) {
    case 'JOIN': {
      const player = validatePlayer(raw.player);
      if (!player) return null;
      if (raw.sessionToken !== undefined) {
        if (
          typeof raw.sessionToken !== 'string' ||
          !SAFE_SESSION_TOKEN_PATTERN.test(raw.sessionToken)
        ) {
          return null;
        }
        return { type: 'JOIN', roomCode, player, sessionToken: raw.sessionToken };
      }
      return { type: 'JOIN', roomCode, player };
    }
    case 'LEAVE': {
      if (typeof raw.playerId !== 'string' || raw.playerId.length === 0 || raw.playerId.length > 64) {
        return null;
      }
      const timestamp =
        typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
          ? raw.timestamp
          : undefined;
      return {
        type: 'LEAVE',
        roomCode,
        playerId: stripUnsafeChars(raw.playerId),
        timestamp,
      };
    }
    case 'REACTION': {
      if (!isPlainRecord(raw.reaction) || hasForbiddenKey(raw.reaction)) return null;
      const r = raw.reaction;
      if (typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 80) return null;
      if (typeof r.playerId !== 'string' || r.playerId.length === 0 || r.playerId.length > 64) {
        return null;
      }
      if (typeof r.playerName !== 'string') return null;
      if (typeof r.color !== 'string' || !HEX_COLOR_PATTERN.test(r.color)) return null;
      if (
        typeof r.emoji !== 'string' ||
        !(REACTION_EMOJIS as readonly string[]).includes(r.emoji)
      ) {
        return null;
      }
      if (typeof r.timestamp !== 'number' || !Number.isFinite(r.timestamp)) return null;

      return {
        type: 'REACTION',
        roomCode,
        reaction: {
          id: stripUnsafeChars(r.id),
          playerId: stripUnsafeChars(r.playerId),
          playerName: sanitizePlayerName(r.playerName),
          color: r.color,
          emoji: r.emoji,
          timestamp: r.timestamp,
        },
      };
    }
    case 'EDITING': {
      if (
        typeof raw.playerId !== 'string' ||
        raw.playerId.length === 0 ||
        raw.playerId.length > 64
      ) {
        return null;
      }
      if (typeof raw.timestamp !== 'number' || !Number.isFinite(raw.timestamp)) return null;
      if (raw.file !== null) {
        if (
          typeof raw.file !== 'string' ||
          raw.file.length === 0 ||
          raw.file.length > 120 ||
          raw.file.includes('..')
        ) {
          return null;
        }
      }
      return {
        type: 'EDITING',
        roomCode,
        playerId: stripUnsafeChars(raw.playerId),
        file: raw.file === null ? null : stripUnsafeChars(raw.file),
        timestamp: raw.timestamp,
      };
    }
    case 'REQUEST_SYNC': {
      if (
        typeof raw.fromPlayerId !== 'string' ||
        raw.fromPlayerId.length === 0 ||
        raw.fromPlayerId.length > 64
      ) {
        return null;
      }
      return {
        type: 'REQUEST_SYNC',
        roomCode,
        fromPlayerId: stripUnsafeChars(raw.fromPlayerId),
      };
    }
    case 'COMMAND_SYNC': {
      const player = validatePlayer(raw.player);
      const remote = validateRemote(raw.remote);
      const entry = validateFeedEntry(raw.entry);
      if (!player || !remote || !entry) return null;
      return {
        type: 'COMMAND_SYNC',
        roomCode,
        player,
        remote,
        entry,
        conflictSeen: Boolean(raw.conflictSeen),
        resolvedAfterConflict: Boolean(raw.resolvedAfterConflict),
      };
    }
    case 'STATE_SYNC': {
      if (!isPlainRecord(raw.room) || hasForbiddenKey(raw.room)) return null;
      if (typeof raw.room.code !== 'string') return null;
      const innerCode = sanitizeRoomCode(raw.room.code);
      if (!innerCode || innerCode !== roomCode) return null;
      if (!isPlainRecord(raw.room.players) || hasForbiddenKey(raw.room.players)) return null;
      const remote = validateRemote(raw.room.remote);
      if (!remote || !Array.isArray(raw.room.feed) || raw.room.feed.length > 40) return null;

      const players: Record<string, RoomPlayer> = {};
      for (const [id, p] of Object.entries(raw.room.players)) {
        if (FORBIDDEN_KEYS.has(id)) return null;
        const validP = validatePlayer(p);
        if (!validP || validP.id !== id) return null;
        players[id] = validP;
      }

      const feed: RoomFeedEntry[] = [];
      for (const item of raw.room.feed) {
        const validEntry = validateFeedEntry(item);
        if (!validEntry) return null;
        feed.push(validEntry);
      }

      return {
        type: 'STATE_SYNC',
        roomCode,
        room: {
          code: innerCode,
          players,
          remote,
          feed,
          conflictSeen: Boolean(raw.room.conflictSeen),
          resolvedAfterConflict: Boolean(raw.room.resolvedAfterConflict),
        },
      };
    }
    default:
      return null;
  }
}
