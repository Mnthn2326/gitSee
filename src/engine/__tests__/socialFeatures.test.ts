import { describe, expect, it } from 'vitest';
import { createInitialState, runCommand } from '../index';
import { applyRoomMessage, createRoomState } from '../room';
import { validateRoomMessage } from '../sanitize';

describe('social features: avatars, reactions, and editing presence', () => {
  it('stamps commits with authorAvatar and authorColor', () => {
    const initial = createInitialState();
    const configured = {
      ...initial,
      config: {
        userName: 'Maya',
        userEmail: 'maya@gitsee.local',
        userColor: '#6d47d9',
        userAvatar: '🐙',
      },
    };
    const staged = runCommand(configured, 'git add index.html');
    const committed = runCommand(staged.newState, 'git commit -m "Octopus commit"');
    expect(committed.ok).toBe(true);
    const tipId = committed.newState.branches[committed.newState.headBranch];
    expect(committed.newState.commits[tipId].authorAvatar).toBe('🐙');
    expect(committed.newState.commits[tipId].authorColor).toBe('#6d47d9');
  });

  it('validates allowlisted emoji reactions and rejects arbitrary strings', () => {
    const valid = validateRoomMessage({
      type: 'REACTION',
      roomCode: 'CREW42',
      reaction: {
        id: 'rx-1',
        playerId: 'p1',
        playerName: 'Asha',
        color: '#2563eb',
        emoji: '🎉',
        timestamp: 500,
      },
    });
    expect(valid).not.toBeNull();

    const invalid = validateRoomMessage({
      type: 'REACTION',
      roomCode: 'CREW42',
      reaction: {
        id: 'rx-2',
        playerId: 'p1',
        playerName: 'Asha',
        color: '#2563eb',
        emoji: '<img src=x>',
        timestamp: 501,
      },
    });
    expect(invalid).toBeNull();
  });

  it('tracks who is editing what without sharing file contents', () => {
    const initial = createInitialState();
    let room = createRoomState('CREW42', initial.remote, {
      id: 'p1',
      name: 'Ben',
      color: '#1f8a5b',
      avatar: '🐸',
      branch: 'main',
      lastSeenAt: 100,
    });

    const startMsg = validateRoomMessage({
      type: 'EDITING',
      roomCode: 'CREW42',
      playerId: 'p1',
      file: 'README.md',
      timestamp: 120,
    });
    expect(startMsg).not.toBeNull();
    room = applyRoomMessage(room, startMsg!);
    expect(room.players.p1.editingFile).toBe('README.md');

    const traversal = validateRoomMessage({
      type: 'EDITING',
      roomCode: 'CREW42',
      playerId: 'p1',
      file: '../secret.env',
      timestamp: 125,
    });
    expect(traversal).toBeNull();

    const stopMsg = validateRoomMessage({
      type: 'EDITING',
      roomCode: 'CREW42',
      playerId: 'p1',
      file: null,
      timestamp: 130,
    });
    room = applyRoomMessage(room, stopMsg!);
    expect(room.players.p1.editingFile).toBeUndefined();
  });
});
