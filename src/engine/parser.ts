export interface ParsedCommand {
  raw: string;
  tokens: string[];
}

export type ParseResult =
  | { ok: true; parsed: ParsedCommand }
  | { ok: false; message: string; hint: string };

function isShellOperatorAt(input: string, index: number): boolean {
  const ch = input[index];
  if (ch === ';' || ch === '|' || ch === '`') return true;
  if (ch === '&' && input[index + 1] === '&') return true;
  if (ch === '$' && input[index + 1] === '(') return true;
  return false;
}

export function parseCommand(input: string): ParseResult {
  const raw = input.trim();

  if (!raw) {
    return {
      ok: false,
      message: 'Type a command first.',
      hint: 'Try `git add index.html` or `git add .` to stage changes.',
    };
  }

  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];

    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (isShellOperatorAt(raw, i)) {
      return {
        ok: false,
        message: 'Chained or shell commands are blocked here.',
        hint: 'GitSee simulates Git safely—type one plain command like `git add index.html`.',
      };
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }

    current += ch;
  }

  if (quote) {
    return {
      ok: false,
      message: 'Looks like a quote was left open.',
      hint: 'Close the matching quote and run the command again.',
    };
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return { ok: true, parsed: { raw, tokens } };
}
