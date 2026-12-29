import { runAdd } from './commands/add';
import {
  runCommit,
  runConfig,
  runDiff,
  runInit,
  runLog,
  runStatus,
} from './commands/basics';
import { runBranch, runMerge, runSwitch } from './commands/branching';
import {
  runClone,
  runFetch,
  runGh,
  runPull,
  runPush,
  runRemote,
} from './commands/remoteGithub';
import { runRestore, runStash } from './commands/undoStash';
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
    return runGh(state, ghArgs, raw);
  }

  if (binary !== 'git') {
    const message = `"${binary}" isn't a Git or GitHub CLI command here.`;
    const hint = 'Start with `git <command>` (like `git status`, `git add .`, `git commit -m "msg"`) or `gh pr create --title "..."`.';
    return {
      ok: false,
      command: raw,
      newState: state,
      events: [{ type: 'ERROR', command: raw, message, hint }],
      explanation: message,
      error: { message, hint },
    };
  }

  switch (subcommand) {
    case 'init':
      return runInit(state, args, raw);
    case 'config':
      return runConfig(state, args, raw);
    case 'status':
      return runStatus(state, args, raw);
    case 'diff':
      return runDiff(state, args, raw);
    case 'add':
      return runAdd(state, args, raw);
    case 'commit':
      return runCommit(state, args, raw);
    case 'log':
      return runLog(state, args, raw);
    case 'restore':
      return runRestore(state, args, raw);
    case 'stash':
      return runStash(state, args, raw);
    case 'branch':
      return runBranch(state, args, raw);
    case 'switch':
      return runSwitch(state, args, raw);
    case 'merge':
      return runMerge(state, args, raw);
    case 'remote':
      return runRemote(state, args, raw);
    case 'clone':
      return runClone(state, args, raw);
    case 'fetch':
      return runFetch(state, args, raw);
    case 'pull':
      return runPull(state, args, raw);
    case 'push':
      return runPush(state, args, raw);
    default: {
      const label = subcommand ? `git ${subcommand}` : 'git';
      const message = subcommand
        ? `\`${label}\` isn't supported in this version yet.`
        : 'Tell Git what command to run.';
      const hint =
        'Try `git status`, `git add`, `git commit -m`, `git branch`, `git switch`, `git merge`, `git restore`, `git stash`, `git fetch`, `git pull`, `git push`, or `gh`.';
      return {
        ok: false,
        command: raw,
        newState: state,
        events: [{ type: 'ERROR', command: raw, message, hint }],
        explanation: message,
        error: { message, hint },
      };
    }
  }
}
