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
  it('sends WELCOME on connect and validates every incoming message', () => {
    const hub = new RoomHub({
      roomCode: 'AB12CD',
      shareUrl: 'http://192.168.1.10:3000',
      urls: ['http://192.168.1.10:3000'],
      qrDataUrl: 'data:image/png;base64,abc',
      graceMs: 5000,
    });

    const a = createFakeSocket();
    hub.handleConnect(a.socket);
    expect(a.sent[0]).toMatchObject({
      type: 'WELCOME',
      roomCode: 'AB12CD',
      shareUrl: 'http://192.168.1.10:3000',
    });

    // Invalid JSON
    hub.handleRawMessage(a.socket, '{bad json');
    expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

    // Wrong room code
    hub.handleRawMessage(
      a.socket,
      JSON.stringify({ type: 'JOIN', roomCode: 'OTHER1', player: makePlayer() }),
    );
    expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

    // Prototype pollution key
    hub.handleRawMessage(
      a.socket,
      '{"type":"JOIN","roomCode":"AB12CD","__proto__":{"polluted":true},"player":{"id":"p1","name":"Eve","color":"#2563eb","branch":"main","lastSeenAt":1}}',
    );
    expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');

    // Unjoined COMMAND_SYNC rejected
    const init = createInitialState();
    hub.handleRawMessage(
      a.socket,
      JSON.stringify({
        type: 'COMMAND_SYNC',
        roomCode: 'AB12CD',
        player: makePlayer(),
        remote: init.remote,
        entry: {
          id: 'e1',
          playerId: 'p1',
          playerName: 'Sam',
          color: '#2563eb',
          command: 'git status',
          summary: 'Sam ran git status',
          kind: 'command',
          timestamp: 1000,
        },
      }),
    );
    expect(a.sent.at(-1)?.type).toBe('SERVER_ERROR');
    hub.dispose();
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
    hub.handleRawMessage(
      b.socket,
      JSON.stringify({ type: 'JOIN', roomCode: 'LAB789', player: makePlayer({ id: 'p2', name: 'nora' }) }),
    );

    const bJoined = b.sent.find((m) => m.type === 'JOINED');
    expect(bJoined?.type).toBe('JOINED');
    if (bJoined?.type === 'JOINED') {
      expect(bJoined.player.name).toBe('nora 2');
      expect(bJoined.renamedFrom).toBe('nora');
    }

    // Attempt to LEAVE on behalf of p1 from p2's socket
    hub.handleRawMessage(
      b.socket,
      JSON.stringify({ type: 'LEAVE', roomCode: 'LAB789', playerId: 'p1' }),
    );
    expect(b.sent.at(-1)?.type).toBe('SERVER_ERROR');
    expect(hub.getRoomState().players.p1).toBeDefined();

    // Legitimate leave removes immediately
    hub.handleRawMessage(
      b.socket,
      JSON.stringify({ type: 'LEAVE', roomCode: 'LAB789', playerId: 'p2' }),
    );
    expect(hub.getRoomState().players.p2).toBeUndefined();
    hub.dispose();
  });

  it('reconnects a player seamlessly within the grace period after refresh', () => {
    vi.useFakeTimers();
    try {
      const hub = new RoomHub({ roomCode: 'REF246', graceMs: 1000 });
      const s1 = createFakeSocket();
      hub.handleConnect(s1.socket);
      hub.handleRawMessage(
        s1.socket,
        JSON.stringify({ type: 'JOIN', roomCode: 'REF246', player: makePlayer({ id: 'p1', name: 'Kai' }) }),
      );

      // Simulate browser refresh disconnect
      hub.handleDisconnect(s1.socket);
      expect(hub.getRoomState().players.p1).toBeDefined();

      // Reconnect before grace period expires
      vi.advanceTimersByTime(500);
      const s2 = createFakeSocket();
      hub.handleConnect(s2.socket);
      hub.handleRawMessage(
        s2.socket,
        JSON.stringify({ type: 'JOIN', roomCode: 'REF246', player: makePlayer({ id: 'p1', name: 'Kai' }) }),
      );

      vi.advanceTimersByTime(2000);
      expect(hub.getRoomState().players.p1?.name).toBe('Kai');

      // Now disconnect without reconnecting — removed after grace period
      hub.handleDisconnect(s2.socket);
      vi.advanceTimersByTime(1001);
      expect(hub.getRoomState().players.p1).toBeUndefined();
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
