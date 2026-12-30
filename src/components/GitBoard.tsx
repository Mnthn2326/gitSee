import { motion } from 'motion/react';
import { Suspense, lazy } from 'react';
import { getFileStatus, type EngineEvent, type FileStatus, type GitState } from '../engine';

const BasicsAnimations = lazy(() =>
  import('./animations/BasicsAnimations').then((m) => ({ default: m.BasicsAnimations })),
);
const BranchingAnimations = lazy(() =>
  import('./animations/BranchingAnimations').then((m) => ({ default: m.BranchingAnimations })),
);
const RemoteGithubAnimations = lazy(() =>
  import('./animations/RemoteGithubAnimations').then((m) => ({ default: m.RemoteGithubAnimations })),
);
const UndoStashAnimations = lazy(() =>
  import('./animations/UndoStashAnimations').then((m) => ({ default: m.UndoStashAnimations })),
);
import {
  CARD_H,
  CARD_OFFSET_X,
  CARD_W,
  ZONE_H,
  ZONE_W,
  ZONE_Y,
  ZONES,
  getFileSlotY,
} from './boardLayout';

export interface ActiveAnimation {
  id: number;
  fromState: GitState;
  toState: GitState;
  events: EngineEvent[];
}

interface GitBoardProps {
  displayState: GitState;
  animation: ActiveAnimation | null;
  slowMo: boolean;
  arrivedFiles: string[];
  playerAvatar?: string;
  playerColor?: string;
  onSelectFile?: (file: string) => void;
}

const STATUS_META: Record<
  FileStatus,
  { label: string; bg: string; fg: string; border: string; dashed?: boolean }
> = {
  untracked: {
    label: 'Untracked',
    bg: '#f2f4f7',
    fg: '#475467',
    border: '#98a2b3',
    dashed: true,
  },
  modified: {
    label: 'Modified',
    bg: '#fff2d8',
    fg: '#9a5804',
    border: '#e5a028',
  },
  staged: {
    label: 'Staged',
    bg: '#e1f7eb',
    fg: '#156c44',
    border: '#2ca26c',
  },
  'staged-modified': {
    label: 'Re-edit',
    bg: '#fff0db',
    fg: '#b54708',
    border: '#f79009',
  },
  conflicted: {
    label: 'Conflict',
    bg: '#fdecef',
    fg: '#c23b4f',
    border: '#dc5b6c',
    dashed: true,
  },
  ignored: {
    label: 'Ignored',
    bg: '#f4f0f7',
    fg: '#6b4c80',
    border: '#b8a2c8',
    dashed: true,
  },
  clean: {
    label: 'Clean',
    bg: '#e8f1ff',
    fg: '#1e4fa3',
    border: '#7faef7',
  },
};

function truncateCardName(name: string, maxLen = 16): string {
  if (name.length <= maxLen) return name;
  return `…${name.slice(-(maxLen - 1))}`;
}

function truncateBranch(name: string, maxLen = 11): string {
  if (name.length <= maxLen) return name;
  return `${name.slice(0, maxLen - 1)}…`;
}

