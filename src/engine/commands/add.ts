import { getFileStatus } from '../status';
import type { CommandResult, EngineEvent, GitState } from '../types';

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

export function runAdd(state: GitState, args: string[], command: string): CommandResult {
  if (args.length === 0) {
    return makeError(
      state,
      command,
      'Nothing specified, nothing added.',
      'Tell Git which file to stage—like `git add index.html`—or use `git add .` to stage everything ready.',
    );
  }

  const nextStaging: Record<string, string> = { ...state.staging };
  const events: EngineEvent[] = [];
  const stagedFiles: string[] = [];
  const ignoredEvents: EngineEvent[] = [];
  const stageAll = args.includes('.');

  if (stageAll) {
    const workingFiles = Object.keys(state.working).sort();

    for (const file of workingFiles) {
      if (state.ignored.includes(file)) {
        ignoredEvents.push({
          type: 'FILE_IGNORED',
          file,
          zone: 'working',
          reason: 'Listed in .gitignore',
        });
        continue;
      }

      const status = getFileStatus(state, file);
      if (status === 'untracked' || status === 'modified' || status === 'staged-modified') {
        nextStaging[file] = state.working[file];
        stagedFiles.push(file);
        events.push({
          type: 'FILE_COPIED',
          file,
          from: 'working',
          to: 'staging',
          status: status === 'untracked' ? 'untracked' : 'modified',
        });
      }
    }

    if (stagedFiles.length === 0) {
      return makeError(
        state,
        command,
        'Everything ready is already staged—no new changes to add.',
        ignoredEvents.length > 0
          ? 'Ignored files like `.env` stay safely in your Working Folder because of `.gitignore`.'
          : 'Edit a file or try Replay to watch the last staging animation again.',
        ignoredEvents,
      );
    }

    const skippedNote =
      ignoredEvents.length > 0
        ? ` (${formatFileList(ignoredEvents.map((e) => (e.type === 'FILE_IGNORED' ? e.file : '')))} stayed ignored by .gitignore)`
        : '';

    return {
      ok: true,
      command,
      newState: {
        ...state,
        staging: nextStaging,
      },
      events: [...events, ...ignoredEvents],
      explanation: `Copied ${formatFileList(stagedFiles)} from Working Folder into Staging for your next commit${skippedNote}.`,
    };
  }

  for (const file of args) {
    if (!Object.prototype.hasOwnProperty.call(state.working, file)) {
      return makeError(
        state,
        command,
        `Could not find "${file}" in your Working Folder.`,
        `Check the exact file name on the Working Folder cards (available: ${Object.keys(state.working).join(', ')}).`,
      );
    }

    if (state.ignored.includes(file)) {
      const ignoredEvent: EngineEvent = {
        type: 'FILE_IGNORED',
        file,
        zone: 'working',
        reason: 'Listed in .gitignore',
      };
      return makeError(
        state,
        command,
        `"${file}" is ignored by .gitignore, so Git skipped it.`,
        'Ignored files like secrets and local configs stay in your Working Folder and are not staged.',
        [ignoredEvent],
      );
    }

    const status = getFileStatus(state, file);
    if (status === 'clean' || status === 'staged') {
      return makeError(
        state,
        command,
        `"${file}" has no new edits to stage.`,
        status === 'staged'
          ? 'That exact version is already sitting in Staging—edit it again if you want to re-stage.'
          : 'It already matches both Staging and the latest commit.',
      );
    }

    if (stagedFiles.includes(file)) {
      continue;
    }

    nextStaging[file] = state.working[file];
    stagedFiles.push(file);
    events.push({
      type: 'FILE_COPIED',
      file,
      from: 'working',
      to: 'staging',
      status: status === 'untracked' ? 'untracked' : 'modified',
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
    explanation: `Copied ${formatFileList(stagedFiles)} from Working Folder to Staging so it's lined up for your next commit (not committed yet!).`,
  };
}
