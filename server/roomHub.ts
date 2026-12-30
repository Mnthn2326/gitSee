import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createInitialState } from '../src/engine/initialState';
import {
  applyRoomMessage,
  createRoomState,
  dedupePlayerName,
  type RoomMessage,
  type RoomPlayer,
  type RoomState,
} from '../src/engine/room';
import { validateRoomMessage } from '../src/engine/sanitize';
import type { RoomInfoPayload, ServerToClientMessage } from '../src/multiplayer/protocol';
import { RoomCodeRateLimiter } from './wsSecurity';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_WS_MESSAGE_BYTES = 256 * 1024;
export const DEFAULT_DISCONNECT_GRACE_MS = 15_000;
export const DEFAULT_AUTH_TIMEOUT_MS = 30_000;

export interface SocketLike {
  send(data: string): void;
  close?: () => void;
}

export interface RoomHubOptions {
  roomCode?: string;
  shareUrl?: string;
  urls?: string[];
  qrDataUrl?: string;
  graceMs?: number;
  authTimeoutMs?: number;
  now?: () => number;
}

export function generateRoomCode(length = 6): string {
  const bytes = randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function hashSessionToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

function generatePlayerId(): string {
  return randomBytes(6).toString('hex');
}

function formatCooldown(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return mins === 1 ? '1 minute' : `${mins} minutes`;
  }
  return seconds === 1 ? '1 second' : `${seconds} seconds`;
}

