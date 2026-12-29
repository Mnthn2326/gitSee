import type { Commit, GitState } from './types';

export function createInitialState(): GitState {
  const initialSnapshot: Record<string, string> = {
    'README.md': '# Git Crew\nWelcome aboard!\n',
  };

  const initialCommit: Commit = {
    id: 'c1a2b3d',
    message: 'Initial commit',
    parentIds: [],
    snapshot: { ...initialSnapshot },
    author: 'crew-host',
  };

  return {
    working: {
      'README.md': '# Git Crew\nWelcome aboard!\nNow learning git add!\n',
      'index.html': '<h1>Hello, Git Crew!</h1>\n',
      'styles.css': 'body { font-family: sans-serif; }\n',
      '.env': 'SECRET_KEY=keep-me-private\n',
    },
    staging: { ...initialSnapshot },
    ignored: ['.env'],
    commits: {
      [initialCommit.id]: initialCommit,
    },
    branches: {
      main: initialCommit.id,
    },
    headBranch: 'main',
    stash: [],
    remote: {
      name: 'origin',
      url: 'https://github.com/git-crew/playground.git',
      branches: {
        main: initialCommit.id,
      },
      commits: {
        [initialCommit.id]: {
          ...initialCommit,
          snapshot: { ...initialSnapshot },
          parentIds: [],
        },
      },
      prs: [],
    },
    config: {
      userName: 'Crew Player',
      userEmail: 'player@gitcrew.dev',
    },
    remotes: {
      origin: 'https://github.com/git-crew/playground.git',
    },
    remoteTracking: {
      'origin/main': initialCommit.id,
    },
    upstreams: {
      main: 'origin/main',
    },
    mergeInProgress: null,
    initialized: true,
  };
}
