import { sanitizePlayerName, stripUnsafeChars } from './sanitize';

export const AVATAR_CHOICES = ['🦊', '🐙', '🚀', '🐸', '🦉', '🐼', '🐝', '🐱'] as const;
export const PLAYER_COLOR_CHOICES = [
  '#2563eb',
  '#1f8a5b',
  '#c23b4f',
  '#6d47d9',
  '#b4690e',
  '#0d9488',
] as const;

export type ThemeChoice = 'parchment' | 'mint' | 'twilight';
export type FontChoice = 'dyslexic' | 'sans' | 'rounded' | 'mono';
export type ReducedMotionChoice = 'system' | 'on' | 'off';

export interface ProfileSettings {
  name: string;
  email: string;
  avatar: string;
  color: string;
  theme: ThemeChoice;
  font: FontChoice;
  sound: boolean;
  reducedMotion: ReducedMotionChoice;
}

export interface BadgeStatus {
  id: string;
  icon: string;
  label: string;
  hint: string;
  earned: boolean;
}

export interface PlayerProgress {
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  badges: BadgeStatus[];
}

export const DEFAULT_FAKE_EMAIL = 'learner@gitsee.local';

export function makeFakeEmail(name: string): string {
  const slug = sanitizePlayerName(name, 'learner')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return `${slug || 'learner'}@gitsee.local`;
}

export function sanitizeEmailInput(raw: string): string {
  const cleaned = stripUnsafeChars(raw).replace(/\s+/g, '').trim();
  return cleaned.slice(0, 80);
}

export function extractCommandName(command: string): string | null {
  const parts = command.trim().split(/\s+/);
  if (parts.length === 0) return null;
  if (parts[0] === 'git' && parts[1]) return `git ${parts[1]}`;
  if (parts[0] === 'gh' && parts[1]) return parts[2] ? `gh ${parts[1]} ${parts[2]}` : `gh ${parts[1]}`;
  return null;
}

export function computePlayerProgress(params: {
  commandsLearned: string[];
  totalSuccessfulCommands: number;
  fileActionsCount: number;
  conflictResolved: boolean;
  joinedRoom: boolean;
}): PlayerProgress {
  const {
    commandsLearned,
    totalSuccessfulCommands,
    fileActionsCount,
    conflictResolved,
    joinedRoom,
  } = params;

  const uniqueCount = commandsLearned.length;
  const xp =
    totalSuccessfulCommands * 15 +
    uniqueCount * 25 +
    fileActionsCount * 10 +
    (conflictResolved ? 80 : 0) +
    (joinedRoom ? 40 : 0);

  const xpPerLevel = 150;
  const level = Math.floor(xp / xpPerLevel) + 1;
  const xpIntoLevel = xp % xpPerLevel;

  const has = (cmd: string) => commandsLearned.includes(cmd);

  const badges: BadgeStatus[] = [
    {
      id: 'first-stage',
      icon: '📦',
      label: 'First Stage',
      hint: 'Run git add',
      earned: has('git add'),
    },
    {
      id: 'snapshooter',
      icon: '📸',
      label: 'Snapshooter',
      hint: 'Run git commit',
      earned: has('git commit'),
    },
    {
      id: 'brancher',
      icon: '🌿',
      label: 'Branch Explorer',
      hint: 'Run git branch or git switch',
      earned: has('git branch') || has('git switch'),
    },
    {
      id: 'file-wrangler',
      icon: '🗂️',
      label: 'File Wrangler',
      hint: 'Create, edit, rename, or delete a file',
      earned: fileActionsCount >= 1,
    },
    {
      id: 'team-player',
      icon: '🤝',
      label: 'Team Player',
      hint: 'Join a multiplayer room',
      earned: joinedRoom,
    },
    {
      id: 'peacemaker',
      icon: '🧩',
      label: 'Conflict Solver',
      hint: 'Resolve a merge conflict and push',
      earned: conflictResolved,
    },
  ];

  return {
    xp,
    level,
    xpIntoLevel,
    xpForNextLevel: xpPerLevel,
    badges,
  };
}
