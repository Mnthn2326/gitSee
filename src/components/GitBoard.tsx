import { motion } from 'motion/react';
import { getFileStatus, type EngineEvent, type FileStatus, type GitState } from '../engine';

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
}

const ZONE_W = 204;
const ZONE_H = 330;
const ZONE_Y = 48;
const ZONE_GAP = 22;
const START_X = 26;

const ZONES = [
  {
    id: 'working',
    title: 'Working Folder',
    subtitle: 'Files on disk',
    x: START_X,
    fill: '#fef8ec',
    stroke: '#e5aa3e',
    headerFill: '#f9e7be',
    text: '#8b5709',
  },
  {
    id: 'staging',
    title: 'Staging Area',
    subtitle: 'Next commit box',
    x: START_X + (ZONE_W + ZONE_GAP),
    fill: '#ebf9f1',
    stroke: '#2ca26c',
    headerFill: '#c9efd9',
    text: '#166543',
  },
  {
    id: 'local',
    title: 'Local Repo',
    subtitle: '.git history',
    x: START_X + (ZONE_W + ZONE_GAP) * 2,
    fill: '#edf4ff',
    stroke: '#3b82f6',
    headerFill: '#cfe2ff',
    text: '#1d4ed8',
  },
  {
    id: 'stash',
    title: 'Stash',
    subtitle: 'Temp shelf',
    x: START_X + (ZONE_W + ZONE_GAP) * 3,
    fill: '#f4efff',
    stroke: '#8b5cf6',
    headerFill: '#e1d4fc',
    text: '#5b33b8',
  },
  {
    id: 'remote',
    title: 'Remote',
    subtitle: 'origin (GitHub)',
    x: START_X + (ZONE_W + ZONE_GAP) * 4,
    fill: '#fff0f2',
    stroke: '#dc5b6c',
    headerFill: '#fad1d8',
    text: '#a32a3c',
  },
] as const;

const CARD_W = 176;
const CARD_H = 50;
const CARD_GAP = 10;
const CARDS_START_Y = ZONE_Y + 72;
const CARD_OFFSET_X = (ZONE_W - CARD_W) / 2;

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

