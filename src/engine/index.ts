import { runAdd } from './commands/add';
import { parseCommand } from './parser';
import type { CommandResult, GitState } from './types';

export { createInitialState } from './initialState';
export { getFileStatus, getHeadSnapshot } from './status';
export type {
  CommandError,
  CommandResult,
  Commit,
  EngineEvent,
  FileStatus,
  GitState,
  RemoteState,
  StashEntry,
  ZoneId,
} from './types';

export function runCommand(state: GitState, input: string): CommandResult {
  const parsedResult = parseCommand(input);

  if (!parsedResult.ok) {
    const command = input.trim();
    return {
      ok: false,
      command,
      newState: state,
      events: [
        {
          type: 'ERROR',
          command,
          message: parsedResult.message,
          hint: parsedResult.hint,
        },
      ],
      explanation: parsedResult.message,
      error: {
        message: parsedResult.message,
        hint: parsedResult.hint,
      },
    };
  }

  const { raw, tokens } = parsedResult.parsed;
  const [binary, subcommand, ...args] = tokens;

  if (binary !== 'git') {
    const message = `"${binary}" isn't a Git command here.`;
    const hint = 'Start with `git add <file>` or `git add .`.';
    return {
      ok: false,
      command: raw,
      newState: state,
      events: [{ type: 'ERROR', command: raw, message, hint }],
      explanation: message,
      error: { message, hint },
    };
  }

  if (subcommand === 'add') {
    return runAdd(state, args, raw);
  }

  const label = subcommand ? `git ${subcommand}` : 'git';
  const message = subcommand
    ? `\`${label}\` isn't unlocked in this preview yet.`
    : 'Tell Git what command to run.';
  const hint = 'This slice focuses on `git add` only—try `git add index.html`, `git add README.md`, or `git add .`.';

  return {
    ok: false,
    command: raw,
    newState: state,
    events: [{ type: 'ERROR', command: raw, message, hint }],
    explanation: message,
    error: { message, hint },
  };
}
