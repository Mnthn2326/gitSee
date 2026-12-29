import { describe, expect, it } from 'vitest';
import { createMemoryRoomHub } from '../../multiplayer/transport';
import { createInitialState, runCommand } from '../index';
import { applyChaosTeammateEdit, getQuestProgress } from '../quests';
import {
  applyRoomMessage,
  createRoomState,
  pickPlayerColor,
  withSyncedRemote,
  type RoomState,
} from '../room';

function makePlayer(id: string, name: string, now: number) {
  return {
    id,
    name,
    color: pickPlayerColor(name),
    branch: 'main',
    lastSeenAt: now,
  };
}

describe('3-player room sync and merge conflict quest', () => {
  it('syncs 3 players joining, triggers real push rejection & merge conflict, and completes the quest', () => {
    const hub = createMemoryRoomHub();
    const tA = hub.connect();
    const tB = hub.connect();
    const tC = hub.connect();

    const pA = makePlayer('p-a', 'Asha', 100);
    const pB = makePlayer('p-b', 'Ben', 101);
    const pC = makePlayer('p-c', 'Chloe', 102);

    let localA = createInitialState();
    let localB = createInitialState();
    let localC = createInitialState();

    let roomA: RoomState = createRoomState('CREW42', localA.remote, pA);
    let roomB: RoomState = createRoomState('CREW42', localB.remote, pB);
    let roomC: RoomState = createRoomState('CREW42', localC.remote, pC);

    tA.subscribe((msg) => {
      roomA = applyRoomMessage(roomA, msg);
      localA = withSyncedRemote(localA, roomA.remote);
    });
    tB.subscribe((msg) => {
      roomB = applyRoomMessage(roomB, msg);
      localB = withSyncedRemote(localB, roomB.remote);
    });
    tC.subscribe((msg) => {
      roomC = applyRoomMessage(roomC, msg);
      localC = withSyncedRemote(localC, roomC.remote);
    });

    // Broadcast joins across all 3 players
    tA.send({ type: 'JOIN', roomCode: 'CREW42', player: pA });
    tB.send({ type: 'JOIN', roomCode: 'CREW42', player: pB });
    tC.send({ type: 'JOIN', roomCode: 'CREW42', player: pC });

    expect(Object.keys(roomA.players).sort()).toEqual(['p-a', 'p-b', 'p-c']);
    expect(Object.keys(roomB.players).sort()).toEqual(['p-a', 'p-b', 'p-c']);
    expect(Object.keys(roomC.players).sort()).toEqual(['p-a', 'p-b', 'p-c']);

    // Player A edits README.md, adds, commits, and pushes
    localA = {
      ...localA,
      working: {
        ...localA.working,
        'README.md': '# Git Crew\nWelcome aboard!\nAsha shipped feature A!\n',
      },
    };
    const addA = runCommand(localA, 'git add README.md');
    expect(addA.ok).toBe(true);
    localA = addA.newState;
    const commitA = runCommand(localA, 'git commit -m "Asha updates README"');
    expect(commitA.ok).toBe(true);
    localA = commitA.newState;
    const pushA = runCommand(localA, 'git push');
    expect(pushA.ok).toBe(true);
    localA = pushA.newState;

    const syncA = {
      type: 'COMMAND_SYNC' as const,
      roomCode: 'CREW42',
      player: { ...pA, lastCommand: 'git push', lastSeenAt: 200 },
      remote: localA.remote,
      entry: {
        id: 'ev-1',
        playerId: pA.id,
        playerName: pA.name,
        color: pA.color,
        command: 'git push',
        summary: 'Asha pushed main',
        kind: 'command' as const,
        timestamp: 200,
      },
    };
    roomA = applyRoomMessage(roomA, syncA);
    tA.send(syncA);

    // Player B receives updated remote
    expect(roomB.remote.branches.main).toBe(localA.remote.branches.main);

    // Player B edits README.md differently, commits, and tries to push → REJECTED!
    localB = {
      ...localB,
      working: {
        ...localB.working,
        'README.md': '# Git Crew\nWelcome aboard!\nBen shipped feature B!\n',
      },
    };
    localB = runCommand(localB, 'git add README.md').newState;
    localB = runCommand(localB, 'git commit -m "Ben updates README"').newState;
    const rejectedPush = runCommand(localB, 'git push');
    expect(rejectedPush.ok).toBe(false);
    expect(rejectedPush.events.some((e) => e.type === 'COMMITS_SYNCED' && e.rejected)).toBe(true);

    // Player B runs git pull → real MERGE_CONFLICT!
    const pullConflict = runCommand(localB, 'git pull');
    expect(pullConflict.events.some((e) => e.type === 'MERGE_CONFLICT')).toBe(true);
    localB = pullConflict.newState;
    expect(localB.working['README.md']).toContain('<<<<<<<');
    expect(localB.working['README.md']).toContain('>>>>>>>');

    const syncConflict = {
      type: 'COMMAND_SYNC' as const,
      roomCode: 'CREW42',
      player: { ...pB, lastCommand: 'git pull', lastSeenAt: 210 },
      remote: localB.remote,
      conflictSeen: true,
      entry: {
        id: 'ev-2',
        playerId: pB.id,
        playerName: pB.name,
        color: pB.color,
        command: 'git pull',
        summary: 'Ben hit a merge conflict on README.md!',
        kind: 'conflict' as const,
        timestamp: 210,
      },
    };
    roomB = applyRoomMessage(roomB, syncConflict);
    tB.send(syncConflict);

    // Player B resolves conflict, stages, commits, and pushes
    localB = {
      ...localB,
      working: {
        ...localB.working,
        'README.md': '# Git Crew\nWelcome aboard!\nAsha shipped feature A & Ben shipped feature B!\n',
      },
    };
    localB = runCommand(localB, 'git add README.md').newState;
    const resolveCommit = runCommand(localB, 'git commit -m "Resolve README conflict"');
    expect(resolveCommit.ok).toBe(true);
    localB = resolveCommit.newState;
    const pushResolved = runCommand(localB, 'git push');
    expect(pushResolved.ok).toBe(true);
    localB = pushResolved.newState;

    const syncResolved = {
      type: 'COMMAND_SYNC' as const,
      roomCode: 'CREW42',
      player: { ...pB, lastCommand: 'git push', lastSeenAt: 220 },
      remote: localB.remote,
      resolvedAfterConflict: true,
      entry: {
        id: 'ev-3',
        playerId: pB.id,
        playerName: pB.name,
        color: pB.color,
        command: 'git push',
        summary: 'Ben resolved & pushed main!',
        kind: 'quest' as const,
        timestamp: 220,
      },
    };
    roomB = applyRoomMessage(roomB, syncResolved);
    tB.send(syncResolved);

    // Player C sees the completed quest and synced remote!
    const questC = getQuestProgress({
      localState: localC,
      remoteState: roomC.remote,
      conflictSeen: roomC.conflictSeen,
      resolvedAfterConflict: roomC.resolvedAfterConflict,
    });
    expect(questC.completed).toBe(true);
    expect(questC.completedCount).toBe(4);
    expect(roomC.remote.branches.main).toBe(localB.remote.branches.main);

    tA.close();
    tB.close();
    tC.close();
  });

  it('supports Chaos teammate edit creating a diverged remote commit', () => {
    const initial = createInitialState();
    const updatedRemote = applyChaosTeammateEdit(initial.remote, 'ChaosBot');
    expect(Object.keys(updatedRemote.commits).length).toBe(
      Object.keys(initial.remote.commits).length + 1,
    );
    expect(updatedRemote.branches.main).not.toBe(initial.remote.branches.main);
    expect(updatedRemote.commits[updatedRemote.branches.main].snapshot['README.md']).toContain(
      'ChaosBot',
    );
  });
});
