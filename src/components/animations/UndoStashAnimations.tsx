import { motion } from 'motion/react';
import type { EngineEvent } from '../../engine/types';
import {
  CARD_H,
  CARD_OFFSET_X,
  CARD_W,
  ZONE_Y,
  getFileSlotY,
  getZoneById,
  getZoneCenterX,
} from '../boardLayout';
import type { EventAnimationProps } from './types';

function MiniCrateSvg({
  label,
  files,
  ghost = false,
}: {
  label: string;
  files: string[];
  ghost?: boolean;
}) {
  const preview = files.slice(0, 2);
  const extra = files.length - preview.length;

  return (
    <g>
      <rect
        x={-54}
        y={-30}
        width={108}
        height={60}
        rx={12}
        fill={ghost ? 'rgba(244,239,255,0.45)' : '#f4efff'}
        stroke="#8b5cf6"
        strokeWidth={ghost ? 1.8 : 2.2}
        strokeDasharray={ghost ? '6 4' : undefined}
      />
      <rect
        x={-54}
        y={-30}
        width={108}
        height={18}
        rx={8}
        fill={ghost ? 'rgba(225,212,252,0.65)' : '#8b5cf6'}
      />
      <rect
        x={-54}
        y={-18}
        width={108}
        height={6}
        fill={ghost ? 'rgba(225,212,252,0.65)' : '#8b5cf6'}
      />
      <text
        x={0}
        y={-17.5}
        textAnchor="middle"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize={9.5}
        fontWeight={700}
        fill={ghost ? '#6d47d9' : '#ffffff'}
      >
        {label}
      </text>
      {preview.map((file, idx) => (
        <g key={file} transform={`translate(-44, ${-5 + idx * 14})`}>
          <rect width={88} height={12} rx={4} fill="#ffffff" stroke="#c4b5fd" strokeWidth={1} />
          <text
            x={6}
            y={8.8}
            fontFamily="JetBrains Mono, ui-monospace, monospace"
            fontSize={8.2}
            fontWeight={600}
            fill="#4c1d95"
          >
            {file.length > 14 ? `${file.slice(0, 12)}…` : file}
          </text>
        </g>
      ))}
      {extra > 0 && (
        <text
          x={0}
          y={25}
          textAnchor="middle"
          fontFamily="Inter, system-ui, sans-serif"
          fontSize={8}
          fontWeight={700}
          fill="#6d47d9"
        >
          +{extra} more
        </text>
      )}
    </g>
  );
}

