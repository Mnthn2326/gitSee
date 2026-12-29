import { getFileStatus, getHeadSnapshot } from '../status';
import type { CommandResult, EngineEvent, GitState, StashEntry } from '../types';

function makeError(
  state: GitState,
  command: string,
  message: string,
  hint: string,
  extraEvents: EngineEvent[] = [],
): CommandResult {
  return {
    ok: false,
    command,
    newState: state,
    events: [...extraEvents, { type: 'ERROR', command, message, hint }],
    explanation: message,
    error: { message, hint },
  };
}

function formatFileList(files: string[]): string {
  if (files.length === 1) return files[0];
  if (files.length === 2) return `${files[0]} and ${files[1]}`;
  return `${files.slice(0, -1).join(', ')}, and ${files[files.length - 1]}`;
}

function hasOwn(obj: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function nextStashId(stash: StashEntry[]): string {
  let max = 0;
  for (const entry of stash) {
    const match = /^stash-(\d+)$/.exec(entry.id);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return `stash-${max + 1}`;
}

function parseStashRef(ref: string): number | null {
  const match = /^stash@\{(\d+)\}$/.exec(ref);
  if (!match) return null;
  return Number.parseInt(match[1], 10);
}

export function runRestore(state: GitState, args: string[], command: string): CommandResult {
  if (args.length === 0) {
    return makeError(
      state,
      command,
      'Tell Git which file you want to restore.',
      'Try `git restore README.md` to undo Working Folder edits, or `git restore --staged index.html` to unstage a file.',
    );
  }

  let staged = false;
  let endOfFlags = false;
  const targets: string[] = [];

  for (const arg of args) {
    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }
    if (!endOfFlags && arg === '--staged') {
      staged = true;
      continue;
    }
    if (!endOfFlags && arg.startsWith('-')) {
      return makeError(
        state,
        command,
        `Unknown option "${arg}" for git restore.`,
        'Supported usage: `git restore <file>` or `git restore --staged <file>` (or `.`).',
      );
    }
    targets.push(arg);
  }

  if (targets.length === 0) {
    return makeError(
      state,
      command,
      staged
        ? 'Specify which staged file to unstage.'
        : 'Specify which file to restore.',
      staged
        ? 'Try `git restore --staged index.html` or `git restore --staged .`.'
        : 'Try `git restore README.md` to match the Staging Area.',
    );
  }

  const head = getHeadSnapshot(state);

  if (staged) {
    const nextStaging: Record<string, string> = { ...state.staging };
    const events: EngineEvent[] = [];
    const restoredFiles: string[] = [];

    if (targets.includes('.')) {
      const candidates = Array.from(
        new Set([...Object.keys(state.staging), ...Object.keys(head)]),
      ).sort();

      for (const file of candidates) {
        const inHead = hasOwn(head, file);
        const inStaging = hasOwn(state.staging, file);

        if (inHead && (!inStaging || state.staging[file] !== head[file])) {
          nextStaging[file] = head[file];
          restoredFiles.push(file);
          events.push({
            type: 'FILE_RESTORED',
            file,
            from: 'local',
            to: 'staging',
          });
        } else if (!inHead && inStaging) {
          delete nextStaging[file];
          restoredFiles.push(file);
          events.push({
            type: 'FILE_RESTORED',
            file,
            from: 'local',
            to: 'staging',
          });
        }
      }

      if (restoredFiles.length === 0) {
        return makeError(
          state,
          command,
          'Nothing is staged to unstage.',
          'Staging Area already matches your latest commit (HEAD). Try `git add index.html` first.',
        );
      }

      return {
        ok: true,
        command,
        newState: {
          ...state,
          staging: nextStaging,
        },
        events,
        explanation: `Unstaged ${formatFileList(restoredFiles)} by resetting Staging back to HEAD. Your Working Folder edits were left safely untouched.`,
      };
    }

    for (const file of targets) {
      if (restoredFiles.includes(file)) continue;

      const inHead = hasOwn(head, file);
      const inStaging = hasOwn(state.staging, file);
      const inWorking = hasOwn(state.working, file);

      if (!inHead && !inStaging && !inWorking) {
        return makeError(
          state,
          command,
          `Could not find "${file}" in Staging or your latest commit.`,
          'Check the exact file name on the board cards.',
        );
      }

      if (state.ignored.includes(file) && !inStaging && !inHead) {
        return makeError(
          state,
          command,
          `"${file}" is ignored by .gitignore and isn't in Staging.`,
          'Ignored files stay only in your Working Folder.',
        );
      }

      if (!inHead && !inStaging && inWorking) {
        return makeError(
          state,
          command,
          `"${file}" is untracked, so there's nothing to unstage yet.`,
          'Only files already copied into Staging can be unstaged with `git restore --staged`.',
        );
      }

      if (inHead && inStaging && state.staging[file] === head[file]) {
        return makeError(
          state,
          command,
          `"${file}" isn't staged—Staging already matches HEAD.`,
          'Try `git restore ' + file + '` if you want to discard Working Folder edits instead.',
        );
      }

      if (inHead) {
        nextStaging[file] = head[file];
      } else {
        delete nextStaging[file];
      }

      restoredFiles.push(file);
      events.push({
        type: 'FILE_RESTORED',
        file,
        from: 'local',
        to: 'staging',
      });
    }

    return {
      ok: true,
      command,
      newState: {
        ...state,
        staging: nextStaging,
      },
      events,
      explanation: `Unstaged ${formatFileList(restoredFiles)} by resetting Staging back to HEAD. Your Working Folder edits were left untouched.`,
    };
  }

  // Restore Working Folder from Staging Area
  const nextWorking: Record<string, string> = { ...state.working };
  const events: EngineEvent[] = [];
  const restoredFiles: string[] = [];

  if (targets.includes('.')) {
    const candidates = Object.keys(state.staging).sort();

    for (const file of candidates) {
      if (!hasOwn(state.working, file) || state.working[file] !== state.staging[file]) {
        nextWorking[file] = state.staging[file];
        restoredFiles.push(file);
        events.push({
          type: 'FILE_RESTORED',
          file,
          from: 'staging',
          to: 'working',
        });
      }
    }

    if (restoredFiles.length === 0) {
      return makeError(
        state,
        command,
        'No tracked Working Folder edits to restore.',
        'All staged files already match your Working Folder. Untracked files are untouched by `git restore`.',
      );
    }

    return {
      ok: true,
      command,
      newState: {
        ...state,
        working: nextWorking,
      },
      events,
      explanation: `Restored ${formatFileList(restoredFiles)} in your Working Folder from Staging.`,
    };
  }

  for (const file of targets) {
    if (restoredFiles.includes(file)) continue;

    const inStaging = hasOwn(state.staging, file);
    const inWorking = hasOwn(state.working, file);

    if (!inStaging) {
      if (state.ignored.includes(file)) {
        return makeError(
          state,
          command,
          `"${file}" is ignored by .gitignore and has no staged version to restore.`,
          'Ignored files live only in your Working Folder.',
        );
      }

      if (inWorking && getFileStatus(state, file) === 'untracked') {
        return makeError(
          state,
          command,
          `"${file}" is untracked, so Git has no saved copy to restore it from.`,
          'Stage it first with `git add ' + file + '` before Git can track or restore it.',
        );
      }

      return makeError(
        state,
        command,
        `Could not find "${file}" in Staging to restore from.`,
        'Check the file name on the Staging Area cards.',
      );
    }

    if (inWorking && state.working[file] === state.staging[file]) {
      return makeError(
        state,
        command,
        `"${file}" already matches Staging—no edits to discard.`,
        'Edit the file first, or use `git restore --staged ' + file + '` if it differs from HEAD.',
      );
    }

    nextWorking[file] = state.staging[file];
    restoredFiles.push(file);
    events.push({
      type: 'FILE_RESTORED',
      file,
      from: 'staging',
      to: 'working',
    });
  }

  return {
    ok: true,
    command,
    newState: {
      ...state,
      working: nextWorking,
    },
    events,
    explanation: `Restored ${formatFileList(restoredFiles)} in your Working Folder back to the snapshot in Staging.`,
  };
}

export function runStash(state: GitState, args: string[], command: string): CommandResult {
  const first = args[0];

  // git stash | git stash push [-m "<msg>"] | git stash -m "<msg>"
  if (!first || first === 'push' || first === '-m' || first === '--message' || first.startsWith('--message=')) {
    const pushArgs = first === 'push' ? args.slice(1) : args;
    let customMessage: string | undefined;

    for (let i = 0; i < pushArgs.length; i += 1) {
      const token = pushArgs[i];
      if (token === '-m' || token === '--message') {
        const value = pushArgs[i + 1];
        if (!value) {
          return makeError(
            state,
            command,
            'Missing message after `-m`.',
            'Add a short label in quotes, like `git stash push -m "WIP header tweaks"`.',
          );
        }
        customMessage = value;
        i += 1;
        continue;
      }
      if (token.startsWith('--message=')) {
        const value = token.slice('--message='.length);
        if (!value) {
          return makeError(
            state,
            command,
            'Missing message after `--message=`.',
            'Try `git stash push -m "WIP header tweaks"`.',
          );
        }
        customMessage = value;
        continue;
      }
      return makeError(
        state,
        command,
        `Unexpected argument "${token}" for git stash push.`,
        'Try `git stash` or `git stash push -m "short note"`.',
      );
    }

    const head = getHeadSnapshot(state);
    const trackedCandidates = Array.from(
      new Set([...Object.keys(head), ...Object.keys(state.staging)]),
    )
      .filter((file) => !state.ignored.includes(file))
      .sort();

    const snapshot: Record<string, string> = {};
    const stagedMap: Record<string, string> = {};
    const changedFiles: string[] = [];

    const nextWorking: Record<string, string> = { ...state.working };
    const nextStaging: Record<string, string> = { ...state.staging };

    for (const file of trackedCandidates) {
      const inHead = hasOwn(head, file);
      const inStaging = hasOwn(state.staging, file);
      const inWorking = hasOwn(state.working, file);

      if (inHead) {
        const workingChanged = !inWorking || state.working[file] !== head[file];
        const stagingChanged = !inStaging || state.staging[file] !== head[file];
        if (!workingChanged && !stagingChanged) continue;

        changedFiles.push(file);
        if (inWorking && workingChanged) {
          snapshot[file] = state.working[file];
        } else if (inWorking && stagingChanged) {
          snapshot[file] = state.working[file];
        }
        if (inStaging && stagingChanged) {
          stagedMap[file] = state.staging[file];
        }
        nextWorking[file] = head[file];
        nextStaging[file] = head[file];
      } else if (inStaging) {
        // Newly staged (added to index, not yet in HEAD)
        changedFiles.push(file);
        stagedMap[file] = state.staging[file];
        if (inWorking) {
          snapshot[file] = state.working[file];
          delete nextWorking[file];
        }
        delete nextStaging[file];
      }
    }

    if (changedFiles.length === 0) {
      return makeError(
        state,
        command,
        'No local tracked changes to stash.',
        'Git only stashes modified or staged files by default—untracked and ignored files stay right where they are.',
      );
    }

    const headCommitId = state.branches[state.headBranch];
    const headCommitMsg = headCommitId ? state.commits[headCommitId]?.message ?? '' : '';
    const defaultMessage = headCommitId
      ? `WIP on ${state.headBranch}: ${headCommitId.slice(0, 7)}${headCommitMsg ? ` ${headCommitMsg}` : ''}`
      : `WIP on ${state.headBranch}`;
    const message = customMessage ?? defaultMessage;
    const stashId = nextStashId(state.stash);

    const entry: StashEntry =
      Object.keys(stagedMap).length > 0
        ? { id: stashId, message, snapshot, staged: stagedMap }
        : { id: stashId, message, snapshot };

    const untouchedUntracked = Object.keys(state.working)
      .filter((file) => !state.ignored.includes(file) && getFileStatus(state, file) === 'untracked')
      .sort();
    const untouchedIgnored = Object.keys(state.working)
      .filter((file) => state.ignored.includes(file))
      .sort();
    const untouchedNotes: string[] = [];
    if (untouchedUntracked.length > 0) {
      untouchedNotes.push(`untracked (${formatFileList(untouchedUntracked)})`);
    }
    if (untouchedIgnored.length > 0) {
      untouchedNotes.push(`ignored (${formatFileList(untouchedIgnored)})`);
    }
    const untouchedSuffix =
      untouchedNotes.length > 0
        ? ` Left ${untouchedNotes.join(' and ')} untouched in your Working Folder.`
        : ' Untracked and ignored files are left untouched.';

    return {
      ok: true,
      command,
      newState: {
        ...state,
        working: nextWorking,
        staging: nextStaging,
        stash: [entry, ...state.stash],
      },
      events: [
        {
          type: 'STASH_PUSHED',
          stashId,
          message,
          files: changedFiles,
        },
      ],
      explanation: `Tucked ${formatFileList(changedFiles)} into the Stash shelf as stash@{0} (${stashId}: "${message}") and reset tracked files to HEAD.${untouchedSuffix}`,
    };
  }

  // git stash list
  if (first === 'list') {
    if (args.length > 1) {
      return makeError(
        state,
        command,
        'Unexpected extra arguments for `git stash list`.',
        'Just run `git stash list` to peek at your saved shelf.',
      );
    }

    const explanation =
      state.stash.length === 0
        ? 'Your Stash shelf is empty (0 stashes).'
        : `Stash shelf (${state.stash.length}): ${state.stash
            .map((entry, idx) => `stash@{${idx}}: ${entry.message} (${entry.id})`)
            .join(' • ')}`;

    return {
      ok: true,
      command,
      newState: state,
      events: [
        {
          type: 'ZONE_SCANNED',
          command: 'status',
          zones: ['stash'],
        },
      ],
      explanation,
    };
  }

  // git stash pop | apply [stash@{N}]
  if (first === 'pop' || first === 'apply') {
    const isApply = first === 'apply';
    if (state.stash.length === 0) {
      return makeError(
        state,
        command,
        'No stash entries found.',
        'Your Stash shelf is empty—save tracked edits first with `git stash`.',
      );
    }

    let index = 0;
    if (args.length > 2) {
      return makeError(
        state,
        command,
        `Too many arguments for \`git stash ${first}\`.`,
        `Run \`git stash ${first}\` or pass a single reference like \`stash@{0}\`.`,
      );
    }
    if (args.length === 2) {
      const parsed = parseStashRef(args[1]);
      if (parsed === null || parsed >= state.stash.length) {
        return makeError(
          state,
          command,
          `"${args[1]}" is not a valid stash entry.`,
          `Valid entries right now: ${state.stash.map((_, i) => `stash@{${i}}`).join(', ')}.`,
        );
      }
      index = parsed;
    }

    const entry = state.stash[index];
    const nextWorking: Record<string, string> = {
      ...state.working,
      ...entry.snapshot,
    };
    const nextStaging: Record<string, string> = entry.staged
      ? {
          ...state.staging,
          ...entry.staged,
        }
      : { ...state.staging };

    const restoredFiles = Array.from(
      new Set([...Object.keys(entry.snapshot), ...Object.keys(entry.staged ?? {})]),
    ).sort();

    const nextStash = isApply
      ? state.stash
      : state.stash.filter((_, i) => i !== index);

    return {
      ok: true,
      command,
      newState: {
        ...state,
        working: nextWorking,
        staging: nextStaging,
        stash: nextStash,
      },
      events: [
        {
          type: 'STASH_POPPED',
          stashId: entry.id,
          files: restoredFiles,
          keptInStash: isApply,
        },
      ],
      explanation: isApply
        ? `Applied stash@{${index}} (${entry.id}) back to ${formatFileList(restoredFiles)} and kept a copy on the Stash shelf.`
        : `Popped stash@{${index}} (${entry.id}) back to ${formatFileList(restoredFiles)} and removed it from the Stash shelf.`,
    };
  }

  // git stash drop [stash@{N}]
  if (first === 'drop') {
    if (state.stash.length === 0) {
      return makeError(
        state,
        command,
        'No stash entries to drop.',
        'Your Stash shelf is already empty.',
      );
    }

    let index = 0;
    if (args.length > 2) {
      return makeError(
        state,
        command,
        'Too many arguments for `git stash drop`.',
        'Run `git stash drop` or pass a single reference like `stash@{0}`.',
      );
    }
    if (args.length === 2) {
      const parsed = parseStashRef(args[1]);
      if (parsed === null || parsed >= state.stash.length) {
        return makeError(
          state,
          command,
          `"${args[1]}" is not a valid stash entry.`,
          `Valid entries right now: ${state.stash.map((_, i) => `stash@{${i}}`).join(', ')}.`,
        );
      }
      index = parsed;
    }

    const entry = state.stash[index];
    const nextStash = state.stash.filter((_, i) => i !== index);

    return {
      ok: true,
      command,
      newState: {
        ...state,
        stash: nextStash,
      },
      events: [
        {
          type: 'STASH_DROPPED',
          stashId: entry.id,
        },
      ],
      explanation: `Dropped stash@{${index}} (${entry.id}: "${entry.message}") from your Stash shelf.`,
    };
  }

  return makeError(
    state,
    command,
    `Unknown stash subcommand "${first}".`,
    'Try `git stash`, `git stash push -m "msg"`, `git stash list`, `git stash apply`, `git stash pop`, or `git stash drop`.',
  );
}
