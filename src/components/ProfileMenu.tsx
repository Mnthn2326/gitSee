import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AVATAR_CHOICES,
  PLAYER_COLOR_CHOICES,
  type FontChoice,
  type PlayerProgress,
  type ProfileSettings,
  type ReducedMotionChoice,
  type ThemeChoice,
} from '../engine/profile';

interface ProfileMenuProps {
  profile: ProfileSettings;
  progress: PlayerProgress;
  commandsLearned: string[];
  roomCode: string | null;
  onSaveIdentity: (name: string, email: string) => void;
  onUpdatePreferences: (patch: Partial<Omit<ProfileSettings, 'name' | 'email'>>) => void;
  onLeaveRoom: () => void;
}

const THEME_OPTIONS: Array<{ id: ThemeChoice; label: string }> = [
  { id: 'parchment', label: 'Parchment' },
  { id: 'mint', label: 'Mint' },
  { id: 'twilight', label: 'Twilight' },
];

const FONT_OPTIONS: Array<{ id: FontChoice; label: string }> = [
  { id: 'dyslexic', label: 'OpenDyslexic' },
  { id: 'sans', label: 'Sans' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'mono', label: 'Mono' },
];

const MOTION_OPTIONS: Array<{ id: ReducedMotionChoice; label: string }> = [
  { id: 'system', label: 'System' },
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
];

export function ProfileMenu({
  profile,
  progress,
  commandsLearned,
  roomCode,
  onSaveIdentity,
  onUpdatePreferences,
  onLeaveRoom,
}: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [emailDraft, setEmailDraft] = useState(profile.email);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setNameDraft(profile.name);
    setEmailDraft(profile.email);
  }, [profile.name, profile.email, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSaveIdentity(nameDraft, emailDraft);
  }

  const displayName = profile.name.trim() || 'Guest';
  const xpPercent = Math.min(100, Math.round((progress.xpIntoLevel / progress.xpForNextLevel) * 100));

  return (
    <div className="profile-menu-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="avatar-trigger"
        style={{ backgroundColor: profile.color }}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Open profile menu for ${displayName}`}
        title={`${displayName} · Level ${progress.level} (${progress.xp} XP)`}
      >
        <span className="avatar-emoji" aria-hidden="true">
          {profile.avatar}
        </span>
        {roomCode && <span className="avatar-room-dot" aria-hidden="true" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="profile-panel"
            role="dialog"
            aria-label="Player profile and preferences"
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <div className="profile-head">
              <div className="profile-avatar-lg" style={{ backgroundColor: profile.color }}>
                {profile.avatar}
              </div>
              <div className="profile-head-meta">
                <strong>{displayName}</strong>
                <span className="profile-sub">
                  Level {progress.level} · {progress.xp} XP
                  {roomCode ? ` · Room ${roomCode}` : ''}
                </span>
                <div className="xp-bar" aria-label={`XP progress ${xpPercent}%`}>
                  <div
                    className="xp-fill"
                    style={{ width: `${xpPercent}%`, backgroundColor: profile.color }}
                  />
                </div>
              </div>
              <button
                type="button"
                className="fx-act"
                onClick={() => setOpen(false)}
                aria-label="Close profile panel"
              >
                ✕
              </button>
            </div>

            <form className="profile-section" onSubmit={handleSave}>
              <span className="profile-label">Git Identity (runs git config)</span>
              <div className="profile-fields">
                <label className="profile-field">
                  <span>Name</span>
                  <input
                    className="mini-input profile-input"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={18}
                    placeholder="Your name"
                  />
                </label>
                <label className="profile-field">
                  <span>Fake email (private)</span>
                  <input
                    className="mini-input profile-input"
                    value={emailDraft}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    maxLength={80}
                    placeholder="learner@gitsee.local"
                  />
                </label>
              </div>
              <div className="profile-save-row">
                <span className="profile-privacy-note">
                  Never shown to other players.
                </span>
                <button type="submit" className="btn btn-sm btn-primary">
                  Save &amp; run git config
                </button>
              </div>
            </form>

            <div className="profile-section">
              <span className="profile-label">Avatar &amp; player colour</span>
              <div className="picker-row">
                {AVATAR_CHOICES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className={`emoji-opt ${profile.avatar === emoji ? 'is-selected' : ''}`}
                    onClick={() => onUpdatePreferences({ avatar: emoji })}
                    aria-label={`Choose avatar ${emoji}`}
                    aria-pressed={profile.avatar === emoji}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="picker-row">
                {PLAYER_COLOR_CHOICES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`color-opt ${profile.color === hex ? 'is-selected' : ''}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => onUpdatePreferences({ color: hex })}
                    aria-label={`Choose player colour ${hex}`}
                    aria-pressed={profile.color === hex}
                  />
                ))}
              </div>
            </div>

            <div className="profile-section">
              <span className="profile-label">
                Badges ({progress.badges.filter((b) => b.earned).length}/{progress.badges.length})
              </span>
              <div className="badge-grid">
                {progress.badges.map((badge) => (
                  <span
                    key={badge.id}
                    className={`badge-chip ${badge.earned ? 'is-earned' : ''}`}
                    title={badge.hint}
                  >
                    <span aria-hidden="true">{badge.icon}</span> {badge.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="profile-section">
              <span className="profile-label">
                Commands learned ({commandsLearned.length})
              </span>
              {commandsLearned.length === 0 ? (
                <span className="profile-sub">Run a command to start collecting!</span>
              ) : (
                <div className="cmd-pill-grid">
                  {commandsLearned.map((cmd) => (
                    <code key={cmd} className="cmd-learned-pill">
                      {cmd}
                    </code>
                  ))}
                </div>
              )}
            </div>

            <div className="profile-section">
              <span className="profile-label">Preferences</span>
              <div className="pref-row">
                <span>Font</span>
                <div className="seg-group">
                  {FONT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`seg-btn ${profile.font === opt.id ? 'is-active' : ''}`}
                      onClick={() => onUpdatePreferences({ font: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pref-row">
                <span>Theme</span>
                <div className="seg-group">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`seg-btn ${profile.theme === opt.id ? 'is-active' : ''}`}
                      onClick={() => onUpdatePreferences({ theme: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pref-row">
                <span>Sound</span>
                <button
                  type="button"
                  className={`seg-btn ${profile.sound ? 'is-active' : ''}`}
                  aria-pressed={profile.sound}
                  onClick={() => onUpdatePreferences({ sound: !profile.sound })}
                >
                  {profile.sound ? 'On' : 'Off'}
                </button>
              </div>
              <div className="pref-row">
                <span>Reduced motion</span>
                <div className="seg-group">
                  {MOTION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`seg-btn ${profile.reducedMotion === opt.id ? 'is-active' : ''}`}
                      onClick={() => onUpdatePreferences({ reducedMotion: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {roomCode && (
              <div className="profile-footer">
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    onLeaveRoom();
                    setOpen(false);
                  }}
                >
                  Leave room {roomCode}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
