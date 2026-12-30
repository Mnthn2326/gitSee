import { runGh } from './commands/remoteGithub';
import { parseCommand } from './parser';
import {
  COMMAND_REGISTRY,
  FUTURE_COMMANDS,
  FUTURE_SECTION_TITLE,
  GH_COMMAND_MAP,
  GIT_COMMAND_MAP,
  formatFutureCommandMessage,
} from './registry';
import type { CommandResult, GitState } from './types';

export { hasConflictMarkers } from './conflicts';
export { createInitialState } from './initialState';
export { getFileStatus, getHeadSnapshot } from './status';
export {
  COMMAND_REGISTRY,
  FUTURE_COMMANDS,
  FUTURE_SECTION_TITLE,
  formatFutureCommandMessage,
};
export type { CommandEntry, FutureCommandEntry } from './registry';
export type {
  CommandError,
  CommandResult,
  Commit,
  EngineEvent,
  FileStatus,
  GitConfig,
  GitState,
  MergeState,
  PullRequest,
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

  if (binary === 'gh') {
    const ghArgs = subcommand ? [subcommand, ...args] : [];
    if (ghArgs.length >= 2) {
      const ghKey = `${ghArgs[0]} ${ghArgs[1]}`;
      const ghEntry = GH_COMMAND_MAP.get(ghKey);
      if (ghEntry) {
        return ghEntry.handler(state, ghArgs, raw);
      }
      const message = formatFutureCommandMessage(`gh ${ghKey}`);
      const hint = 'Open the Manual panel to try all currently implemented commands.';
      return {
        ok: false,
        command: raw,
        newState: state,
        events: [{ type: 'ERROR', command: raw, message, hint }],
        explanation: message,
        error: { message, hint },
      };
    }
    if (ghArgs.length === 1 && ghArgs[0] !== 'repo' && ghArgs[0] !== 'pr') {
      const message = formatFutureCommandMessage(`gh ${ghArgs[0]}`);
      const hint = 'Open the Manual panel to try all currently implemented commands.';
      return {
        ok: false,
        command: raw,
        newState: state,
        events: [{ type: 'ERROR', command: raw, message, hint }],
        explanation: message,
        error: { message, hint },
      };
    }
    return runGh(state, ghArgs, raw);
  }

  if (binary !== 'git') {
    const message = `"${binary}" isn't a Git or GitHub CLI command here.`;
    const hint = 'Open the Manual button at top right to browse every available command.';
    return {
      ok: false,
      command: raw,
      newState: state,
      events: [{ type: 'ERROR', command: raw, message, hint }],
      explanation: message,
      error: { message, hint },
    };
  }

  if (!subcommand) {
    const message = 'Tell Git what command to run.';
    const hint = 'Open the Manual button at top right to see examples and click "Try it".';
    return {
      ok: false,
      command: raw,
      newState: state,
      events: [{ type: 'ERROR', command: raw, message, hint }],
      explanation: message,
      error: { message, hint },
    };
  }

  const entry = GIT_COMMAND_MAP.get(subcommand);
  if (entry) {
    return entry.handler(state, args, raw);
  }

  const label = `git ${subcommand}`;
  const message = formatFutureCommandMessage(label);
  const hint = 'Open the Manual panel to try all currently implemented commands.';
  return {
    ok: false,
    command: raw,
    newState: state,
    events: [{ type: 'ERROR', command: raw, message, hint }],
    explanation: message,
    error: { message, hint },
  };
}