function FileCardSvg({
  x,
  y,
  name,
  badgeText,
  badgeBg,
  badgeFg,
  stroke,
  dashed,
  highlight,
  onClick,
}: {
  x: number;
  y: number;
  name: string;
  badgeText: string;
  badgeBg: string;
  badgeFg: string;
  stroke: string;
  dashed?: boolean;
  highlight?: 'copy' | 'ignored' | 'staged' | null;
  onClick?: () => void;
}) {
  return (
    <g
      transform={`translate(${x}, ${y})`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `Edit ${name}` : undefined}
      style={onClick ? { cursor: 'pointer' } : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <title>{name}</title>
      <rect
        width={CARD_W}
        height={CARD_H}
        rx={12}
        fill="#ffffff"
        stroke={
          highlight === 'copy'
            ? '#0ea564'
            : highlight === 'ignored'
              ? '#e11d48'
              : stroke || '#182230'
        }
        strokeWidth={highlight ? 3 : 2.2}
        strokeDasharray={dashed ? '5 4' : undefined}
      />
      <g transform="translate(11, 13)">
        <path
          d="M0 2C0 0.9 0.9 0 2 0H11L16 5V21C16 22.1 15.1 23 14 23H2C0.9 23 0.9 22.1 0 21V2Z"
          fill={badgeBg}
          stroke="#182230"
          strokeWidth={1.6}
        />
        <path d="M11 0V5H16" fill="none" stroke="#182230" strokeWidth={1.6} />
      </g>
      <text
        x={35}
        y={24}
        fontFamily="'Recursive Variable', ui-monospace, monospace"
        fontSize={11.5}
        fontWeight={700}
        fill="#182230"
      >
        {truncateCardName(name)}
      </text>
      <rect x={35} y={30} width={badgeText.length * 5.6 + 14} height={14} rx={7} fill={badgeBg} />
      <text
        x={42}
        y={40.5}
        fontFamily="Inter, system-ui, sans-serif"
        fontSize={9.5}
        fontWeight={700}
        fill={badgeFg}
      >
        {badgeText}
      </text>
      {highlight === 'ignored' && (
        <g transform={`translate(${CARD_W - 26}, 10)`}>
          <circle cx={10} cy={10} r={10} fill="#fdecef" stroke="#dc5b6c" strokeWidth={1.4} />
          <text
            x={10}
            y={14}
            textAnchor="middle"
            fontSize={11}
            fontWeight={700}
            fill="#c23b4f"
          >
            !
          </text>
        </g>
      )}
    </g>
  );
}

function getRecentCommits(
  commits: GitState['commits'],
  tipId: string | undefined,
  maxCount: number,
) {
  const result: GitState['commits'][string][] = [];
  const seen = new Set<string>();
  const queue = tipId ? [tipId] : [];

  while (queue.length > 0 && result.length < maxCount) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    const commit = commits[id];
    if (!commit) continue;
    seen.add(id);
    result.push(commit);
    for (const parentId of commit.parentIds) {
      if (!seen.has(parentId)) queue.push(parentId);
    }
  }

  return result;
}

