import { describe, expect, it } from 'vitest';
import { createInitialState } from '../index';
import {
  sanitizeCommitMessage,
  sanitizeDisplayText,
  sanitizePlayerName,
  sanitizeRoomCode,
  validateRoomMessage,
} from '../sanitize';

describe('input sanitization and room message validation', () => {
  it('strips control characters, bidi overrides, and caps player names', () => {
    expect(sanitizePlayerName('  Asha\u202E\u0007   Dev  ')).toBe('Asha Dev');
    expect(sanitizePlayerName('A'.repeat(40))).toHaveLength(18);
    expect(sanitizePlayerName('\u0000\u200B   ')).toBe('Player');
  });

  it('normalizes and rejects invalid room codes', () => {
    expect(sanitizeRoomCode('crew-42')).toBe('CREW-42');
    expect(sanitizeRoomCode('a')).toBeNull();
    expect(sanitizeRoomCode('<script>')).toBe('SCRIPT');
    expect(sanitizeRoomCode('!!')).toBeNull();
  });

  it('strips control/bidi characters and caps commit messages & display text', () => {
    expect(sanitizeCommitMessage('Fix\n\u202E bug\u0000')).toBe('Fix bug');
    expect(sanitizeCommitMessage('x'.repeat(200))).toHaveLength(120);
    const truncated = sanitizeDisplayText('hello world '.repeat(20), 24);
    expect(truncated.length).toBeLessThanOrEqual(24);
    expect(truncated.endsWith('…')).toBe(true);
  });

  it('accepts valid JOIN and COMMAND_SYNC messages while sanitizing strings', () => {
    const state = createInitialState();
    const join = validateRoomMessage({
      type: 'JOIN',
      roomCode: 'crew42',
      player: {
        id: 'p-1',
        name: 'Asha\u202E-Real',
        color: '#2563eb',
        branch: 'main',
        lastSeenAt: 100,
      },
    });
    expect(join).not.toBeNull();
    expect(join?.type).toBe('JOIN');
    if (join?.type === 'JOIN') {
      expect(join.roomCode).toBe('CREW42');
      expect(join.player.name).toBe('Asha-Real');
    }

    const sync = validateRoomMessage({
      type: 'COMMAND_SYNC',
      roomCode: 'CREW42',
      player: {
        id: 'p-1',
        name: 'Asha',
        color: '#2563eb',
        branch: 'main',
        lastSeenAt: 101,
      },
      remote: state.remote,
      entry: {
        id: 'e-1',
        playerId: 'p-1',
        playerName: 'Asha',
        color: '#2563eb',
        command: 'git push',
        summary: 'Asha\u0007 pushed main',
        kind: 'command',
        timestamp: 101,
      },
    });
    expect(sync).not.toBeNull();
    if (sync?.type === 'COMMAND_SYNC') {
      expect(sync.entry.summary).toBe('Asha pushed main');
    }
  });

  it('rejects prototype pollution keys and malformed colors/branches', () => {
    const polluted = JSON.parse(
      '{"type":"JOIN","roomCode":"CREW42","__proto__":{"polluted":true},"player":{"id":"p1","name":"Eve","color":"#2563eb","branch":"main","lastSeenAt":1}}',
    );
    expect(validateRoomMessage(polluted)).toBeNull();

    expect(
      validateRoomMessage({
        type: 'JOIN',
        roomCode: 'CREW42',
        player: {
          id: 'p1',
          name: 'Eve',
          color: 'url(javascript:alert(1))',
          branch: 'main',
          lastSeenAt: 1,
        },
      }),
    ).toBeNull();

    expect(
      validateRoomMessage({
        type: 'JOIN',
        roomCode: 'CREW42',
        player: {
          id: 'p1',
          name: 'Eve',
          color: '#2563eb',
          branch: 'main; rm -rf /',
          lastSeenAt: 1,
        },
      }),
    ).toBeNull();
  });

  it('validates optional sessionToken format on JOIN', () => {
    const validToken = 'aB3_dE6-gH9jK2lM5nO8pQ1rS4tU7vW0xY3z';
    const ok = validateRoomMessage({
      type: 'JOIN',
      roomCode: 'CREW42',
      sessionToken: validToken,
      player: {
        id: 'p1',
        name: 'Asha',
        color: '#2563eb',
        branch: 'main',
        lastSeenAt: 1,
      },
    });
    expect(ok?.type).toBe('JOIN');
    if (ok?.type === 'JOIN') {
      expect((ok as { sessionToken?: string }).sessionToken).toBe(validToken);
    }

    // Too short
    expect(
      validateRoomMessage({
        type: 'JOIN',
        roomCode: 'CREW42',
        sessionToken: 'short',
        player: {
          id: 'p1',
          name: 'Asha',
          color: '#2563eb',
          branch: 'main',
          lastSeenAt: 1,
        },
      }),
    ).toBeNull();

    // Invalid characters
    expect(
      validateRoomMessage({
        type: 'JOIN',
        roomCode: 'CREW42',
        sessionToken: 'invalid token with spaces and $$$$$$!!',
        player: {
          id: 'p1',
          name: 'Asha',
          color: '#2563eb',
          branch: 'main',
          lastSeenAt: 1,
        },
      }),
    ).toBeNull();
  });
});
