import { describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../initialState';
import { dedupePlayerName, type RoomPlayer } from '../room';
import { RoomHub, generateRoomCode, type SocketLike } from '../../../server/roomHub';
import type { ServerToClientMessage } from '../../multiplayer/protocol';
import { makeSafeId } from '../../utils/browserSafe';

function createFakeSocket() {
  const sent: ServerToClientMessage[] = [];
  const socket: SocketLike = {
    send(data: string) {
      sent.push(JSON.parse(data) as ServerToClientMessage);
    },
  };
  return { socket, sent };
}

function makePlayer(overrides: Partial<RoomPlayer> = {}): RoomPlayer {
  return {
    id: overrides.id ?? 'p1',
    name: overrides.name ?? 'Sam',
    color: overrides.color ?? '#2563eb',
    avatar: overrides.avatar ?? '🦊',
    branch: overrides.branch ?? 'main',
    lastSeenAt: overrides.lastSeenAt ?? 1000,
  };
}

describe('generateRoomCode', () => {
  it('generates valid 6-character unambiguous room codes', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateRoomCode(6);
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    }
  });
});

describe('dedupePlayerName', () => {
  it('appends numbers for case-insensitive duplicates and keeps own name on refresh', () => {
    const players: Record<string, RoomPlayer> = {
      p1: makePlayer({ id: 'p1', name: 'Sam' }),
      p2: makePlayer({ id: 'p2', name: 'sam 2' }),
    };

    expect(dedupePlayerName(players, 'Sam', 'p1')).toEqual({ name: 'Sam' });
    expect(dedupePlayerName(players, 'sam', 'p3')).toEqual({ name: 'sam 3', renamedFrom: 'sam' });
    expect(dedupePlayerName(players, 'Nora', 'p3')).toEqual({ name: 'Nora' });
  });

  it('truncates long names so numbered suffix stays within maxLength', () => {
    const longName = 'ABCDEFGHIJKLMNOPQR'; // 18 chars
    const players: Record<string, RoomPlayer> = {
      p1: makePlayer({ id: 'p1', name: longName }),
    };
    const res = dedupePlayerName(players, longName, 'p2', 18);
    expect(res.name.length).toBeLessThanOrEqual(18);
    expect(res.name.endsWith(' 2')).toBe(true);
    expect(res.renamedFrom).toBe(longName);
  });
});