function constantTimeCodeMatch(expected: string, provided: string): boolean {
  const a = hashSessionToken(expected.toUpperCase());
  const b = hashSessionToken(provided.toUpperCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

export class RoomHub {
  private room: RoomState;
  private readonly graceMs: number;
  private readonly authTimeoutMs: number;
  private readonly now: () => number;
  private readonly rateLimiter: RoomCodeRateLimiter;
  private shareUrl: string;
  private urls: string[];
  private qrDataUrl: string;

  private readonly clients = new Set<SocketLike>();
  private readonly unauthClients = new Set<SocketLike>();
  private readonly socketClientKey = new Map<SocketLike, string>();
  private readonly authTimers = new Map<SocketLike, ReturnType<typeof setTimeout>>();
  private readonly socketToPlayer = new Map<SocketLike, string>();
  private readonly playerToSockets = new Map<string, Set<SocketLike>>();
  private readonly playerTokens = new Map<string, Buffer>();
  private readonly leaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: RoomHubOptions = {}) {
    const code = options.roomCode ?? generateRoomCode(6);
    const initial = createInitialState();
    this.room = createRoomState(code, initial.remote);
    this.graceMs = options.graceMs ?? DEFAULT_DISCONNECT_GRACE_MS;
    this.authTimeoutMs = options.authTimeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
    this.rateLimiter = new RoomCodeRateLimiter(this.now);
    this.shareUrl = options.shareUrl ?? '';
    this.urls = options.urls ?? [];
    this.qrDataUrl = options.qrDataUrl ?? '';
  }

  getRoomCode(): string {
    return this.room.code;
  }

  getRoomState(): RoomState {
    return this.room;
  }

  setShareInfo(info: { shareUrl: string; urls: string[]; qrDataUrl: string }): void {
    this.shareUrl = info.shareUrl;
    this.urls = info.urls;
    this.qrDataUrl = info.qrDataUrl;
  }

  getRoomInfo(): RoomInfoPayload {
    return {
      roomCode: this.room.code,
      shareUrl: this.shareUrl,
      urls: this.urls,
      qrDataUrl: this.qrDataUrl,
      playerCount: Object.keys(this.room.players).length,
    };
  }

  handleConnect(socket: SocketLike, clientKey = 'default'): void {
    this.unauthClients.add(socket);
    this.socketClientKey.set(socket, clientKey);

    const authTimer = setTimeout(() => {
      this.authTimers.delete(socket);
      if (!this.unauthClients.has(socket)) return;
      this.sendError(socket, 'Room code required. Connection closed.');
      this.unauthClients.delete(socket);
      this.socketClientKey.delete(socket);
      socket.close?.();
    }, this.authTimeoutMs);
    this.authTimers.set(socket, authTimer);

    // Never send room code, room state, share URL, or QR before a valid room code is provided.
    this.send(socket, {
      type: 'WELCOME',
      requiresRoomCode: true,
    });
  }

  handleDisconnect(socket: SocketLike): void {
    this.cancelAuthTimer(socket);
    this.unauthClients.delete(socket);
    this.clients.delete(socket);
    this.socketClientKey.delete(socket);
    const playerId = this.socketToPlayer.get(socket);
    this.socketToPlayer.delete(socket);
    if (!playerId) return;

    const sockets = this.playerToSockets.get(playerId);
    if (sockets) {
      sockets.delete(socket);
      if (sockets.size === 0) {
        this.playerToSockets.delete(playerId);
        this.scheduleLeave(playerId);
      }
    }
  }

  handleRawMessage(socket: SocketLike, raw: string | Buffer): void {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    if (Buffer.byteLength(text, 'utf8') > MAX_WS_MESSAGE_BYTES) {
      this.sendError(socket, 'Message too large and was ignored.');
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      this.sendError(socket, 'Invalid JSON message.');
      return;
    }

    const valid = validateRoomMessage(parsed);
    if (!valid) {
      this.sendError(socket, 'Invalid room message format.');
      return;
    }

    const clientKey = this.socketClientKey.get(socket) ?? 'default';
    if (!this.clients.has(socket)) {
      const lock = this.rateLimiter.checkLocked(clientKey);
      if (lock.locked) {
        this.sendError(
          socket,
          `Too many wrong room codes. Try again in ${formatCooldown(lock.retryAfterSeconds)}.`,
        );
        return;
      }
    }

    if (!constantTimeCodeMatch(this.room.code, valid.roomCode)) {
      const failure = this.rateLimiter.recordFailure(clientKey, valid.roomCode);
      if (failure.retryAfterSeconds > 0) {
        this.sendError(
          socket,
          `Too many wrong room codes. Try again in ${formatCooldown(failure.retryAfterSeconds)}.`,
        );
      } else {
        this.sendError(socket, 'Incorrect room code. Check the code and try again.');
      }
      return;
    }

    if (!this.clients.has(socket) && valid.type !== 'JOIN') {
      this.sendError(socket, 'Join the room with a valid room code first.');
      return;
    }

    this.processMessage(socket, valid);
  }

  private processMessage(socket: SocketLike, message: RoomMessage): void {
    switch (message.type) {
      case 'JOIN': {
        const providedToken = message.sessionToken;
        let playerId: string;
        let sessionToken: string;

        if (providedToken !== undefined) {
          if (!this.verifySessionToken(message.player.id, providedToken)) {
            this.sendError(socket, 'Invalid or expired session token. Please join again.');
            return;
          }
          playerId = message.player.id;
          sessionToken = providedToken;
        } else {
          if (this.room.players[message.player.id] || this.playerTokens.has(message.player.id)) {
            this.sendError(socket, 'Session token required to rejoin as an existing player.');
            return;
          }
          playerId = this.allocatePlayerId();
          sessionToken = generateSessionToken();
          this.playerTokens.set(playerId, hashSessionToken(sessionToken));
        }

        this.cancelAuthTimer(socket);
        this.unauthClients.delete(socket);
        this.clients.add(socket);
        this.rateLimiter.recordSuccess(this.socketClientKey.get(socket) ?? 'default');

        this.cancelLeaveTimer(playerId);
        this.bindSocketToPlayer(socket, playerId);

        const existingPlayer = this.room.players[playerId];
        const { name, renamedFrom } = dedupePlayerName(
          this.room.players,
          message.player.name,
          playerId,
        );

        const canonicalPlayer: RoomPlayer = {
          ...message.player,
          id: playerId,
          name,
          lastSeenAt: this.now(),
        };

        // Never include sessionToken in RoomState or peer broadcasts.
        const joinMessage: RoomMessage = {
          type: 'JOIN',
          roomCode: this.room.code,
          player: canonicalPlayer,
        };

        this.room = applyRoomMessage(this.room, joinMessage);

        this.send(socket, {
          type: 'JOINED',
          roomCode: this.room.code,
          player: canonicalPlayer,
          sessionToken,
          ...(renamedFrom ? { renamedFrom } : {}),
          room: this.room,
          shareUrl: this.shareUrl,
          urls: this.urls,
          qrDataUrl: this.qrDataUrl,
        });

        // Broadcast to peers (skip duplicate join noise if reconnecting with same state)
        if (!existingPlayer || existingPlayer.name !== canonicalPlayer.name || existingPlayer.color !== canonicalPlayer.color || existingPlayer.avatar !== canonicalPlayer.avatar || existingPlayer.branch !== canonicalPlayer.branch) {
          this.broadcast(joinMessage, socket);
        }
        return;
      }

      case 'LEAVE': {
        const boundId = this.socketToPlayer.get(socket);
        if (!boundId || boundId !== message.playerId) {
          this.sendError(socket, 'Cannot leave on behalf of another player.');
          return;
        }
        this.removePlayerImmediately(boundId);
        this.unbindSocket(socket);
        this.clients.delete(socket);
        this.unauthClients.add(socket);
        return;
      }

      case 'REQUEST_SYNC': {
        this.send(socket, {
          type: 'STATE_SYNC',
          roomCode: this.room.code,
          room: this.room,
        });
        return;
      }

      case 'STATE_SYNC': {
        // Server is authoritative for room state; ignore client-pushed full STATE_SYNC overwrites.
        return;
      }

      case 'COMMAND_SYNC': {
        const boundId = this.socketToPlayer.get(socket);
        if (!boundId || boundId !== message.player.id || boundId !== message.entry.playerId) {
          this.sendError(socket, 'Join the room before sending commands.');
          return;
        }
        const authoritative = this.room.players[boundId];
        if (!authoritative) {
          this.sendError(socket, 'Player session not found in room.');
          return;
        }

        const canonicalMsg: RoomMessage = {
          ...message,
          player: {
            ...message.player,
            id: boundId,
            name: authoritative.name,
            lastSeenAt: this.now(),
          },
          entry: {
            ...message.entry,
            playerId: boundId,
            playerName: authoritative.name,
            timestamp: this.now(),
          },
        };

        this.room = applyRoomMessage(this.room, canonicalMsg);
        this.broadcast(canonicalMsg, socket);
        return;
      }

      case 'REACTION': {
        const boundId = this.socketToPlayer.get(socket);
        if (!boundId || boundId !== message.reaction.playerId) {
          this.sendError(socket, 'Join the room before sending reactions.');
          return;
        }
        const authoritative = this.room.players[boundId];
        if (!authoritative) {
          this.sendError(socket, 'Player session not found in room.');
          return;
        }

        const canonicalMsg: RoomMessage = {
          type: 'REACTION',
          roomCode: this.room.code,
          reaction: {
            ...message.reaction,
            playerId: boundId,
            playerName: authoritative.name,
            color: authoritative.color,
            timestamp: this.now(),
          },
        };

        this.room = applyRoomMessage(this.room, canonicalMsg);
        this.broadcast(canonicalMsg, socket);
        return;
      }

      case 'EDITING': {
        const boundId = this.socketToPlayer.get(socket);
        if (!boundId || boundId !== message.playerId) {
          this.sendError(socket, 'Join the room before updating editing status.');
          return;
        }
        const canonicalMsg: RoomMessage = {
          ...message,
          playerId: boundId,
          timestamp: this.now(),
        };
        this.room = applyRoomMessage(this.room, canonicalMsg);
        this.broadcast(canonicalMsg, socket);
        return;
      }
    }
  }

  private bindSocketToPlayer(socket: SocketLike, playerId: string): void {
    const prevId = this.socketToPlayer.get(socket);
    if (prevId && prevId !== playerId) {
      this.unbindSocket(socket);
    }
    this.socketToPlayer.set(socket, playerId);
    let set = this.playerToSockets.get(playerId);
    if (!set) {
      set = new Set();
      this.playerToSockets.set(playerId, set);
    }
    set.add(socket);
  }

  private unbindSocket(socket: SocketLike): void {
    const playerId = this.socketToPlayer.get(socket);
    this.socketToPlayer.delete(socket);
    if (!playerId) return;
    const set = this.playerToSockets.get(playerId);
    if (set) {
      set.delete(socket);
      if (set.size === 0) {
        this.playerToSockets.delete(playerId);
      }
    }
  }

  private scheduleLeave(playerId: string): void {
    this.cancelLeaveTimer(playerId);
    if (!this.room.players[playerId]) return;
    const timer = setTimeout(() => {
      this.leaveTimers.delete(playerId);
      const stillConnected = this.playerToSockets.get(playerId);
      if (stillConnected && stillConnected.size > 0) return;
      this.removePlayerImmediately(playerId);
    }, this.graceMs);
    this.leaveTimers.set(playerId, timer);
  }

  private cancelAuthTimer(socket: SocketLike): void {
    const timer = this.authTimers.get(socket);
    if (timer) {
      clearTimeout(timer);
      this.authTimers.delete(socket);
    }
  }

  private cancelLeaveTimer(playerId: string): void {
    const timer = this.leaveTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      this.leaveTimers.delete(playerId);
    }
  }

  private allocatePlayerId(): string {
    let candidate = generatePlayerId();
    while (this.room.players[candidate] || this.playerTokens.has(candidate)) {
      candidate = generatePlayerId();
    }
    return candidate;
  }

  private verifySessionToken(playerId: string, provided: string): boolean {
    const stored = this.playerTokens.get(playerId);
    if (!stored) return false;
    const candidate = hashSessionToken(provided);
    return stored.length === candidate.length && timingSafeEqual(stored, candidate);
  }

  private removePlayerImmediately(playerId: string): void {
    this.cancelLeaveTimer(playerId);
    this.playerTokens.delete(playerId);
    if (!this.room.players[playerId]) return;
    const leaveMsg: RoomMessage = {
      type: 'LEAVE',
      roomCode: this.room.code,
      playerId,
      timestamp: this.now(),
    };
    this.room = applyRoomMessage(this.room, leaveMsg);
    this.broadcast(leaveMsg);
  }

  private send(socket: SocketLike, payload: ServerToClientMessage): void {
    try {
      socket.send(JSON.stringify(payload));
    } catch {
      // Ignore closed-socket send errors
    }
  }

  private sendError(socket: SocketLike, message: string): void {
    this.send(socket, { type: 'SERVER_ERROR', message });
  }

  private broadcast(payload: ServerToClientMessage, exclude?: SocketLike): void {
    const encoded = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client === exclude) continue;
      try {
        client.send(encoded);
      } catch {
        // Ignore broken clients; close handler cleans them up
      }
    }
  }

  dispose(): void {
    for (const timer of this.authTimers.values()) {
      clearTimeout(timer);
    }
    this.authTimers.clear();
    for (const timer of this.leaveTimers.values()) {
      clearTimeout(timer);
    }
    this.leaveTimers.clear();
    this.playerTokens.clear();
    this.rateLimiter.clear();
    this.clients.clear();
    this.unauthClients.clear();
    this.socketClientKey.clear();
    this.socketToPlayer.clear();
    this.playerToSockets.clear();
  }
}
