import { describe, expect, it } from 'vitest';
import { createInitialState, runCommand } from '../index';
import {
  DEFAULT_FAKE_EMAIL,
  computePlayerProgress,
  extractCommandName,
  makeFakeEmail,
  sanitizeEmailInput,
} from '../profile';
import { validateRoomMessage } from '../sanitize';

describe('profile progress, fake email, and commit author metadata', () => {
  it('generates made-up .local emails and sanitizes email input', () => {
    expect(DEFAULT_FAKE_EMAIL.endsWith('@gitsee.local')).toBe(true);
    expect(makeFakeEmail('Asha Dev')).toBe('asha.dev@gitsee.local');
    expect(makeFakeEmail('   ')).toBe('learner@gitsee.local');
    expect(sanitizeEmailInput('  me\u0000@example.com  ')).toBe('me@example.com');
  });

  it('extracts normalized command names and computes XP, levels, and badges', () => {
    expect(extractCommandName('git add index.html')).toBe('git add');
    expect(extractCommandName('gh pr create --title "hi"')).toBe('gh pr create');

    const progress = computePlayerProgress({
      commandsLearned: ['git add', 'git commit', 'git switch'],
      totalSuccessfulCommands: 4,
      fileActionsCount: 2,
      conflictResolved: true,
      joinedRoom: true,
    });

    expect(progress.xp).toBe(4 * 15 + 3 * 25 + 2 * 10 + 80 + 40);
    expect(progress.level).toBe(Math.floor(progress.xp / 150) + 1);
    const earned = progress.badges.filter((b) => b.earned).map((b) => b.id);
    expect(earned).toEqual([
      'first-stage',
      'snapshooter',
      'brancher',
      'file-wrangler',
      'team-player',
      'peacemaker',
    ]);
  });

  it('stamps commits with configured player name and colour, never exposing email in room messages', () => {
    const initial = createInitialState();
    const named = runCommand(initial, 'git config user.name "Maya"');
    expect(named.ok).toBe(true);
    const emailed = runCommand(named.newState, 'git config user.email "maya@gitsee.local"');
    expect(emailed.ok).toBe(true);
    const withColor = {
      ...emailed.newState,
      config: { ...emailed.newState.config!, userColor: '#6d47d9' },
    };

    const staged = runCommand(withColor, 'git add index.html');
    const committed = runCommand(staged.newState, 'git commit -m "Maya commit"');
    expect(committed.ok).toBe(true);
    const tipId = committed.newState.branches[committed.newState.headBranch];
    expect(committed.newState.commits[tipId].author).toBe('Maya');
    expect(committed.newState.commits[tipId].authorColor).toBe('#6d47d9');

    // validateRoomMessage strips/rejects unknown email field on player objects
    const msg = validateRoomMessage({
      type: 'JOIN',
      roomCode: 'CREW42',
      player: {
        id: 'p1',
        name: 'Maya',
        color: '#6d47d9',
        avatar: '🦊',
        branch: 'main',
        lastSeenAt: 100,
        email: 'secret@real.example',
      },
    });
    expect(msg).not.toBeNull();
    if (msg?.type === 'JOIN') {
      expect('email' in msg.player).toBe(false);
      expect(msg.player.avatar).toBe('🦊');
    }
  });
});