describe('RoomHub validation, duplicate names, and reconnect', () => {
  it('sends no room code or state before a valid code, returns share info on JOINED, and rate-limits wrong codes', () => {
    vi.useFakeTimers();
    try {
      const hub = new RoomHub({
        roomCode: 'AB12CD',
        shareUrl: 'http://192.168.1.10:3000/#room=AB12CD',
        urls: ['http://192.168.1.10:3000/#room=AB12CD'],
        qrDataUrl: 'data:image/png;base64,abc',
        graceMs: 5000,
        authTimeoutMs: 2000,
      });

      let closed = false;
      const a = createFakeSocket();
      a.socket.close = () => {
        closed = true;
      };
      hub.handleConnect(a.socket, '10.0.0.1');

      // Pre-auth WELCOME must NOT leak room code, room state, shareUrl, or QR
      expect(a.sent[0]).toEqual({
        type: 'WELCOME',
        requiresRoomCode: true,
      });
      const serializedWelcome = JSON.stringify(a.sent[0]);
      expect(serializedWelcome).not.toContain('AB12CD');
      expect(serializedWelcome).not.toContain('shareUrl');
      expect(serializedWelcome).not.toContain('qrDataUrl');

      // Unauthenticated socket cannot request state sync
      hub.handleRawMessage(
        a.socket,
        JSON.stringify({ type: 'REQUEST_SYNC', roomCode: 'AB12CD', fromPlayerId: 'p1' }),
      );
      expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

      // Invalid JSON
      hub.handleRawMessage(a.socket, '{bad json');
      expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

      // Prototype pollution key
      hub.handleRawMessage(
        a.socket,
        '{"type":"JOIN","roomCode":"AB12CD","__proto__":{"polluted":true},"player":{"id":"p1","name":"Eve","color":"#2563eb","branch":"main","lastSeenAt":1}}',
      );
      expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

      // 5 unique wrong room codes trigger cooldown without echoing real code
      for (let i = 1; i <= 5; i += 1) {
        hub.handleRawMessage(
          a.socket,
          JSON.stringify({ type: 'JOIN', roomCode: `BAD00${i}`, player: makePlayer() }),
        );
        const err = a.sent.at(-1);
        expect(err?.type).toBe('SERVER_ERROR');
        if (err?.type === 'SERVER_ERROR') {
          expect(err.message).not.toContain('AB12CD');
        }
      }
      // 6th attempt even with right code is blocked while locked out
      hub.handleRawMessage(
        a.socket,
        JSON.stringify({ type: 'JOIN', roomCode: 'AB12CD', player: makePlayer() }),
      );
      expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

      // Auth timeout closes unjoined socket
      vi.advanceTimersByTime(2001);
      expect(closed).toBe(true);

      // Different IP can join with valid code and receives share/QR info in JOINED
      const b = createFakeSocket();
      hub.handleConnect(b.socket, '10.0.0.2');
      hub.handleRawMessage(
        b.socket,
        JSON.stringify({ type: 'JOIN', roomCode: 'AB12CD', player: makePlayer({ name: 'Ada' }) }),
      );
      const joined = b.sent.find((m) => m.type === 'JOINED');
      expect(joined).toMatchObject({
        type: 'JOINED',
        roomCode: 'AB12CD',
        shareUrl: 'http://192.168.1.10:3000/#room=AB12CD',
        qrDataUrl: 'data:image/png;base64,abc',
      });

      // Unjoined bystander socket must NOT receive peer broadcasts
      const bystander = createFakeSocket();
      hub.handleConnect(bystander.socket, '10.0.0.3');
      const init = createInitialState();
      hub.handleRawMessage(
        b.socket,
        JSON.stringify({
          type: 'COMMAND_SYNC',
          roomCode: 'AB12CD',
          player: joined?.type === 'JOINED' ? joined.player : makePlayer(),
          remote: init.remote,
          entry: {
            id: 'e1',
            playerId: joined?.type === 'JOINED' ? joined.player.id : 'p1',
            playerName: 'Ada',
            color: '#2563eb',
            command: 'git status',
            summary: 'Ada ran git status',
            kind: 'command',
            timestamp: 1000,
          },
        }),
      );
      expect(bystander.sent.filter((m) => m.type === 'COMMAND_SYNC')).toHaveLength(0);

      hub.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('deduplicates duplicate names and prevents spoofing another player id', () => {
    const hub = new RoomHub({ roomCode: 'LAB789', graceMs: 5000 });
    const a = createFakeSocket();
    const b = createFakeSocket();
    hub.handleConnect(a.socket);
    hub.handleConnect(b.socket);

    hub.handleRawMessage(
      a.socket,
      JSON.stringify({ type: 'JOIN', roomCode: 'LAB789', player: makePlayer({ id: 'p1', name: 'Nora' }) }),
    );
    const aJoined = a.sent.find((m) => m.type === 'JOINED');
    expect(aJoined?.type).toBe('JOINED');
    const aId = aJoined?.type === 'JOINED' ? aJoined.player.id : '';

    hub.handleRawMessage(
      b.socket,
      JSON.stringify({ type: 'JOIN', roomCode: 'LAB789', player: makePlayer({ id: 'p2', name: 'nora' }) }),
    );

    const bJoined = b.sent.find((m) => m.type === 'JOINED');
    expect(bJoined?.type).toBe('JOINED');
    const bId = bJoined?.type === 'JOINED' ? bJoined.player.id : '';
    if (bJoined?.type === 'JOINED') {
      expect(bJoined.player.name).toBe('nora 2');
      expect(bJoined.renamedFrom).toBe('nora');
    }

    // Attempt to LEAVE on behalf of aId from b's socket
    hub.handleRawMessage(
      b.socket,
      JSON.stringify({ type: 'LEAVE', roomCode: 'LAB789', playerId: aId }),
    );
    expect(b.sent.at(-1)?.type).toBe('SERVER_ERROR');
    expect(hub.getRoomState().players[aId]).toBeDefined();

    // Legitimate leave removes immediately and revokes session token
    const bToken = bJoined?.type === 'JOINED' ? bJoined.sessionToken : '';
    hub.handleRawMessage(
      b.socket,
      JSON.stringify({ type: 'LEAVE', roomCode: 'LAB789', playerId: bId }),
    );
    expect(hub.getRoomState().players[bId]).toBeUndefined();
    hub.handleRawMessage(
      b.socket,
      JSON.stringify({
        type: 'JOIN',
        roomCode: 'LAB789',
        sessionToken: bToken,
        player: makePlayer({ id: bId, name: 'nora 2' }),
      }),
    );
    expect(b.sent.at(-1)?.type).toBe('SERVER_ERROR');
    hub.dispose();
  });

  it('assigns a server player ID and private session token, blocking impersonation without the token', () => {
    const hub = new RoomHub({ roomCode: 'SEC123', graceMs: 5000 });
    const a = createFakeSocket();
    const attacker = createFakeSocket();
    hub.handleConnect(a.socket);
    hub.handleConnect(attacker.socket);

    hub.handleRawMessage(
      a.socket,
      JSON.stringify({ type: 'JOIN', roomCode: 'SEC123', player: makePlayer({ id: 'client-chosen', name: 'Nora' }) }),
    );
    const aJoined = a.sent.find((m) => m.type === 'JOINED');
    expect(aJoined?.type).toBe('JOINED');
    if (aJoined?.type !== 'JOINED') return;

    const token = (aJoined as { sessionToken?: string }).sessionToken;
    expect(typeof token).toBe('string');
    expect(token!.length).toBeGreaterThanOrEqual(32);
    // Server assigns its own ID instead of trusting client-chosen id
    expect(aJoined.player.id).not.toBe('client-chosen');

    // Token must never be stored in room state or broadcast to peers
    expect(JSON.stringify(hub.getRoomState())).not.toContain(token!);
    expect(JSON.stringify(attacker.sent)).not.toContain(token!);

    // Impersonation without token fails
    hub.handleRawMessage(
      attacker.socket,
      JSON.stringify({ type: 'JOIN', roomCode: 'SEC123', player: makePlayer({ id: aJoined.player.id, name: 'Evil' }) }),
    );
    expect(attacker.sent.at(-1)?.type).toBe('SERVER_ERROR');
    expect(hub.getRoomState().players[aJoined.player.id]?.name).toBe('Nora');

    // Impersonation with wrong token fails
    hub.handleRawMessage(
      attacker.socket,
      JSON.stringify({
        type: 'JOIN',
        roomCode: 'SEC123',
        sessionToken: 'wrong_token_0000000000000000000000000000000',
        player: makePlayer({ id: aJoined.player.id, name: 'Evil' }),
      }),
    );
    expect(attacker.sent.at(-1)?.type).toBe('SERVER_ERROR');
    expect(hub.getRoomState().players[aJoined.player.id]?.name).toBe('Nora');

    hub.dispose();
  });

  it('reconnects a player seamlessly within the grace period only with the valid token and revokes on expiry/leave', () => {
    vi.useFakeTimers();
    try {
      const hub = new RoomHub({ roomCode: 'REF246', graceMs: 1000 });
      const s1 = createFakeSocket();
      hub.handleConnect(s1.socket);
      hub.handleRawMessage(
        s1.socket,
        JSON.stringify({ type: 'JOIN', roomCode: 'REF246', player: makePlayer({ id: 'p1', name: 'Kai' }) }),
      );
      const joined1 = s1.sent.find((m) => m.type === 'JOINED');
      expect(joined1?.type).toBe('JOINED');
      if (joined1?.type !== 'JOINED') return;
      const kaiId = joined1.player.id;
      const kaiToken = (joined1 as { sessionToken?: string }).sessionToken;
      expect(kaiToken).toBeDefined();

      // Simulate browser refresh disconnect
      hub.handleDisconnect(s1.socket);
      expect(hub.getRoomState().players[kaiId]).toBeDefined();

      // Attacker cannot hijack Kai during grace period without the token
      const hijacker = createFakeSocket();
      hub.handleConnect(hijacker.socket);
      hub.handleRawMessage(
        hijacker.socket,
        JSON.stringify({ type: 'JOIN', roomCode: 'REF246', player: makePlayer({ id: kaiId, name: 'Hijacker' }) }),
      );
      expect(hijacker.sent.at(-1)?.type).toBe('SERVER_ERROR');
      expect(hub.getRoomState().players[kaiId]?.name).toBe('Kai');

      // Legitimate reconnect with valid token succeeds and keeps Kai's name
      vi.advanceTimersByTime(500);
      const s2 = createFakeSocket();
      hub.handleConnect(s2.socket);
      hub.handleRawMessage(
        s2.socket,
        JSON.stringify({
          type: 'JOIN',
          roomCode: 'REF246',
          sessionToken: kaiToken,
          player: makePlayer({ id: kaiId, name: 'Kai' }),
        }),
      );
      const joined2 = s2.sent.find((m) => m.type === 'JOINED');
      expect(joined2?.type).toBe('JOINED');
      if (joined2?.type === 'JOINED') {
        expect(joined2.player.id).toBe(kaiId);
        expect(joined2.player.name).toBe('Kai');
      }

      vi.advanceTimersByTime(2000);
      expect(hub.getRoomState().players[kaiId]?.name).toBe('Kai');

      // Disconnect without reconnecting — removed and token revoked after grace period
      hub.handleDisconnect(s2.socket);
      vi.advanceTimersByTime(1001);
      expect(hub.getRoomState().players[kaiId]).toBeUndefined();

      // Old token can no longer reclaim after expiry
      const s3 = createFakeSocket();
      hub.handleConnect(s3.socket);
      hub.handleRawMessage(
        s3.socket,
        JSON.stringify({
          type: 'JOIN',
          roomCode: 'REF246',
          sessionToken: kaiToken,
          player: makePlayer({ id: kaiId, name: 'Kai' }),
        }),
      );
      expect(s3.sent.at(-1)?.type).toBe('SERVER_ERROR');
      hub.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('makeSafeId HTTP fallback', () => {
  it('returns an identifier even when crypto.randomUUID is unavailable', () => {
    const origCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      value: {
        getRandomValues: (arr: Uint8Array) => {
          for (let i = 0; i < arr.length; i += 1) arr[i] = i + 1;
          return arr;
        },
      },
      configurable: true,
    });
    try {
      const id = makeSafeId(8);
      expect(id).toHaveLength(8);
      expect(id).toMatch(/^[0-9a-f]{8}$/);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        value: origCrypto,
        configurable: true,
      });
    }
  });
});
