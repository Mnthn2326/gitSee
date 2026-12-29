import { describe, expect, it } from 'vitest';
import {
  COMMAND_REGISTRY,
  FUTURE_COMMANDS,
  FUTURE_SECTION_TITLE,
  createInitialState,
  runCommand,
} from '../index';
import { GH_COMMAND_MAP, GIT_COMMAND_MAP } from '../registry';

describe('command registry and manual parity', () => {
  it('documents every implemented command with syntax, summary, and example', () => {
    expect(COMMAND_REGISTRY.length).toBeGreaterThanOrEqual(20);
    const seenIds = new Set<string>();

    for (const entry of COMMAND_REGISTRY) {
      expect(seenIds.has(entry.id)).toBe(false);
      seenIds.add(entry.id);
      expect(entry.syntax.trim().length).toBeGreaterThan(0);
      expect(entry.summary.trim().length).toBeGreaterThan(0);
      expect(entry.example.trim().length).toBeGreaterThan(0);
      expect(typeof entry.handler).toBe('function');
    }
  });

  it('dispatches every registered git and gh command through runCommand without returning the future-command message', () => {
    const state = createInitialState();

    for (const entry of GIT_COMMAND_MAP.values()) {
      const result = runCommand(state, entry.example);
      if (!result.ok) {
        expect(result.error.message).not.toContain(FUTURE_SECTION_TITLE);
      }
    }

    for (const entry of GH_COMMAND_MAP.values()) {
      const result = runCommand(state, entry.example);
      if (!result.ok) {
        expect(result.error.message).not.toContain(FUTURE_SECTION_TITLE);
      }
    }
  });

  it('keeps future commands disjoint from implemented commands and shows the matching message in the terminal', () => {
    const implementedKeys = new Set(COMMAND_REGISTRY.map((e) => `${e.binary} ${e.name}`));
    for (const future of FUTURE_COMMANDS) {
      expect(implementedKeys.has(`${future.binary} ${future.name}`)).toBe(false);
      expect(future.syntax.trim().length).toBeGreaterThan(0);
      expect(future.summary.trim().length).toBeGreaterThan(0);
    }

    const state = createInitialState();
    const rebaseRes = runCommand(state, 'git rebase main');
    expect(rebaseRes.ok).toBe(false);
    if (!rebaseRes.ok) {
      expect(rebaseRes.error.message).toContain(FUTURE_SECTION_TITLE);
      expect(rebaseRes.error.message).toContain('git rebase');
    }

    const resetRes = runCommand(state, 'git reset --hard HEAD');
    expect(resetRes.ok).toBe(false);
    if (!resetRes.ok) {
      expect(resetRes.error.message).toContain(FUTURE_SECTION_TITLE);
    }

    const ghIssueRes = runCommand(state, 'gh issue create --title "Bug"');
    expect(ghIssueRes.ok).toBe(false);
    if (!ghIssueRes.ok) {
      expect(ghIssueRes.error.message).toContain(FUTURE_SECTION_TITLE);
      expect(ghIssueRes.error.message).toContain('gh issue create');
    }
  });

  it('ensures every engine dispatch handler is represented in COMMAND_REGISTRY', () => {
    const manualIds = new Set(COMMAND_REGISTRY.map((entry) => entry.id));
    for (const entry of GIT_COMMAND_MAP.values()) {
      expect(manualIds.has(entry.id)).toBe(true);
    }
    for (const entry of GH_COMMAND_MAP.values()) {
      expect(manualIds.has(entry.id)).toBe(true);
    }
  });
});
