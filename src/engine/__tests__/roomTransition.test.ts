import { describe, expect, it } from 'vitest';
import { createInitialState } from '../initialState';
import { createRoomState, processRoomMessage } from '../room';

describe('processRoomMessage (pure room sync transition)', () => {
  it('returns unchanged result when room is null', () => {
    const res = processRoomMessage(null, {
      type: 'LEAVE',
      roomCode: 'AB12CD',
      playerId: 'p1',
      timestamp: 100,
    });
    expect(res.nextRoom).toBeNull();
    expect(res.remoteChanged).toBe(false);
    expect(res.toast).toBeNull();
    expect(res.reaction).toBeNull();
    expect(res.triggerConfetti).toBe(false);
  });

  it('produces pure transition metadata for REACTION and COMMAND_SYNC without mutating input', () => {
    const init = createInitialState();
    const room = createRoomState('AB12CD', init.remote, {
      id: 'p1',
      name: 'Ada',
      color: '#2563eb',
      branch: 'main',
      lastSeenAt: 100,
    });

    const reactionMsg = {
      type: 'REACTION' as const,
      roomCode: 'AB12CD',
      reaction: {
        id: 'rx-1',
        playerId: 'p1',
        playerName: 'Ada',
        color: '#2563eb',
        emoji: '🎉',
        timestamp: 101,
      },
    };
    const rxRes = processRoomMessage(room, reactionMsg);
    expect(rxRes.nextRoom?.reactions).toHaveLength(1);
    expect(room.reactions).toBeUndefined();
    expect(rxRes.reaction).toEqual(reactionMsg.reaction);
    expect(rxRes.remoteChanged).toBe(false);
    expect(rxRes.toast).toBeNull();

    const syncRes = processRoomMessage(rxRes.nextRoom, {
      type: 'COMMAND_SYNC',
      roomCode: 'AB12CD',
      player: {
        id: 'p1',
        name: 'Ada',
        color: '#2563eb',
        branch: 'main',
        lastSeenAt: 102,
      },
      remote: init.remote,
      entry: {
        id: 'e-1',
        playerId: 'p1',
        playerName: 'Ada',
        color: '#2563eb',
        command: 'git push',
        summary: 'Ada resolved and pushed',
        kind: 'command',
        timestamp: 102,
      },
      resolvedAfterConflict: true,
    });
    expect(syncRes.toast).toEqual({
      tone: 'info',
      message: 'Ada resolved and pushed',
    });
    expect(syncRes.triggerConfetti).toBe(true);
    expect(syncRes.playerCount).toBe(1);
  });
});
