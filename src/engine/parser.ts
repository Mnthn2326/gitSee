export interface ParsedCommand {
  raw: string;
  tokens: string[];
}

export type ParseResult =
  | { ok: true; parsed: ParsedCommand }
  | { ok: false; message: string; hint: string };

const SHELL_OPERATOR_PATTERN = /(?:&&|\|\||[;|`]|\$\()/;

export function parseCommand(input: string): ParseResult {
  const raw = input.trim();

  if (!raw) {
    return {
      ok: false,
      message: 'Type a command first.',
      hint: 'Try `git add index.html` or `git add .` to stage changes.',
    };
  }

  if (SHELL_OPERATOR_PATTERN.test(raw)) {
    return {
      ok: false,
      message: 'Chained or shell commands are blocked here.',
      hint: 'Git Crew simulates Git safely—type one plain command like `git add index.html`.',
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
