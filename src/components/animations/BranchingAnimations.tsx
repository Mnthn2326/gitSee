import { motion } from 'motion/react';
import type { EngineEvent } from '../../engine/types';
import { ZONE_W, ZONE_Y, getZoneById, getZoneCenterX } from '../boardLayout';
import type { EventAnimationProps } from './types';

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300];
const BRANCH_COLORS = ['#0d9488', '#7c3aed', '#ea580c', '#2563eb', '#db2777'];

function pickBranchColor(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return BRANCH_COLORS[sum % BRANCH_COLORS.length];
}

function estimatePillWidth(label: string, minWidth = 76): number {
  return Math.max(minWidth, label.length * 6.8 + 26);
}

export function BranchingAnimations({
  animationId,
  events,
  fromState,
  toState,
  slowMo,
}: EventAnimationProps) {
  const localZone = getZoneById('local');
  const workingZone = getZoneById('working');
  const localCx = getZoneCenterX('local');
  const workingCx = getZoneCenterX('working');
  const commitY = ZONE_Y + 165;
  const scale = slowMo ? 2.6 : 1;

  const branchEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'BRANCH_CREATED' }> => e.type === 'BRANCH_CREATED',
  );
  const headMovedEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'HEAD_MOVED' }> => e.type === 'HEAD_MOVED',
  );
  const mergeCompletedEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'MERGE_COMPLETED' }> => e.type === 'MERGE_COMPLETED',
  );
  const mergeConflictEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'MERGE_CONFLICT' }> => e.type === 'MERGE_CONFLICT',
  );

  if (
    branchEvents.length === 0 &&
    headMovedEvents.length === 0 &&
    mergeCompletedEvents.length === 0 &&
    mergeConflictEvents.length === 0
  ) {
    return null;
  }

  return (
    <g className="branching-animations" pointerEvents="none">
      {/* BRANCH_CREATED: colored branch pill clipping onto Local Repo commit with spark */}
      {branchEvents.map((ev, idx) => {
        const pillColor = pickBranchColor(ev.name);
        const pillW = estimatePillWidth(ev.name, 78);
        const startX = localCx + 36;
        const startY = commitY - 122;
        const targetX = localCx;
        const targetY = commitY - 82 - idx * 28;
        const branchCountBefore = Object.keys(fromState.branches).length;
        const branchCountAfter = Object.keys(toState.branches).length;
        const delay = idx * 0.14 * scale;

        return (
          <g key={`branch-created-${animationId}-${ev.name}-${idx}`}>
            {/* Tiny burst sparks when the pill clips onto the commit */}
            <g transform={`translate(${localCx}, ${commitY})`}>
              {SPARK_ANGLES.map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const x1 = Math.cos(rad) * 20;
                const y1 = Math.sin(rad) * 20;
                const x2 = Math.cos(rad) * 34;
                const y2 = Math.sin(rad) * 34;
                return (
                  <motion.line
                    key={deg}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={pillColor}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    initial={{ opacity: 0, pathLength: 0 }}
                    animate={{ opacity: [0, 1, 0], pathLength: [0, 1, 1] }}
                    transition={{
                      duration: 0.55 * scale,
                      delay: delay + 0.24 * scale,
                      ease: 'easeOut',
                    }}
                  />
                );
              })}
              <motion.circle
                cx={0}
                cy={0}
                r={18}
                fill="none"
                stroke={pillColor}
                strokeWidth={2.5}
                initial={{ scale: 1, opacity: 0.85 }}
                animate={{ scale: 1.9, opacity: 0 }}
                transition={{
                  duration: 0.6 * scale,
                  delay: delay + 0.22 * scale,
                  ease: 'easeOut',
                }}
              />
            </g>

            {/* Connector snapping down to commit */}
            <motion.line
              x1={targetX}
              y1={targetY + 12}
              x2={localCx}
              y2={commitY - 18}
              stroke={pillColor}
              strokeWidth={2}
              strokeDasharray="3 3"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.9, 0.7] }}
              transition={{ duration: 0.4 * scale, delay: delay + 0.22 * scale }}
            />

            {/* Branch pill dropping in and clipping onto Local Repo commit */}
            <g transform={`translate(${targetX}, ${targetY})`}>
              <motion.g
                initial={{ x: startX - targetX, y: startY - targetY, opacity: 0 }}
                animate={{
                  x: [startX - targetX, 0, 0],
                  y: [startY - targetY, 4, 0],
                  opacity: [0, 1, 1],
                }}
                transition={{
                  duration: 0.62 * scale,
                  delay,
                  times: [0, 0.68, 1],
                  ease: 'easeOut',
                }}
              >
                <rect
                  x={-pillW / 2}
                  y={-12}
                  width={pillW}
                  height={24}
                  rx={12}
                  fill={pillColor}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="#ffffff"
                >
                  {ev.name}
                </text>
                <text
                  x={0}
                  y={-18}
                  textAnchor="middle"
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={9}
                  fontWeight={700}
                  fill={pillColor}
                >
                  {ev.commitId.slice(0, 5)} · {branchCountBefore}→{branchCountAfter}
                </text>
              </motion.g>
            </g>
          </g>
        );
      })}

      {/* HEAD_MOVED: HEAD pin hopping along an arc with branch transition label */}
      {headMovedEvents.map((ev, idx) => {
        const leftX = localZone.x + 48;
        const rightX = localZone.x + ZONE_W - 48;
        const pinY = commitY - 82;
        const arcPeakY = pinY - 38;
        const transitionLabel = `${ev.fromBranch} → ${ev.toBranch}`;
        const labelW = estimatePillWidth(transitionLabel, 112);
        const delay = (branchEvents.length > 0 ? 0.28 : 0) * scale + idx * 0.16 * scale;

        return (
          <g key={`head-moved-${animationId}-${ev.toBranch}-${idx}`}>
            {/* Dotted arc guide */}
            <motion.path
              d={`M ${leftX} ${pinY} Q ${localCx} ${arcPeakY - 12} ${rightX} ${pinY}`}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth={2}
              strokeDasharray="4 4"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: [0, 1, 1], opacity: [0, 0.75, 0.15] }}
              transition={{ duration: 0.72 * scale, delay, ease: 'easeInOut' }}
            />

            {/* Landing ring glow around destination commit */}
            <motion.circle
              cx={localCx}
              cy={commitY}
              r={20}
              fill="none"
              stroke="#2563eb"
              strokeWidth={3}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: [0.9, 1.55], opacity: [0, 0.75, 0] }}
              transition={{ duration: 0.55 * scale, delay: delay + 0.4 * scale }}
            />

            {/* Transition pill banner */}
            <motion.g
              transform={`translate(${localCx}, ${ZONE_Y + 74})`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: [0, 1, 1], y: [6, 0, 0] }}
              transition={{ duration: 0.45 * scale, delay }}
            >
              <rect
                x={-labelW / 2}
                y={-11}
                width={labelW}
                height={22}
                rx={11}
                fill="#dbeafe"
                stroke="#3b82f6"
                strokeWidth={1.5}
              />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={9.5}
                fontWeight={700}
                fill="#1d4ed8"
              >
                {transitionLabel}
              </text>
            </motion.g>

            {/* Hopping HEAD pin */}
            <motion.g
              initial={{ x: leftX, y: pinY, scale: 0.9, opacity: 0 }}
              animate={{
                x: [leftX, localCx, rightX, localCx],
                y: [pinY, arcPeakY, pinY, commitY - 46],
                scale: [0.9, 1.15, 1.05, 1],
                opacity: [0, 1, 1, 1],
              }}
              transition={{
                duration: 0.78 * scale,
                delay,
                times: [0, 0.35, 0.68, 1],
                ease: 'easeInOut',
              }}
            >
              <rect x={-32} y={-12} width={64} height={24} rx={12} fill="#1d4ed8" stroke="#ffffff" strokeWidth={2} />
              <text
                x={0}
                y={4}
                textAnchor="middle"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={10.5}
                fontWeight={800}
                fill="#ffffff"
              >
                HEAD
              </text>
            </motion.g>
          </g>
        );
      })}

      {/* MERGE_COMPLETED: converging rails + merge capsule (ff vs three-way) */}
      {mergeCompletedEvents.map((ev, idx) => {
        const isFf = ev.strategy === 'ff';
        const leftRailX = localCx - 54;
        const rightRailX = localCx + 54;
        const startRailY = commitY + 70;
        const mergeY = commitY;
        const accent = isFf ? '#059669' : '#2563eb';
        const badgeBg = isFf ? '#d1fae5' : '#dbeafe';
        const badgeText = isFf ? `FF · ${ev.commitId.slice(0, 5)}` : `3-way · ${ev.commitId.slice(0, 5)}`;
        const badgeW = estimatePillWidth(badgeText, 96);
        const delay = idx * 0.16 * scale;

        return (
          <g key={`merge-ok-${animationId}-${ev.commitId}-${idx}`}>
            {isFf ? (
              /* Fast-forward: single sleek track sliding pointer forward */
              <>
                <motion.line
                  x1={leftRailX}
                  y1={mergeY + 52}
                  x2={localCx}
                  y2={mergeY}
                  stroke={accent}
                  strokeWidth={4}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 1, 0.8] }}
                  transition={{ duration: 0.55 * scale, delay, ease: 'easeOut' }}
                />
                <motion.g
                  initial={{ x: leftRailX, y: mergeY + 52, opacity: 0, scale: 0.7 }}
                  animate={{ x: localCx, y: mergeY, opacity: [0, 1, 1], scale: [0.7, 1.15, 1] }}
                  transition={{ duration: 0.62 * scale, delay, ease: 'easeInOut' }}
                >
                  <circle cx={0} cy={0} r={20} fill={accent} stroke="#ffffff" strokeWidth={2.5} />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, ui-monospace, monospace"
                    fontSize={9.5}
                    fontWeight={800}
                    fill="#ffffff"
                  >
                    FF »
                  </text>
                </motion.g>
              </>
            ) : (
              /* 3-way merge: two colored rails converging into a 2-parent merge capsule */
              <>
                <motion.path
                  d={`M ${leftRailX} ${startRailY} Q ${leftRailX} ${mergeY + 20} ${localCx} ${mergeY}`}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 1, 0.85] }}
                  transition={{ duration: 0.58 * scale, delay, ease: 'easeOut' }}
                />
                <motion.path
                  d={`M ${rightRailX} ${startRailY} Q ${rightRailX} ${mergeY + 20} ${localCx} ${mergeY}`}
                  fill="none"
                  stroke="#7c3aed"
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: [0, 1, 0.85] }}
                  transition={{ duration: 0.58 * scale, delay: delay + 0.08 * scale, ease: 'easeOut' }}
                />
                <motion.circle
                  cx={leftRailX}
                  cy={startRailY}
                  r={7}
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.3 * scale, delay }}
                />
                <motion.circle
                  cx={rightRailX}
                  cy={startRailY}
                  r={7}
                  fill="#7c3aed"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.3 * scale, delay: delay + 0.08 * scale }}
                />
                <motion.g
                  transform={`translate(${localCx}, ${mergeY})`}
                  initial={{ scale: 0.3, opacity: 0 }}
                  animate={{ scale: [0.3, 1.2, 1], opacity: [0, 1, 1] }}
                  transition={{ duration: 0.45 * scale, delay: delay + 0.42 * scale, ease: 'easeOut' }}
                >
                  <circle cx={0} cy={0} r={21} fill="#2563eb" stroke="#ffffff" strokeWidth={2.5} />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, ui-monospace, monospace"
                    fontSize={8.5}
                    fontWeight={800}
                    fill="#ffffff"
                  >
                    {ev.commitId.slice(0, 5)}
                  </text>
                </motion.g>
              </>
            )}

            {/* Merge summary capsule */}
            <motion.g
              transform={`translate(${localCx}, ${ZONE_Y + 76})`}
              initial={{ opacity: 0, y: 8, scale: 0.85 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.42 * scale, delay: delay + 0.34 * scale }}
            >
              <rect
                x={-badgeW / 2}
                y={-12}
                width={badgeW}
                height={24}
                rx={12}
                fill={badgeBg}
                stroke={accent}
                strokeWidth={1.8}
              />
              <text
                x={0}
                y={4}
                textAnchor="middle"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={10}
                fontWeight={800}
                fill={accent}
              >
                {badgeText}
              </text>
            </motion.g>

            {/* Expanding arrival pulse */}
            <motion.circle
              cx={localCx}
              cy={mergeY}
              r={20}
              fill="none"
              stroke={accent}
              strokeWidth={2.4}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: [0.9, 1.8], opacity: [0, 0.8, 0] }}
              transition={{ duration: 0.55 * scale, delay: delay + 0.42 * scale }}
            />
          </g>
        );
      })}

      {/* MERGE_CONFLICT: warning sparks & pulsing pill between Working Folder and Local Repo */}
      {mergeConflictEvents.map((ev, idx) => {
        const midX = (workingCx + localCx) / 2;
        const midY = ZONE_Y + 122 + idx * 46;
        const filesLabel = ev.files.join(', ');
        const headerText = `! Merge conflict (${ev.source} → ${ev.target})`;
        const widest = headerText.length >= filesLabel.length ? headerText : filesLabel;
        const pillW = Math.min(360, estimatePillWidth(widest, 210));
        const delay = idx * 0.14 * scale;

        return (
          <g key={`merge-conflict-${animationId}-${idx}`}>
            {/* Pulsing tension line between Local Repo and Working Folder */}
            <motion.line
              x1={workingZone.x + ZONE_W - 6}
              y1={midY}
              x2={localZone.x + 6}
              y2={midY}
              stroke="#dc2626"
              strokeWidth={2.6}
              strokeDasharray="6 5"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.95, 0.35, 0.95] }}
              transition={{
                duration: 0.95 * scale,
                delay,
                repeat: 1,
                ease: 'easeInOut',
              }}
            />

            {/* Warning spark rays around the center pill */}
            <g transform={`translate(${midX}, ${midY})`}>
              {SPARK_ANGLES.map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const x1 = Math.cos(rad) * (pillW / 2 - 2);
                const y1 = Math.sin(rad) * 18;
                const x2 = Math.cos(rad) * (pillW / 2 + 16);
                const y2 = Math.sin(rad) * 32;
                return (
                  <motion.line
                    key={deg}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#f59e0b"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 1, 0, 1, 0] }}
                    transition={{ duration: 0.9 * scale, delay, ease: 'easeInOut' }}
                  />
                );
              })}

              {/* Conflict pulse halo */}
              <motion.rect
                x={-pillW / 2}
                y={-18}
                width={pillW}
                height={36}
                rx={18}
                fill="none"
                stroke="#ef4444"
                strokeWidth={2.6}
                initial={{ scale: 0.92, opacity: 0 }}
                animate={{ scale: [0.92, 1.12, 0.98], opacity: [0, 0.85, 0] }}
                transition={{ duration: 0.78 * scale, delay, repeat: 1 }}
              />

              {/* Pulsing conflict pill */}
              <motion.g
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{
                  scale: [0.7, 1.06, 0.98, 1.04, 1],
                  opacity: 1,
                }}
                transition={{ duration: 0.72 * scale, delay, ease: 'easeOut' }}
              >
                <rect
                  x={-pillW / 2}
                  y={-18}
                  width={pillW}
                  height={36}
                  rx={18}
                  fill="#fef2f2"
                  stroke="#dc2626"
                  strokeWidth={2.4}
                />
                <text
                  x={0}
                  y={-2}
                  textAnchor="middle"
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={10}
                  fontWeight={800}
                  fill="#b91c1c"
                >
                  {`! Merge conflict (${ev.source} → ${ev.target})`}
                </text>
                <text
                  x={0}
                  y={11}
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                  fontSize={9.5}
                  fontWeight={700}
                  fill="#7f1d1d"
                >
                  {filesLabel}
                </text>
              </motion.g>
            </g>
          </g>
        );
      })}
    </g>
  );
}