function getFileSlotY(index: number): number {
  return CARDS_START_Y + index * (CARD_H + CARD_GAP);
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
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect
        width={CARD_W}
        height={CARD_H}
        rx={10}
        fill="#ffffff"
        stroke={highlight === 'copy' ? '#2ca26c' : highlight === 'ignored' ? '#dc5b6c' : stroke}
        strokeWidth={highlight ? 2.4 : 1.5}
        strokeDasharray={dashed ? '5 4' : undefined}
      />
      {/* File corner icon */}
      <g transform="translate(11, 13)">
        <path
          d="M0 2C0 0.9 0.9 0 2 0H11L16 5V21C16 22.1 15.1 23 14 23H2C0.9 23 0 22.1 0 21V2Z"
          fill={badgeBg}
          stroke={stroke}
          strokeWidth={1.2}
        />
        <path d="M11 0V5H16" fill="none" stroke={stroke} strokeWidth={1.2} />
      </g>
      <text
        x={35}
        y={24}
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize={12.5}
        fontWeight={700}
        fill="#182230"
      >
        {name}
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

export function GitBoard({ displayState, animation, slowMo, arrivedFiles }: GitBoardProps) {
  const workingStatusState = animation ? animation.fromState : displayState;
  const workingFiles = Object.keys(workingStatusState.working).sort();
  const baseStagingFiles = animation
    ? Object.keys(animation.fromState.staging).sort()
    : Object.keys(displayState.staging).sort();

  // Keep a deterministic order in Staging matching the active animation's target snapshot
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
  const localCommit = localCommitId ? displayState.commits[localCommitId] : null;
  const remoteCommitId = displayState.remote.branches.main;
  const remoteCommit = remoteCommitId ? displayState.remote.commits[remoteCommitId] : null;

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
              rx={16}
              fill={zone.fill}
              stroke={zone.stroke}
              strokeWidth={zone.id === 'working' || zone.id === 'staging' ? 2.2 : 1.5}
              opacity={zone.id === 'working' || zone.id === 'staging' ? 1 : 0.88}
            />
            <path
              d={`M ${zone.x} ${ZONE_Y + 16} Q ${zone.x} ${ZONE_Y} ${zone.x + 16} ${ZONE_Y} H ${zone.x + ZONE_W - 16} Q ${zone.x + ZONE_W} ${ZONE_Y} ${zone.x + ZONE_W} ${ZONE_Y + 16} V ${ZONE_Y + 56} H ${zone.x} Z`}
              fill={zone.headerFill}
            />
            <text
              x={zone.x + 14}
              y={ZONE_Y + 25}
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={13.5}
              fontWeight={800}
              fill={zone.text}
            >
              {idx + 1}. {zone.title}
            </text>
            <text
              x={zone.x + 14}
              y={ZONE_Y + 43}
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={10.5}
              fontWeight={600}
              fill={zone.text}
              opacity={0.82}
            >
              {zone.subtitle}
            </text>
          </g>
        ))}

        {/* Zone 1: Working Folder files */}
        {workingFiles.map((file, idx) => {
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
              style={{ transformOrigin: `${workingZone.x + ZONE_W / 2}px ${getFileSlotY(idx) + CARD_H / 2}px` }}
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
              />
            </motion.g>
          );
        })}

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
          allStagingOrder.map((file, idx) => {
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
        {localCommit && (
          <g transform={`translate(${localZone.x + ZONE_W / 2}, ${ZONE_Y + 165})`}>
            <rect x={-48} y={-58} width={96} height={24} rx={12} fill="#1d4ed8" />
            <text
              x={0}
              y={-42}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={11}
              fontWeight={700}
              fill="#ffffff"
            >
              HEAD → main
            </text>
            <line x1={0} y1={-34} x2={0} y2={-18} stroke="#1d4ed8" strokeWidth={2} />
            <circle cx={0} cy={0} r={18} fill="#3b82f6" stroke="#1d4ed8" strokeWidth={2.5} />
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={8.5}
              fontWeight={700}
              fill="#ffffff"
            >
              {localCommit.id.slice(0, 5)}
            </text>
            <text
              x={0}
              y={36}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={11.5}
              fontWeight={700}
              fill="#1e3a8a"
            >
              {localCommit.message}
            </text>
            <text
              x={0}
              y={54}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={10}
              fill="#4d6ea8"
            >
              README.md
            </text>
            <text
              x={0}
              y={104}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={10.5}
              fill="#5d78ad"
            >
              git add doesn&apos;t commit yet
            </text>
          </g>
        )}

        {/* Zone 4: Stash */}
        <g transform={`translate(${stashZone.x + ZONE_W / 2}, ${ZONE_Y + 175})`}>
          <rect
            x={-68}
            y={-32}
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
            y={-4}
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
            y={16}
            textAnchor="middle"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontSize={10}
            fill="#8468cc"
          >
            0 stashes
          </text>
        </g>

        {/* Zone 5: Remote */}
        {remoteCommit && (
          <g transform={`translate(${remoteZone.x + ZONE_W / 2}, ${ZONE_Y + 165})`}>
            <rect x={-52} y={-58} width={104} height={24} rx={12} fill="#c23b4f" />
            <text
              x={0}
              y={-42}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={11}
              fontWeight={700}
              fill="#ffffff"
            >
              origin/main
            </text>
            <line x1={0} y1={-34} x2={0} y2={-18} stroke="#c23b4f" strokeWidth={2} />
            <circle cx={0} cy={0} r={18} fill="#e05b6c" stroke="#b02f42" strokeWidth={2.5} />
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={8.5}
              fontWeight={700}
              fill="#ffffff"
            >
              {remoteCommit.id.slice(0, 5)}
            </text>
            <text
              x={0}
              y={36}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={11.5}
              fontWeight={700}
              fill="#8f2435"
            >
              {remoteCommit.message}
            </text>
            <text
              x={0}
              y={54}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={10}
              fill="#a85160"
            >
              README.md
            </text>
            <text
              x={0}
              y={104}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={10.5}
              fill="#a85160"
            >
              Unchanged by git add
            </text>
          </g>
        )}

        {/* Flying arc guides + copied file cards */}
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

            // Hide flying card once it has landed in Staging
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

        {/* Top bridge callout */}
        {animation && copiedEvents.length > 0 && (
          <motion.g
            key={`label-${animation.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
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
