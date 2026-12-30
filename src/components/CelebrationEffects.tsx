import { AnimatePresence, motion } from 'motion/react';
import type { RoomReaction } from '../engine/room';

const CONFETTI_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#e11d48', '#7c3aed', '#06b6d4'];

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2;
  const radius = 140 + (i % 4) * 55;
  return {
    id: i,
    dx: Math.cos(angle) * radius,
    dy: Math.sin(angle) * radius - 40,
    rotate: (i % 2 === 0 ? 1 : -1) * (180 + (i % 5) * 70),
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    size: i % 3 === 0 ? 11 : 8,
    delay: (i % 5) * 0.04,
  };
});

export function ConflictConfetti({ triggerKey }: { triggerKey: number }) {
  if (triggerKey <= 0) return null;

  return (
    <div className="confetti-layer" aria-hidden="true" key={triggerKey}>
      {CONFETTI_PIECES.map((piece) => (
        <motion.span
          key={piece.id}
          className="confetti-piece"
          style={{
            backgroundColor: piece.color,
            width: piece.size,
            height: piece.size * 0.65,
          }}
          initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
          animate={{
            x: piece.dx,
            y: piece.dy + 110,
            scale: [0.6, 1.2, 0.9],
            opacity: [1, 1, 0],
            rotate: piece.rotate,
          }}
          transition={{
            duration: 1.45,
            delay: piece.delay,
            ease: [0.22, 1, 0.36, 1],
          }}
        />
      ))}
      <motion.div
        className="confetti-banner"
        initial={{ scale: 0.6, opacity: 0, y: 12 }}
        animate={{ scale: [0.6, 1.08, 1], opacity: [0, 1, 1, 0], y: [12, 0, 0, -14] }}
        transition={{ duration: 1.9, times: [0, 0.16, 0.75, 1] }}
      >
        🎉 Conflict Resolved!
      </motion.div>
    </div>
  );
}

export function FloatingReactions({ reactions }: { reactions: RoomReaction[] }) {
  return (
    <div className="floating-reactions" aria-live="polite" aria-label="Emoji reactions">
      <AnimatePresence>
        {reactions.map((r, idx) => (
          <motion.div
            key={r.id}
            className="reaction-bubble"
            style={{ borderColor: r.color, right: 16 + (idx % 3) * 44 }}
            initial={{ opacity: 0, y: 14, scale: 0.5 }}
            animate={{ opacity: [0, 1, 1, 0], y: -110 - (idx % 2) * 26, scale: [0.5, 1.2, 1, 0.85] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.9, ease: 'easeOut' }}
          >
            <span className="reaction-emoji">{r.emoji}</span>
            <span className="reaction-who" style={{ color: r.color }}>
              {r.playerName}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
