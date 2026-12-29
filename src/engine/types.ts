export type ZoneId = 'working' | 'staging' | 'local' | 'stash' | 'remote';

export type FileStatus =
  | 'clean'
  | 'untracked'
  | 'modified'
  | 'staged'
  | 'staged-modified'
  | 'ignored';

export interface Commit {
  id: string;
  message: string;
  parentIds: string[];
  snapshot: Record<string, string>;
  author: string;
}

export interface StashEntry {
  id: string;
  message: string;
  snapshot: Record<string, string>;
}

export interface RemoteState {
  name: string;
  branches: Record<string, string>;
  commits: Record<string, Commit>;
}

export interface GitState {
  working: Record<string, string>;
  staging: Record<string, string>;
  ignored: string[];
  commits: Record<string, Commit>;
  branches: Record<string, string>;
  headBranch: string;
  stash: StashEntry[];
  remote: RemoteState;
}

export type EngineEvent =
  | {
      type: 'FILE_COPIED';
      file: string;
      from: 'working';
      to: 'staging';
      status: 'untracked' | 'modified';
    }
  | {
      type: 'FILE_IGNORED';
      file: string;
      zone: 'working';
      reason: string;
    }
  | {
      type: 'ERROR';
      command: string;
      message: string;
      hint: string;
    };

export interface CommandError {
  message: string;
  hint: string;
}

export interface CommandSuccessResult {
  ok: true;
  command: string;
  newState: GitState;
  events: EngineEvent[];
  explanation: string;
}

export interface CommandErrorResult {
  ok: false;
  command: string;
  newState: GitState;
  events: EngineEvent[];
  explanation: string;
  error: CommandError;
}

export type CommandResult = CommandSuccessResult | CommandErrorResult;
