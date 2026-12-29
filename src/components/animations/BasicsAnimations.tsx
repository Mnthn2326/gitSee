import { motion } from 'motion/react';
import type { EngineEvent } from '../../engine/types';
import {
  ZONE_H,
  ZONE_W,
  ZONE_Y,
  getZoneById,
  getZoneCenterX,
} from '../boardLayout';
import type { EventAnimationProps } from './types';

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export function BasicsAnimations({
  animationId,
  events,
  slowMo,
}: EventAnimationProps) {
  const scannedEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'ZONE_SCANNED' }> => e.type === 'ZONE_SCANNED',
  );
  const configEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'CONFIG_UPDATED' }> => e.type === 'CONFIG_UPDATED',
  );
  const commitEvents = events.filter(
    (e): e is Extract<EngineEvent, { type: 'COMMIT_CREATED' }> => e.type === 'COMMIT_CREATED',
  );

  if (scannedEvents.length === 0 && configEvents.length === 0 && commitEvents.length === 0) {
    return null;
  }

  const speed = slowMo ? 2.4 : 1;
  const localZone = getZoneById('local');
  const stagingCenterX = getZoneCenterX('staging');
  const localCenterX = getZoneCenterX('local');

  return (
    <g key={`basics-anim-${animationId}`}>
      <defs>
        <linearGradient id={`basics-scan-grad-${animationId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity={0} />
          <stop offset="50%" stopColor="#3b82f6" stopOpacity={0.28} />
          <stop offset="100%" stopColor="#2563eb" stopOpacity={0.05} />
        </linearGradient>
        <filter id={`basics-glow-${animationId}`} x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx={0} dy={6} stdDeviation={6} floodColor="#1d4ed8" floodOpacity={0.32} />
        </filter>
      </defs>

      {/* ZONE_SCANNED: glowing scanner sweep across specified zones */}
      {scannedEvents.map((event, eventIdx) => {
        const label =
          event.command === 'diff'
            ? 'Scanning diff (WF vs ST)'
            : event.command === 'status'
              ? 'Scanning status'
              : event.command === 'log'
                ? 'Reading commit log'
                : 'Initializing .git';

        const pillX =
          event.zones.length > 0
            ? (getZoneById(event.zones[0]).x +
                getZoneById(event.zones[event.zones.length - 1]).x +
                ZONE_W) /
              2
            : localCenterX;

        const pillWidth = Math.max(150, label.length * 6.8 + 26);

        return (
          <g key={`scan-${animationId}-${eventIdx}`}>
            {event.zones.map((zoneId, zIdx) => {
              const zone = getZoneById(zoneId);
              const scanDelay = zIdx * 0.14 * speed;
              const scanDuration = 0.72 * speed;
              const sweepH = 44;

              return (
                <g key={`scan-zone-${zoneId}`}>
                  <motion.rect
                    x={zone.x + 1}
                    y={ZONE_Y + 1}
                    width={ZONE_W - 2}
                    height={ZONE_H - 2}
                    rx={16}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={3}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 0.9, 0.4, 0] }}
                    transition={{
                      duration: scanDuration + 0.25 * speed,
                      delay: scanDelay,
                      ease: 'easeInOut',
                    }}
                  />
                  <motion.g
                    initial={{ y: ZONE_Y + 4, opacity: 0 }}
                    animate={{
                      y: [ZONE_Y + 4, ZONE_Y + ZONE_H - sweepH - 6],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{
                      duration: scanDuration,
                      delay: scanDelay,
                      ease: 'easeInOut',
                      times: [0, 0.15, 0.85, 1],
                    }}
                  >
                    <rect
                      x={zone.x + 6}
                      y={0}
                      width={ZONE_W - 12}
                      height={sweepH}
                      rx={8}
                      fill={`url(#basics-scan-grad-${animationId})`}
                    />
                    <line
                      x1={zone.x + 8}
                      y1={sweepH / 2}
                      x2={zone.x + ZONE_W - 8}
                      y2={sweepH / 2}
                      stroke="#2563eb"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                    />
                  </motion.g>
                </g>
              );
            })}

            <motion.g
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -4] }}
              transition={{
                duration: 1.1 * speed,
                ease: 'easeOut',
                times: [0, 0.18, 0.82, 1],
              }}
            >
              <rect
                x={pillX - pillWidth / 2}
                y={10}
                width={pillWidth}
                height={26}
                rx={13}
                fill="#1d4ed8"
              />
              <text
                x={pillX}
                y={27}
                textAnchor="middle"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={11.5}
                fontWeight={700}
                fill="#ffffff"
              >
                {label}
              </text>
            </motion.g>
          </g>
        );
      })}

      {/* CONFIG_UPDATED: ID badge sliding/popping onto Local Repo */}
      {configEvents.map((event, idx) => {
        const displayValue = truncate(`${event.key} = ${event.value}`, 28);
        const badgeW = Math.min(ZONE_W - 16, Math.max(152, displayValue.length * 6.1 + 26));
        const targetX = localZone.x + (ZONE_W - badgeW) / 2;
        const targetY = ZONE_Y + 66 + idx * 54;

        return (
          <motion.g
            key={`config-${animationId}-${idx}`}
            filter={`url(#basics-glow-${animationId})`}
            initial={{ x: targetX, y: targetY - 26, scale: 0.72, opacity: 0 }}
            animate={{
              x: targetX,
              y: [targetY - 26, targetY + 3, targetY],
              scale: [0.72, 1.06, 1],
              opacity: [0, 1, 1],
            }}
            transition={{
              duration: 0.75 * speed,
              delay: idx * 0.12 * speed,
              ease: [0.22, 1, 0.36, 1],
              times: [0, 0.65, 1],
            }}
          >
            <rect
              width={badgeW}
              height={46}
              rx={11}
              fill="#ffffff"
              stroke="#2563eb"
              strokeWidth={2}
            />
            <rect x={0} y={0} width={badgeW} height={18} rx={10} fill="#dbeafe" />
            <rect x={0} y={10} width={badgeW} height={8} fill="#dbeafe" />
            <text
              x={10}
              y={13}
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={9.5}
              fontWeight={800}
              fill="#1d4ed8"
            >
              AUTHOR CONFIG SAVED
            </text>
            <text
              x={badgeW / 2}
              y={35}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={9.8}
              fontWeight={700}
              fill="#182230"
            >
              {displayValue}
            </text>
          </motion.g>
        );
      })}

      {/* COMMIT_CREATED: glowing commit capsule arcing from Staging Area to Local Repo */}
      {commitEvents.map((event, idx) => {
        const startX = stagingCenterX;
        const endX = localCenterX;
        const startY = ZONE_Y + 150;
        const endY = ZONE_Y + 165;
        const midX = (startX + endX) / 2;
        const peakY = ZONE_Y + 46;
        const shortSha = event.commitId.slice(0, 7);
        const msgLabel = truncate(event.message, 22);
        const pillW = Math.max(122, msgLabel.length * 6.2 + 22);
        const duration = 0.85 * speed;

        return (
          <g key={`commit-${animationId}-${event.commitId}-${idx}`}>
            {/* Glowing arc path */}
            <motion.path
              d={`M ${startX} ${startY} Q ${midX} ${peakY} ${endX} ${endY}`}
              fill="none"
              stroke="#2563eb"
              strokeWidth={2.8}
              strokeDasharray="6 5"
              initial={{ pathLength: 0, opacity: 0.25 }}
              animate={{ pathLength: 1, opacity: [0.3, 0.95, 0.4] }}
              transition={{
                duration,
                delay: idx * 0.18 * speed,
                ease: 'easeInOut',
              }}
            />

            {/* Top status callout */}
            <motion.g
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: [0, 1, 1, 0], y: [6, 0, 0, -4] }}
              transition={{
                duration: duration + 0.45 * speed,
                ease: 'easeOut',
                times: [0, 0.18, 0.82, 1],
              }}
            >
              <rect
                x={midX - 102}
                y={10}
                width={204}
                height={26}
                rx={13}
                fill="#1d4ed8"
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
                {slowMo ? 'Slow-mo commit → Local Repo' : 'Saving commit → Local Repo'}
              </text>
            </motion.g>

            {/* Glowing flying commit capsule */}
            <motion.g
              filter={`url(#basics-glow-${animationId})`}
              initial={{ x: startX, y: startY, scale: 0.9, opacity: 0.95 }}
              animate={{
                x: [startX, midX, endX],
                y: [startY, peakY, endY],
                scale: [0.9, 1.12, 1],
                opacity: [0.95, 1, 1],
              }}
              transition={{
                duration,
                delay: idx * 0.18 * speed,
                ease: [0.22, 1, 0.36, 1],
                times: [0, 0.5, 1],
              }}
            >
              {/* Outer glow halo */}
              <circle cx={0} cy={0} r={28} fill="#60a5fa" opacity={0.28} />
              {/* Commit capsule circle */}
              <circle cx={0} cy={0} r={21} fill="#2563eb" stroke="#1e40af" strokeWidth={2.5} />
              <text
                x={0}
                y={4}
                textAnchor="middle"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={9}
                fontWeight={700}
                fill="#ffffff"
              >
                {shortSha}
              </text>

              {/* Message pill below capsule */}
              <rect
                x={-pillW / 2}
                y={27}
                width={pillW}
                height={20}
                rx={10}
                fill="#eff6ff"
                stroke="#2563eb"
                strokeWidth={1.4}
              />
              <text
                x={0}
                y={40.5}
                textAnchor="middle"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={10}
                fontWeight={700}
                fill="#1e3a8a"
              >
                {msgLabel}
              </text>
            </motion.g>
          </g>
        );
      })}
    </g>
  );
}