export function GitBoard({
  displayState,
  animation,
  slowMo,
  arrivedFiles,
  playerAvatar,
  playerColor,
  onSelectFile,
}: GitBoardProps) {
  const workingStatusState = animation ? animation.fromState : displayState;
  const workingFiles = Object.keys(workingStatusState.working).sort();
  const baseStagingFiles = animation
    ? Object.keys(animation.fromState.staging).sort()
    : Object.keys(displayState.staging).sort();

  const allStagingOrder = animation
    ? Object.keys(animation.toState.staging).sort()
    : Object.keys(displayState.staging).sort();
  const visibleStagingFiles = animation
    ? allStagingOrder.filter((f) => baseStagingFiles.includes(f) || arrivedFiles.includes(f))
    : allStagingOrder;

  const copiedEvents =
    animation?.events.filter(
      (e): e is Extract<EngineEvent, { type: 'FILE_COPIED' }> => e.type === 'FILE_COPIED',
    ) ?? [];

  const ignoredFiles = new Set(
    animation?.events
      .filter((e): e is Extract<EngineEvent, { type: 'FILE_IGNORED' }> => e.type === 'FILE_IGNORED')
      .map((e) => e.file) ?? [],
  );

  const copiedFileSet = new Set(copiedEvents.map((e) => e.file));

  const duration = slowMo ? 2.4 : 0.78;
  const stagger = slowMo ? 0.55 : 0.16;

  const workingZone = ZONES[0];
  const stagingZone = ZONES[1];
  const localZone = ZONES[2];
  const stashZone = ZONES[3];
  const remoteZone = ZONES[4];

  const localCommitId = displayState.branches[displayState.headBranch];
  const recentLocalCommits = getRecentCommits(displayState.commits, localCommitId, 3);
  const localBranches = Object.keys(displayState.branches).sort();

  const remoteBranches = Object.keys(displayState.remote.branches).sort();
  const remoteTipId =
    displayState.remote.branches.main ?? displayState.remote.branches[remoteBranches[0] ?? ''];
  const remoteCommit = remoteTipId ? displayState.remote.commits[remoteTipId] : null;
  const prs = displayState.remote.prs ?? [];
  const latestPr = prs.length > 0 ? prs[prs.length - 1] : null;

  return (
    <div className="board-svg-wrap">
      <svg
        className="board-svg"
        viewBox="0 0 1160 404"
        role="img"
        aria-label="Five Git zones: Working Folder, Staging Area, Local Repo, Stash, and Remote"
      >
        <defs>
          <marker
            id="zone-arrow"
            viewBox="0 0 10 10"
            refX={7}
            refY={5}
            markerWidth={6}
            markerHeight={6}
            orient="auto-start-reverse"
          >
            <path d="M0 1L8 5L0 9Z" fill="#98a2b3" />
          </marker>
          <marker
            id="copy-arrow"
            viewBox="0 0 10 10"
            refX={7}
            refY={5}
            markerWidth={6}
            markerHeight={6}
            orient="auto-start-reverse"
          >
            <path d="M0 1L8 5L0 9Z" fill="#1f8a5b" />
          </marker>
          <filter id="flying-shadow" x="-20%" y="-20%" width="140%" height="160%">
            <feDropShadow dx={0} dy={10} stdDeviation={7} floodColor="#182230" floodOpacity={0.22} />
          </filter>
        </defs>

        {/* Subtle bridge connectors between zones */}
        {ZONES.slice(0, -1).map((zone, i) => {
          const next = ZONES[i + 1];
          const x1 = zone.x + ZONE_W;
          const x2 = next.x;
          const cy = ZONE_Y + ZONE_H / 2;
          return (
            <line
              key={zone.id}
              x1={x1 + 2}
              y1={cy}
              x2={x2 - 4}
              y2={cy}
              stroke="#c4bdb0"
              strokeWidth={2}
              strokeDasharray="4 4"
              markerEnd="url(#zone-arrow)"
            />
          );
        })}

        {/* Five zones */}
        {ZONES.map((zone, idx) => (
          <g key={zone.id}>
            <rect
              x={zone.x}
              y={ZONE_Y}
              width={ZONE_W}
              height={ZONE_H}
              rx={18}
              fill={zone.fill}
              stroke="#182230"
              strokeWidth={2.8}
            />
            <path
              d={`M ${zone.x} ${ZONE_Y + 18} Q ${zone.x} ${ZONE_Y} ${zone.x + 18} ${ZONE_Y} H ${zone.x + ZONE_W - 18} Q ${zone.x + ZONE_W} ${ZONE_Y} ${zone.x + ZONE_W} ${ZONE_Y + 18} V ${ZONE_Y + 56} H ${zone.x} Z`}
              fill={zone.headerFill}
              stroke="#182230"
              strokeWidth={2.4}
            />
            <text
              x={zone.x + 14}
              y={ZONE_Y + 25}
              fontFamily="'Shantell Sans', system-ui, sans-serif"
              fontSize={13.5}
              fontWeight={800}
              fill={zone.text}
            >
              {idx + 1}. {zone.title}
            </text>
            <text
              x={zone.x + 14}
              y={ZONE_Y + 44}
              fontFamily="'Recursive Variable', ui-monospace, monospace"
              fontSize={10}
              fontWeight={600}
              fill={zone.text}
              opacity={0.9}
            >
              {zone.subtitle}
            </text>
          </g>
        ))}

        {/* Zone 1: Working Folder files */}
        {workingFiles.slice(0, 4).map((file, idx) => {
          const status = getFileStatus(workingStatusState, file);
          const meta = STATUS_META[status];
          const isIgnoredHit = ignoredFiles.has(file);
          const isCopySource = copiedFileSet.has(file);

          return (
            <motion.g
              key={`wf-${file}-${isIgnoredHit ? animation?.id : 'base'}`}
              animate={
                isIgnoredHit
                  ? { x: [0, -6, 6, -4, 4, 0] }
                  : isCopySource
                    ? { scale: [1, 1.03, 1] }
                    : { x: 0, scale: 1 }
              }
              transition={
                isIgnoredHit
                  ? { duration: slowMo ? 1.1 : 0.45, ease: 'easeInOut' }
                  : { duration: slowMo ? 0.9 : 0.35, ease: 'easeOut' }
              }
              style={{
                transformOrigin: `${workingZone.x + ZONE_W / 2}px ${getFileSlotY(idx) + CARD_H / 2}px`,
              }}
            >
              <FileCardSvg
                x={workingZone.x + CARD_OFFSET_X}
                y={getFileSlotY(idx)}
                name={file}
                badgeText={isIgnoredHit ? 'Blocked (.gitignore)' : meta.label}
                badgeBg={isIgnoredHit ? '#fdecef' : meta.bg}
                badgeFg={isIgnoredHit ? '#c23b4f' : meta.fg}
                stroke={meta.border}
                dashed={meta.dashed}
                highlight={isIgnoredHit ? 'ignored' : isCopySource ? 'copy' : null}
                onClick={onSelectFile ? () => onSelectFile(file) : undefined}
              />
            </motion.g>
          );
        })}
        {workingFiles.length > 4 && (
          <text
            x={workingZone.x + ZONE_W / 2}
            y={ZONE_Y + ZONE_H - 12}
            textAnchor="middle"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontSize={10}
            fontWeight={600}
            fill="#8b5709"
          >
            +{workingFiles.length - 4} more in explorer ↓
          </text>
        )}

        {/* Zone 2: Staging Area files */}
        {visibleStagingFiles.length === 0 ? (
          <text
            x={stagingZone.x + ZONE_W / 2}
            y={ZONE_Y + 185}
            textAnchor="middle"
            fontFamily="Inter, system-ui, sans-serif"
            fontSize={12.5}
            fill="#4f8069"
          >
            Empty staging box
          </text>
        ) : (
          allStagingOrder.slice(0, 4).map((file, idx) => {
            if (!visibleStagingFiles.includes(file)) return null;
            const justArrived = arrivedFiles.includes(file);
            return (
              <motion.g
                key={`st-${file}`}
                initial={justArrived ? { opacity: 0.25, scale: 0.94 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                style={{
                  transformOrigin: `${stagingZone.x + ZONE_W / 2}px ${getFileSlotY(idx) + CARD_H / 2}px`,
                }}
              >
                <FileCardSvg
                  x={stagingZone.x + CARD_OFFSET_X}
                  y={getFileSlotY(idx)}
                  name={file}
                  badgeText={justArrived ? 'Staged just now' : 'Staged snapshot'}
                  badgeBg="#e1f7eb"
                  badgeFg="#156c44"
                  stroke="#2ca26c"
                  highlight={justArrived ? 'staged' : null}
                />
              </motion.g>
            );
          })
        )}

        {/* Zone 3: Local Repo */}
        <g transform={`translate(${localZone.x + ZONE_W / 2}, ${ZONE_Y + 86})`}>
          <title>{`HEAD → ${displayState.headBranch}`}</title>
          <rect
            x={-84}
            y={-14}
            width={168}
            height={26}
            rx={13}
            fill={playerColor ?? '#1d4ed8'}
            stroke="#182230"
            strokeWidth={2}
          />
          <text
            x={playerAvatar ? 12 : 0}
            y={3}
            textAnchor="middle"
            fontFamily="'Recursive Variable', ui-monospace, monospace"
            fontSize={10}
            fontWeight={700}
            fill="#ffffff"
          >
            HEAD → {truncateBranch(displayState.headBranch, 10)}
          </text>
          {playerAvatar && (
            <g transform="translate(-69, -1)">
              <circle cx={0} cy={0} r={10} fill="#ffffff" stroke="#182230" strokeWidth={1.6} />
              <text x={0} y={4} textAnchor="middle" fontSize={11}>
                {playerAvatar}
              </text>
            </g>
          )}

          {localBranches.length > 1 && (
            <text
              x={0}
              y={26}
              textAnchor="middle"
              fontFamily="'Recursive Variable', ui-monospace, monospace"
              fontSize={9}
              fill="#3b5f9e"
            >
              <title>{`Branches: ${localBranches.join(', ')}`}</title>
              {localBranches.length} branches ({truncateBranch(localBranches[0], 10)})
            </text>
          )}

          {recentLocalCommits.map((commit, idx) => {
            const cy = 58 + idx * 62;
            const isHead = idx === 0;
            const nodeColor = commit.authorColor ?? (isHead ? '#3b82f6' : '#93c5fd');
            const nodeStroke = '#182230';
            const dotAvatar = commit.authorAvatar;
            return (
              <g key={commit.id}>
                <title>
                  {commit.id} · {commit.message} — by {commit.author}
                </title>
                {idx > 0 && (
                  <line x1={0} y1={cy - 44} x2={0} y2={cy - 18} stroke="#60a5fa" strokeWidth={2.2} />
                )}
                <circle
                  cx={0}
                  cy={cy}
                  r={isHead ? 18 : 14}
                  fill={nodeColor}
                  stroke={nodeStroke}
                  strokeWidth={isHead ? 2.4 : 1.8}
                />
                <text
                  x={0}
                  y={cy + 3.5}
                  textAnchor="middle"
                  fontFamily="'Recursive Variable', ui-monospace, monospace"
                  fontSize={isHead ? 8.5 : 7.5}
                  fontWeight={700}
                  fill={isHead || commit.authorColor ? '#ffffff' : '#1e3a8a'}
                >
                  {commit.id.slice(0, 5)}
                </text>
                {dotAvatar && (
                  <g transform={`translate(${isHead ? 16 : 13}, ${cy - (isHead ? 14 : 11)})`}>
                    <circle cx={0} cy={0} r={9} fill="#ffffff" stroke="#182230" strokeWidth={1.5} />
                    <text x={0} y={3.5} textAnchor="middle" fontSize={10}>
                      {dotAvatar}
                    </text>
                  </g>
                )}
                <text
                  x={0}
                  y={cy + (isHead ? 31 : 27)}
                  textAnchor="middle"
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={10.5}
                  fontWeight={isHead ? 700 : 500}
                  fill="#1e3a8a"
                  stroke="#edf4ff"
                  strokeWidth={5}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                >
                  {commit.message.length > 20 ? `${commit.message.slice(0, 19)}…` : commit.message}
                </text>
                {isHead && (
                  <text
                    x={0}
                    y={cy + 43}
                    textAnchor="middle"
                    fontFamily="Inter, system-ui, sans-serif"
                    fontSize={9}
                    fontWeight={600}
                    fill={commit.authorColor ?? '#3b5f9e'}
                  >
                    by {commit.author}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Zone 4: Stash */}
        <g transform={`translate(${stashZone.x + ZONE_W / 2}, ${ZONE_Y + 140})`}>
          {displayState.stash.length === 0 ? (
            <>
              <rect
                x={-68}
                y={0}
                width={136}
                height={66}
                rx={12}
                fill="rgba(255,255,255,0.65)"
                stroke="#b79df5"
                strokeWidth={1.6}
                strokeDasharray="6 5"
              />
              <text
                x={0}
                y={28}
                textAnchor="middle"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={12}
                fontWeight={700}
                fill="#6d47d9"
              >
                Empty shelf
              </text>
              <text
                x={0}
                y={48}
                textAnchor="middle"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={10}
                fill="#8468cc"
              >
                0 stashes
              </text>
            </>
          ) : (
            displayState.stash.slice(0, 3).map((entry, idx) => (
              <g key={entry.id} transform={`translate(-76, ${idx * 56 - 48})`}>
                <rect
                  width={152}
                  height={48}
                  rx={10}
                  fill="#ffffff"
                  stroke="#8b5cf6"
                  strokeWidth={1.8}
                />
                <text
                  x={12}
                  y={20}
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="#5b33b8"
                >
                  stash@&#123;{idx}&#125;
                </text>
                <text
                  x={12}
                  y={36}
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={10}
                  fill="#6d47d9"
                >
                  {entry.message.length > 20 ? `${entry.message.slice(0, 19)}…` : entry.message}
                </text>
              </g>
            ))
          )}
        </g>

        {/* Zone 5: Remote */}
        {remoteCommit && (
          <g transform={`translate(${remoteZone.x + ZONE_W / 2}, ${ZONE_Y + 148})`}>
            <rect x={-58} y={-58} width={116} height={24} rx={12} fill="#c23b4f" />
            <text
              x={0}
              y={-42}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={10.5}
              fontWeight={700}
              fill="#ffffff"
            >
              origin/{remoteBranches[0] ?? 'main'}
            </text>
            <line x1={0} y1={-34} x2={0} y2={-18} stroke="#182230" strokeWidth={2} />
            <circle
              cx={0}
              cy={0}
              r={18}
              fill={remoteCommit.authorColor ?? '#e05b6c'}
              stroke="#182230"
              strokeWidth={2.5}
            />
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fontFamily="'Recursive Variable', ui-monospace, monospace"
              fontSize={8.5}
              fontWeight={700}
              fill="#ffffff"
            >
              {remoteCommit.id.slice(0, 5)}
            </text>
            {remoteCommit.authorAvatar && (
              <g transform="translate(16, -14)">
                <circle cx={0} cy={0} r={9} fill="#ffffff" stroke="#182230" strokeWidth={1.5} />
                <text x={0} y={3.5} textAnchor="middle" fontSize={10}>
                  {remoteCommit.authorAvatar}
                </text>
              </g>
            )}
            <text
              x={0}
              y={34}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={11}
              fontWeight={700}
              fill="#8f2435"
            >
              {remoteCommit.message.length > 20
                ? `${remoteCommit.message.slice(0, 19)}…`
                : remoteCommit.message}
            </text>
            <text
              x={0}
              y={50}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={9.5}
              fontWeight={600}
              fill={remoteCommit.authorColor ?? '#a85160'}
            >
              by {remoteCommit.author}
            </text>
            <text
              x={0}
              y={65}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={9.5}
              fill="#a85160"
            >
              {remoteBranches.length} branch{remoteBranches.length === 1 ? '' : 'es'}
            </text>

            {latestPr && (
              <g transform="translate(-76, 82)">
                <rect
                  width={152}
                  height={44}
                  rx={10}
                  fill="#ffffff"
                  stroke={latestPr.status === 'merged' ? '#8b5cf6' : '#2ca26c'}
                  strokeWidth={1.6}
                />
                <text
                  x={10}
                  y={18}
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                  fontSize={10}
                  fontWeight={700}
                  fill="#182230"
                >
                  PR #{latestPr.id} · {latestPr.status}
                </text>
                <text
                  x={10}
                  y={34}
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={9.5}
                  fill="#526071"
                >
                  {latestPr.title.length > 20 ? `${latestPr.title.slice(0, 19)}…` : latestPr.title}
                </text>
              </g>
            )}
          </g>
        )}

        {/* Flying arc guides + copied file cards (git add) */}
        {animation &&
          copiedEvents.map((event, i) => {
            const fromIdx = workingFiles.indexOf(event.file);
            const toIdx = allStagingOrder.indexOf(event.file);
            const startX = workingZone.x + CARD_OFFSET_X;
            const startY = getFileSlotY(fromIdx >= 0 ? fromIdx : 0);
            const endX = stagingZone.x + CARD_OFFSET_X;
            const endY = getFileSlotY(toIdx >= 0 ? toIdx : 0);
            const peakY = Math.min(startY, endY) - 62;
            const midX = (startX + endX) / 2;

            if (arrivedFiles.includes(event.file)) {
              return null;
            }

            return (
              <g key={`fly-${animation.id}-${event.file}`}>
                <motion.path
                  d={`M ${startX + CARD_W / 2} ${startY + CARD_H / 2} Q ${midX + CARD_W / 2} ${peakY} ${endX + CARD_W / 2} ${endY + CARD_H / 2}`}
                  fill="none"
                  stroke="#1f8a5b"
                  strokeWidth={2.4}
                  strokeDasharray="6 5"
                  markerEnd="url(#copy-arrow)"
                  initial={{ pathLength: 0, opacity: 0.2 }}
                  animate={{ pathLength: 1, opacity: 0.85 }}
                  transition={{
                    duration,
                    delay: i * stagger,
                    ease: 'easeInOut',
                  }}
                />
                <motion.g
                  filter="url(#flying-shadow)"
                  initial={{ x: startX, y: startY, scale: 1, opacity: 0.98 }}
                  animate={{
                    x: [startX, midX, endX],
                    y: [startY, peakY, endY],
                    scale: [1, 1.06, 1],
                    rotate: [0, -2.5, 0],
                  }}
                  transition={{
                    duration,
                    delay: i * stagger,
                    ease: [0.22, 1, 0.36, 1],
                    times: [0, 0.5, 1],
                  }}
                >
                  <FileCardSvg
                    x={0}
                    y={0}
                    name={event.file}
                    badgeText="Copying snapshot…"
                    badgeBg="#e1f7eb"
                    badgeFg="#156c44"
                    stroke="#1f8a5b"
                    highlight="copy"
                  />
                </motion.g>
              </g>
            );
          })}

        {/* Swarm-built event animations (strictly driven by animation.events) */}
        {animation && (
          <Suspense fallback={null}>
            <BasicsAnimations
              animationId={animation.id}
              events={animation.events}
              fromState={animation.fromState}
              toState={animation.toState}
              slowMo={slowMo}
            />
            <BranchingAnimations
              animationId={animation.id}
              events={animation.events}
              fromState={animation.fromState}
              toState={animation.toState}
              slowMo={slowMo}
            />
            <UndoStashAnimations
              animationId={animation.id}
              events={animation.events}
              fromState={animation.fromState}
              toState={animation.toState}
              slowMo={slowMo}
            />
            <RemoteGithubAnimations
              animationId={animation.id}
              events={animation.events}
              fromState={animation.fromState}
              toState={animation.toState}
              slowMo={slowMo}
            />
          </Suspense>
        )}

        {/* Top bridge callout for git add */}
        {animation && copiedEvents.length > 0 && (
          <motion.g
            key={`label-${animation.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
          >
            <rect x={144} y={10} width={196} height={26} rx={13} fill="#1f8a5b" />
            <text
              x={242}
              y={27}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={11.5}
              fontWeight={700}
              fill="#ffffff"
            >
              {slowMo ? 'Slow-mo copy → Staging' : 'Copying snapshot → Staging'}
            </text>
          </motion.g>
        )}
      </svg>
    </div>
  );
}
