import { describe, expect, it } from 'vitest';
import { parseCommand } from '../parser';

describe('parseCommand quote-aware shell operator checks', () => {
  it('allows shell operators inside single and double quotes', () => {
    expect(parseCommand("git commit -m 'fix; typo'")).toEqual({
      ok: true,
      parsed: {
        raw: "git commit -m 'fix; typo'",
        tokens: ['git', 'commit', '-m', 'fix; typo'],
      },
    });

    expect(parseCommand('git commit -m "a && b || c | d `e` $(f)"')).toEqual({
      ok: true,
      parsed: {
        raw: 'git commit -m "a && b || c | d `e` $(f)"',
        tokens: ['git', 'commit', '-m', 'a && b || c | d `e` $(f)'],
      },
    });
  });

  it('blocks unquoted shell operators including operators after a quoted arg', () => {
    const blockedCases = [
      'git status; rm -rf /',
      'git add . && git commit -m "hi"',
      'git status || git log',
      'git status | grep main',
      'git commit -m `whoami`',
      'git commit -m $(whoami)',
      'git commit -m "ok" && git push',
      "git commit -m 'ok'; git status",
    ];

    for (const cmd of blockedCases) {
      const res = parseCommand(cmd);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Chained or shell commands are blocked here.');
      }
    }
  });

  it('rejects unclosed single and double quotes even when containing operators', () => {
    for (const cmd of ["git commit -m 'fix; typo", 'git commit -m "fix && typo']) {
      const res = parseCommand(cmd);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Looks like a quote was left open.');
      }
    }
  });
});