export function UndoStashAnimations({
  animationId,
  events,
  fromState,
  toState,
  slowMo,
}: EventAnimationProps) {
  const restoredEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'FILE_RESTORED' }> => e.type === 'FILE_RESTORED',
  );
  const stashPushedEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'STASH_PUSHED' }> => e.type === 'STASH_PUSHED',
  );
  const stashPoppedEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'STASH_POPPED' }> => e.type === 'STASH_POPPED',
  );
  const stashDroppedEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'STASH_DROPPED' }> => e.type === 'STASH_DROPPED',
  );

  if (
    restoredEvents.length === 0 &&
    stashPushedEvents.length === 0 &&
    stashPoppedEvents.length === 0 &&
    stashDroppedEvents.length === 0
  ) {
    return null;
  }

  const duration = slowMo ? 2.1 : 0.72;
  const stagger = slowMo ? 0.45 : 0.14;

  const workingZone = getZoneById('working');
  const stagingZone = getZoneById('staging');
  const localZone = getZoneById('local');
  const stashCenterX = getZoneCenterX('stash');
  const stashCenterY = ZONE_Y + 175;
  const workingCenterX = getZoneCenterX('working');
  const workingCenterY = ZONE_Y + 175;

  const workingOrder = Object.keys(fromState.working).sort();
  const stagingOrder = Array.from(
    new Set([...Object.keys(fromState.staging), ...Object.keys(toState.staging)]),
  ).sort();

  const restoreMarkerId = `undo-rewind-arrow-${animationId}`;
  const unstageMarkerId = `undo-unstage-arrow-${animationId}`;
  const stashMarkerId = `undo-stash-arrow-${animationId}`;
  const shadowId = `undo-shadow-${animationId}`;

  return (
    <g pointerEvents="none">
      <defs>
        <marker
          id={restoreMarkerId}
          viewBox="0 0 10 10"
          refX={7}
          refY={5}
          markerWidth={6}
          markerHeight={6}
          orient="auto-start-reverse"
        >
          <path d="M0 1L8 5L0 9Z" fill="#d97706" />
        </marker>
        <marker
          id={unstageMarkerId}
          viewBox="0 0 10 10"
          refX={7}
          refY={5}
          markerWidth={6}
          markerHeight={6}
          orient="auto-start-reverse"
        >
          <path d="M0 1L8 5L0 9Z" fill="#2563eb" />
        </marker>
        <marker
          id={stashMarkerId}
          viewBox="0 0 10 10"
          refX={7}
          refY={5}
          markerWidth={6}
          markerHeight={6}
          orient="auto-start-reverse"
        >
          <path d="M0 1L8 5L0 9Z" fill="#7c3aed" />
        </marker>
        <filter id={shadowId} x="-25%" y="-25%" width="150%" height="170%">
          <feDropShadow dx={0} dy={9} stdDeviation={6} floodColor="#182230" floodOpacity={0.22} />
        </filter>
      </defs>

      {/* FILE_RESTORED: rewind ripple + card sliding backward */}
      {restoredEvents.map((event, idx) => {
        const isUnstage = event.from === 'local' && event.to === 'staging';
        const fromZone = isUnstage ? localZone : stagingZone;
        const toZone = isUnstage ? stagingZone : workingZone;

        const targetIdx = isUnstage
          ? Math.max(0, stagingOrder.indexOf(event.file))
          : Math.max(0, workingOrder.indexOf(event.file));
        const sourceIdx = isUnstage
          ? 1
          : Math.max(0, stagingOrder.indexOf(event.file));

        const startX = fromZone.x + CARD_OFFSET_X;
        const startY = getFileSlotY(sourceIdx);
        const endX = toZone.x + CARD_OFFSET_X;
        const endY = getFileSlotY(targetIdx);
        const midX = (startX + endX) / 2;
        const peakY = Math.min(startY, endY) - 58;
        const accent = isUnstage ? '#2563eb' : '#d97706';
        const softBg = isUnstage ? '#dbeafe' : '#fef3c7';
        const darkFg = isUnstage ? '#1e40af' : '#92400e';

        return (
          <g key={`restore-${animationId}-${event.file}-${event.to}`}>
            {/* Dashed rewind arc */}
            <motion.path
              d={`M ${startX + CARD_W / 2} ${startY + CARD_H / 2} Q ${midX + CARD_W / 2} ${peakY} ${endX + CARD_W / 2} ${endY + CARD_H / 2}`}
              fill="none"
              stroke={accent}
              strokeWidth={2.4}
              strokeDasharray="6 5"
              markerEnd={`url(#${isUnstage ? unstageMarkerId : restoreMarkerId})`}
              initial={{ pathLength: 0, opacity: 0.25 }}
              animate={{ pathLength: 1, opacity: 0.85 }}
              transition={{ duration, delay: idx * stagger, ease: 'easeInOut' }}
            />

            {/* Rewind ripple at destination */}
            <motion.rect
              x={endX - 4}
              y={endY - 4}
              width={CARD_W + 8}
              height={CARD_H + 8}
              rx={14}
              fill="none"
              stroke={accent}
              strokeWidth={2.5}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: [0.92, 1.08, 1.16], opacity: [0, 0.7, 0] }}
              transition={{
                duration: slowMo ? 1.4 : 0.6,
                delay: idx * stagger + duration * 0.6,
                ease: 'easeOut',
              }}
              style={{ transformOrigin: `${endX + CARD_W / 2}px ${endY + CARD_H / 2}px` }}
            />

            {/* Sliding file snapshot card */}
            <motion.g
              filter={`url(#${shadowId})`}
              initial={{ x: startX, y: startY, opacity: 0.96, scale: 1 }}
              animate={{
                x: [startX, midX, endX],
                y: [startY, peakY, endY],
                scale: [1, 1.05, 0.98],
                rotate: [0, 2.5, 0],
                opacity: [0.98, 1, 0.15],
              }}
              transition={{
                duration,
                delay: idx * stagger,
                ease: [0.22, 1, 0.36, 1],
                times: [0, 0.5, 1],
              }}
            >
              <rect
                width={CARD_W}
                height={CARD_H}
                rx={10}
                fill="#ffffff"
                stroke={accent}
                strokeWidth={2.2}
              />
              <text
                x={14}
                y={23}
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={12}
                fontWeight={700}
                fill="#182230"
              >
                {event.file}
              </text>
              <rect x={14} y={29} width={118} height={14} rx={7} fill={softBg} />
              <text
                x={21}
                y={39.5}
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={9}
                fontWeight={700}
                fill={darkFg}
              >
                {isUnstage ? '↩ Unstaging to HEAD' : '↩ Restoring snapshot'}
              </text>
            </motion.g>
          </g>
        );
      })}

      {/* Top banner for FILE_RESTORED */}
      {restoredEvents.length > 0 && (
        <motion.g
          key={`restore-pill-${animationId}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
        >
          {(() => {
            const isUnstage = restoredEvents[0].from === 'local';
            const pillX = isUnstage ? stagingZone.x + 120 : workingZone.x + 120;
            const pillBg = isUnstage ? '#2563eb' : '#d97706';
            const pillText = isUnstage
              ? slowMo
                ? 'Slow-mo unstage (HEAD → Staging)'
                : 'HEAD → Staging (unstaged)'
              : slowMo
                ? 'Slow-mo restore → Working'
                : '↩ Restoring → Working';
            return (
              <>
                <rect x={pillX} y={10} width={218} height={26} rx={13} fill={pillBg} />
                <text
                  x={pillX + 109}
                  y={27}
                  textAnchor="middle"
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={11.5}
                  fontWeight={700}
                  fill="#ffffff"
                >
                  {pillText}
                </text>
              </>
            );
          })()}
        </motion.g>
      )}

      {/* STASH_PUSHED: violet crate bundling files into Stash */}
      {stashPushedEvents.map((event) => {
        const startX = (workingCenterX + getZoneCenterX('staging')) / 2;
        const startY = workingCenterY;
        const midX = (startX + stashCenterX) / 2;
        const peakY = 92;

        return (
          <g key={`stash-push-${animationId}-${event.stashId}`}>
            <motion.path
              d={`M ${startX} ${startY} Q ${midX} ${peakY} ${stashCenterX} ${stashCenterY}`}
              fill="none"
              stroke="#7c3aed"
              strokeWidth={2.6}
              strokeDasharray="7 5"
              markerEnd={`url(#${stashMarkerId})`}
              initial={{ pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: 0.85 }}
              transition={{ duration, ease: 'easeInOut' }}
            />
            <motion.g
              filter={`url(#${shadowId})`}
              initial={{ x: startX, y: startY, scale: 0.72, opacity: 0.9 }}
              animate={{
                x: [startX, midX, stashCenterX],
                y: [startY, peakY + 24, stashCenterY],
                scale: [0.75, 1.08, 0.96],
                rotate: [-4, 3, 0],
                opacity: [0.95, 1, 0.95],
              }}
              transition={{
                duration,
                ease: [0.22, 1, 0.36, 1],
                times: [0, 0.5, 1],
              }}
            >
              <MiniCrateSvg label={event.stashId} files={event.files} />
            </motion.g>

            {/* Callout pill */}
            <motion.g
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <rect
                x={midX - 108}
                y={10}
                width={216}
                height={26}
                rx={13}
                fill="#7c3aed"
              />
              <text
                x={midX}
                y={27}
                textAnchor="middle"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={11.5}
                fontWeight={700}
                fill="#ffffff"
              >
                {slowMo ? 'Slow-mo stash → Temp shelf' : 'Packing edits → Stash shelf'}
              </text>
            </motion.g>
          </g>
        );
      })}

      {/* STASH_POPPED: violet crate sliding out of Stash back to Working Folder */}
      {stashPoppedEvents.map((event) => {
        const midX = (stashCenterX + workingCenterX) / 2;
        const peakY = 92;

        return (
          <g key={`stash-pop-${animationId}-${event.stashId}`}>
            {/* Ghost copy left behind when keptInStash (git stash apply) */}
            {event.keptInStash && (
              <motion.g
                initial={{ x: stashCenterX, y: stashCenterY, opacity: 0.9, scale: 1 }}
                animate={{ opacity: [0.9, 0.55, 0.72], scale: [1, 0.97, 1] }}
                transition={{ duration, ease: 'easeInOut' }}
              >
                <MiniCrateSvg label={`${event.stashId} (kept)`} files={event.files} ghost />
              </motion.g>
            )}

            <motion.path
              d={`M ${stashCenterX} ${stashCenterY} Q ${midX} ${peakY} ${workingCenterX} ${workingCenterY}`}
              fill="none"
              stroke="#7c3aed"
              strokeWidth={2.6}
              strokeDasharray="7 5"
              markerEnd={`url(#${stashMarkerId})`}
              initial={{ pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: 0.85 }}
              transition={{ duration, ease: 'easeInOut' }}
            />

            <motion.g
              filter={`url(#${shadowId})`}
              initial={{ x: stashCenterX, y: stashCenterY, scale: 1, opacity: 1 }}
              animate={{
                x: [stashCenterX, midX, workingCenterX],
                y: [stashCenterY, peakY + 24, workingCenterY],
                scale: [0.96, 1.08, 0.8],
                rotate: [0, -3, 0],
                opacity: [1, 1, 0.2],
              }}
              transition={{
                duration,
                ease: [0.22, 1, 0.36, 1],
                times: [0, 0.5, 1],
              }}
            >
              <MiniCrateSvg label={event.stashId} files={event.files} />
            </motion.g>

            {/* Callout pill */}
            <motion.g
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <rect
                x={midX - 118}
                y={10}
                width={236}
                height={26}
                rx={13}
                fill="#7c3aed"
              />
              <text
                x={midX}
                y={27}
                textAnchor="middle"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={11.5}
                fontWeight={700}
                fill="#ffffff"
              >
                {event.keptInStash
                  ? 'Applying stash (copy kept)'
                  : 'Popping stash → Working Folder'}
              </text>
            </motion.g>
          </g>
        );
      })}

      {/* STASH_DROPPED: crate dissolving inside Stash */}
      {stashDroppedEvents.map((event) => {
        const entry = fromState.stash.find((s) => s.id === event.stashId);
        const files = entry
          ? Array.from(
              new Set([...Object.keys(entry.snapshot), ...Object.keys(entry.staged ?? {})]),
            )
          : [];

        return (
          <g key={`stash-drop-${animationId}-${event.stashId}`}>
            {/* Dissolving rings */}
            <motion.circle
              cx={stashCenterX}
              cy={stashCenterY}
              r={26}
              fill="none"
              stroke="#a78bfa"
              strokeWidth={2.5}
              initial={{ scale: 0.6, opacity: 0.85 }}
              animate={{ scale: 2.3, opacity: 0 }}
              transition={{ duration: slowMo ? 1.6 : 0.7, ease: 'easeOut' }}
              style={{ transformOrigin: `${stashCenterX}px ${stashCenterY}px` }}
            />
            <motion.g
              initial={{ x: stashCenterX, y: stashCenterY, scale: 1, opacity: 1, rotate: 0 }}
              animate={{
                scale: [1, 1.05, 0.35],
                opacity: [1, 0.8, 0],
                rotate: [0, -6, 10],
                y: [stashCenterY, stashCenterY - 8, stashCenterY + 14],
              }}
              transition={{ duration, ease: 'easeInOut', times: [0, 0.25, 1] }}
            >
              <MiniCrateSvg label={event.stashId} files={files} />
            </motion.g>

            {/* Callout pill */}
            <motion.g
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <rect
                x={stashCenterX - 92}
                y={10}
                width={184}
                height={26}
                rx={13}
                fill="#7c3aed"
              />
              <text
                x={stashCenterX}
                y={27}
                textAnchor="middle"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={11.5}
                fontWeight={700}
                fill="#ffffff"
              >
                {slowMo ? 'Slow-mo dropping stash' : 'Dropping stash crate'}
              </text>
            </motion.g>
          </g>
        );
      })}
    </g>
  );
}
