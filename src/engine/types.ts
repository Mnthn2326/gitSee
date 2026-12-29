export type ZoneId = 'working' | 'staging' | 'local' | 'stash' | 'remote';

export type FileStatus =
  | 'clean'
  | 'untracked'
  | 'modified'
  | 'staged'
  | 'staged-modified'
  | 'conflicted'
  | 'ignored';

export interface Commit {
  id: string;
  message: string;
  parentIds: string[];
  snapshot: Record<string, string>;
  author: string;
  authorColor?: string;
  authorAvatar?: string;
}

export interface StashEntry {
  id: string;
  message: string;
  snapshot: Record<string, string>;
  staged?: Record<string, string>;
}

export interface PullRequest {
  id: number;
  title: string;
  sourceBranch: string;
  targetBranch: string;
  status: 'open' | 'approved' | 'changes-requested' | 'merged';
  reviews: Array<{ author: string; verdict: 'comment' | 'approve' | 'request-changes'; body: string }>;
  hasConflict?: boolean;
  mergeStrategy?: 'merge-commit' | 'squash' | 'rebase';
}

export interface RemoteState {
  name: string;
  url?: string;
  branches: Record<string, string>;
  commits: Record<string, Commit>;
  prs?: PullRequest[];
}

export interface GitConfig {
  userName: string;
  userEmail: string;
  userColor?: string;
  userAvatar?: string;
}

export interface MergeState {
  sourceBranch: string;
  targetBranch: string;
  sourceCommitId: string;
  conflictedFiles: string[];
}

export interface GitState {
  working: Record<string, string>;
  staging: Record<string, string>;
  ignored: string[];
  folders?: string[];
  commits: Record<string, Commit>;
  branches: Record<string, string>;
  headBranch: string;
  stash: StashEntry[];
  remote: RemoteState;
  config?: GitConfig;
  remoteTracking?: Record<string, string>;
  upstreams?: Record<string, string>;
  remotes?: Record<string, string>;
  mergeInProgress?: MergeState | null;
  initialized?: boolean;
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
    }
  // Basics
  | {
      type: 'ZONE_SCANNED';
      command: 'init' | 'status' | 'diff' | 'log';
      zones: ZoneId[];
      files?: string[];
      commitIds?: string[];
    }
  | {
      type: 'CONFIG_UPDATED';
      key: 'user.name' | 'user.email';
      value: string;
    }
  | {
      type: 'COMMIT_CREATED';
      commitId: string;
      message: string;
      branch: string;
      parentIds: string[];
      files: string[];
    }
  // Undo & Stash
  | {
      type: 'FILE_RESTORED';
      file: string;
      from: 'staging' | 'local';
      to: 'working' | 'staging';
    }
  | {
      type: 'STASH_PUSHED';
      stashId: string;
      message: string;
      files: string[];
    }
  | {
      type: 'STASH_POPPED';
      stashId: string;
      files: string[];
      keptInStash: boolean;
    }
  | {
      type: 'STASH_DROPPED';
      stashId: string;
    }
  // Branching & Merging
  | {
      type: 'BRANCH_CREATED';
      name: string;
      commitId: string;
    }
  | {
      type: 'HEAD_MOVED';
      fromBranch: string;
      toBranch: string;
      commitId: string;
    }
  | {
      type: 'MERGE_COMPLETED';
      source: string;
      target: string;
      strategy: 'ff' | 'three-way';
      commitId: string;
    }
  | {
      type: 'MERGE_CONFLICT';
      source: string;
      target: string;
      files: string[];
    }
  // Remote & GitHub
  | {
      type: 'REMOTE_ADDED';
      name: string;
      url: string;
    }
  | {
      type: 'COMMITS_SYNCED';
      direction: 'fetch' | 'push' | 'clone';
      branch: string;
      commitIds: string[];
      rejected?: boolean;
    }
  | {
      type: 'PR_UPDATED';
      id: number;
      action: 'repo-create' | 'open' | 'review' | 'merge' | 'resolve-conflict';
      title?: string;
      strategy?: 'merge-commit' | 'squash' | 'rebase';
      verdict?: 'comment' | 'approve' | 'request-changes';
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
