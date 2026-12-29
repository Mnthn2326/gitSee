import { motion } from 'motion/react';
import { ZONE_H, ZONE_W, ZONE_Y, getZoneById, getZoneCenterX } from '../boardLayout';
import type { EventAnimationProps } from './types';

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function RemoteGithubAnimations({
  animationId,
  events,
  fromState,
  toState,
  slowMo,
}: EventAnimationProps) {
  const speed = slowMo ? 2.1 : 1;
  const localZone = getZoneById('local');
  const remoteZone = getZoneById('remote');
  const localCenterX = getZoneCenterX('local');
  const remoteCenterX = getZoneCenterX('remote');

  const remoteAddedEvents = events.filter((e) => e.type === 'REMOTE_ADDED');
  const syncEvents = events.filter((e) => e.type === 'COMMITS_SYNCED');
  const prEvents = events.filter((e) => e.type === 'PR_UPDATED');

  if (remoteAddedEvents.length === 0 && syncEvents.length === 0 && prEvents.length === 0) {
    return null;
  }

  // Arc coordinates spanning between Local Repo and Remote cleanly above Stash
  const arcStartX = localCenterX;
  const arcEndX = remoteCenterX;
  const arcMidX = (arcStartX + arcEndX) / 2;
  const arcBaseY = ZONE_Y + 28;
  const arcPeakY = ZONE_Y - 26;

  return (
    <g>
      {/* REMOTE_ADDED: dotted plug connector locking Local Repo ↔ Remote */}
      {remoteAddedEvents.map((event, i) => {
        const plugX = remoteZone.x - 14;
        const startX = localZone.x + ZONE_W - 6;
        const y = ZONE_Y + 18;
        const duration = 0.75 * speed;

        return (
          <g key={`remote-add-${animationId}-${i}`}>
            <motion.path
              d={`M ${startX} ${y} Q ${arcMidX} ${arcPeakY - 12} ${plugX} ${y}`}
              fill="none"
              stroke="#dc5b6c"
              strokeWidth={2.5}
              strokeDasharray="6 5"
              initial={{ pathLength: 0, opacity: 0.25 }}
              animate={{ pathLength: 1, opacity: 0.95 }}
              transition={{ duration, ease: 'easeOut' }}
            />
            {/* Plug lock icon sliding into Remote edge */}
            <motion.g
              initial={{ x: startX, y, scale: 0.85, opacity: 0 }}
              animate={{
                x: [startX, arcMidX, plugX],
                y: [y, arcPeakY - 8, y],
                scale: [0.85, 1.12, 1],
                opacity: [0, 1, 1],
              }}
              transition={{ duration, ease: [0.22, 1, 0.36, 1], times: [0, 0.55, 1] }}
            >
              <rect x={-12} y={-9} width={24} height={18} rx={5} fill="#dc5b6c" stroke="#ffffff" strokeWidth={2} />
              <line x1={-5} y1={-4} x2={-5} y2={4} stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
              <line x1={5} y1={-4} x2={5} y2={4} stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
            </motion.g>
            {/* Remote name badge */}
            <motion.g
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: duration * 0.55, duration: 0.3 * speed }}
            >
              <rect x={arcMidX - 66} y={ZONE_Y - 38} width={132} height={24} rx={12} fill="#dc5b6c" />
              <text
                x={arcMidX}
                y={ZONE_Y - 22}
                textAnchor="middle"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
                fontSize={10.5}
                fontWeight={700}
                fill="#ffffff"
              >
                {`+ remote: ${truncate(event.name, 10)}`}
              </text>
            </motion.g>
          </g>
        );
      })}

      {/* COMMITS_SYNCED: capsules arcing Remote ↔ Local Repo, or bouncing back on reject */}
      {syncEvents.map((event, i) => {
        const isIncoming = event.direction === 'fetch' || event.direction === 'clone';
        const isRejected = Boolean(event.rejected);
        const startX = isIncoming ? arcEndX : arcStartX;
        const endX = isIncoming ? arcStartX : arcEndX;
        const strokeColor = isRejected ? '#e11d48' : isIncoming ? '#3b82f6' : '#dc5b6c';
        const badgeBg = isRejected ? '#be123c' : isIncoming ? '#1d4ed8' : '#a32a3c';
        const capsules = event.commitIds.length > 0 ? event.commitIds.slice(0, 4) : ['sync'];
        const duration = 0.85 * speed;
        const stagger = 0.14 * speed;

        const label = isRejected
          ? 'Pull first!'
          : event.direction === 'clone'
            ? `Cloning ${event.branch} → Local`
            : event.direction === 'fetch'
              ? `Fetching → origin/${event.branch}`
              : `Pushing → origin/${event.branch}`;

        const bounceX = arcMidX + 26;
        const bounceY = arcPeakY + 6;
        const fromTip = fromState.remote.branches[event.branch]?.slice(0, 5);
        const toTip = toState.remote.branches[event.branch]?.slice(0, 5);
        const tipNote = fromTip && toTip && fromTip !== toTip ? ` (${toTip})` : '';

        return (
          <g key={`sync-${animationId}-${i}`}>
            {/* Dashed flight rail */}
            <motion.path
              d={`M ${startX} ${arcBaseY} Q ${arcMidX} ${arcPeakY - 14} ${isRejected ? bounceX : endX} ${isRejected ? bounceY : arcBaseY}`}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2.5}
              strokeDasharray="6 5"
              initial={{ pathLength: 0, opacity: 0.25 }}
              animate={{ pathLength: 1, opacity: 0.9 }}
              transition={{ duration: duration * 0.85, ease: 'easeInOut' }}
            />

            {/* Top status callout pill */}
            <motion.g
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 * speed }}
            >
              {(() => {
                const fullLabel = `${label}${isRejected ? '' : tipNote}`;
                const calloutW = Math.max(208, fullLabel.length * 6.8 + 28);
                return (
                  <>
                    <rect
                      x={arcMidX - calloutW / 2}
                      y={ZONE_Y - 40}
                      width={calloutW}
                      height={24}
                      rx={12}
                      fill={badgeBg}
                    />
                    <text
                      x={arcMidX}
                      y={ZONE_Y - 24}
                      textAnchor="middle"
                      fontFamily="Inter, system-ui, sans-serif"
                      fontSize={11}
                      fontWeight={700}
                      fill="#ffffff"
                    >
                      {fullLabel}
                    </text>
                  </>
                );
              })()}
            </motion.g>

            {/* Rejection shield flash when push bounced */}
            {isRejected && (
              <motion.g
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: [0, 1, 1, 0], scale: [0.6, 1.15, 1, 0.9] }}
                transition={{ delay: duration * 0.4, duration: 0.7 * speed }}
              >
                <line
                  x1={bounceX + 10}
                  y1={bounceY - 22}
                  x2={bounceX + 10}
                  y2={bounceY + 22}
                  stroke="#e11d48"
                  strokeWidth={4}
                  strokeLinecap="round"
                />
                <rect x={bounceX - 36} y={bounceY + 26} width={92} height={22} rx={11} fill="#ffe4e6" stroke="#e11d48" strokeWidth={1.6} />
                <text
                  x={bounceX + 10}
                  y={bounceY + 41}
                  textAnchor="middle"
                  fontFamily="Inter, system-ui, sans-serif"
                  fontSize={10.5}
                  fontWeight={800}
                  fill="#9f1239"
                >
                  Pull first!
                </text>
              </motion.g>
            )}

            {/* Flying commit capsules */}
            {capsules.map((cid, cIdx) => (
              <motion.g
                key={`capsule-${animationId}-${cid}-${cIdx}`}
                initial={{ x: startX, y: arcBaseY, opacity: 0, scale: 0.85 }}
                animate={
                  isRejected
                    ? {
                        x: [startX, bounceX, startX + 24],
                        y: [arcBaseY, bounceY, arcBaseY + 12],
                        opacity: [0, 1, 0.95],
                        scale: [0.85, 1.08, 0.95],
                      }
                    : {
                        x: [startX, arcMidX, endX],
                        y: [arcBaseY, arcPeakY, arcBaseY],
                        opacity: [0, 1, 1],
                        scale: [0.85, 1.08, 0.96],
                      }
                }
                transition={{
                  duration,
                  delay: cIdx * stagger,
                  ease: [0.22, 1, 0.36, 1],
                  times: [0, 0.52, 1],
                }}
              >
                <rect
                  x={-28}
                  y={-12}
                  width={56}
                  height={24}
                  rx={12}
                  fill={isRejected ? '#e11d48' : strokeColor}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                  fontSize={9.5}
                  fontWeight={700}
                  fill="#ffffff"
                >
                  {cid === 'sync' ? 'sync' : cid.slice(0, 5)}
                </text>
              </motion.g>
            ))}
          </g>
        );
      })}

      {/* PR_UPDATED: crisp PR gate badge animating inside Remote */}
      {prEvents.map((event, i) => {
        const badgeW = 166;
        const badgeH = 58;
        const badgeX = remoteCenterX - badgeW / 2;
        const badgeY = ZONE_Y + ZONE_H - 96;

        let border = '#dc5b6c';
        let bg = '#ffffff';
        let pillBg = '#fdecef';
        let pillFg = '#a32a3c';
        let topLabel = `PR #${event.id}`;
        let subLabel = truncate(event.title ?? 'Pull Request', 22);

        if (event.action === 'repo-create') {
          border = '#2563eb';
          pillBg = '#dbeafe';
          pillFg = '#1d4ed8';
          topLabel = 'Repo Created';
          subLabel = truncate(event.title ?? toState.remote.url ?? 'GitHub repo', 22);
        } else if (event.action === 'open') {
          border = '#16a34a';
          pillBg = '#dcfce7';
          pillFg = '#166534';
          topLabel = `PR #${event.id} Open`;
        } else if (event.action === 'review') {
          if (event.verdict === 'approve') {
            border = '#16a34a';
            pillBg = '#dcfce7';
            pillFg = '#166534';
            topLabel = `PR #${event.id} Approved`;
          } else if (event.verdict === 'request-changes') {
            border = '#d97706';
            pillBg = '#fef3c7';
            pillFg = '#92400e';
            topLabel = `PR #${event.id} Changes`;
          } else {
            border = '#64748b';
            pillBg = '#f1f5f9';
            pillFg = '#334155';
            topLabel = `PR #${event.id} Commented`;
          }
        } else if (event.action === 'merge') {
          border = '#7c3aed';
          bg = '#f5f3ff';
          pillBg = '#ede9fe';
          pillFg = '#5b21b6';
          const strategyName =
            event.strategy === 'squash'
              ? 'Squash'
              : event.strategy === 'rebase'
                ? 'Rebase'
                : 'Merge commit';
          const targetBranch =
            toState.remote.prs?.find((pr) => pr.id === event.id)?.targetBranch ?? 'main';
          topLabel = `PR #${event.id} Merged`;
          subLabel = `${strategyName} → ${targetBranch}`;
        } else if (event.action === 'resolve-conflict') {
          border = '#059669';
          bg = '#ecfdf5';
          pillBg = '#d1fae5';
          pillFg = '#065f46';
          topLabel = `PR #${event.id} Clean`;
          subLabel = 'Conflict resolved';
        }

        return (
          <motion.g
            key={`pr-${animationId}-${i}`}
            initial={{ opacity: 0, y: 14, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45 * speed, ease: [0.22, 1, 0.36, 1] }}
          >
            <rect
              x={badgeX}
              y={badgeY}
              width={badgeW}
              height={badgeH}
              rx={12}
              fill={bg}
              stroke={border}
              strokeWidth={2.4}
            />
            <rect
              x={badgeX + 12}
              y={badgeY + 10}
              width={badgeW - 24}
              height={20}
              rx={10}
              fill={pillBg}
            />
            <text
              x={remoteCenterX}
              y={badgeY + 24}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize={10.5}
              fontWeight={800}
              fill={pillFg}
            >
              {topLabel}
            </text>
            <text
              x={remoteCenterX}
              y={badgeY + 46}
              textAnchor="middle"
              fontFamily="JetBrains Mono, ui-monospace, monospace"
              fontSize={9.5}
              fill="#334155"
            >
              {subLabel}
            </text>
          </motion.g>
        );
      })}
    </g>
  );
}
