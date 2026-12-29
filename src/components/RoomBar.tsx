import { useState } from 'react';
import type { QuestSnapshot } from '../engine/quests';
import type { RoomState } from '../engine/room';

interface RoomBarProps {
  room: RoomState | null;
  selfId: string;
  quest: QuestSnapshot;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onLeaveRoom: () => void;
  onChaosEdit: () => void;
  onOpenEditor: (file: string) => void;
  hasConflict: boolean;
}

export function RoomBar({
  room,
  selfId,
  quest,
  onJoinRoom,
  onLeaveRoom,
  onChaosEdit,
  onOpenEditor,
  hasConflict,
}: RoomBarProps) {
  const [roomInput, setRoomInput] = useState(room?.code ?? 'CREW42');
  const [nameInput, setNameInput] = useState('Asha');
  const [copied, setCopied] = useState(false);

  const players = room ? Object.values(room.players).sort((a, b) => a.name.localeCompare(b.name)) : [];

  function handleCopyInvite() {
    if (!room || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', room.code);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <section className="room-panel" aria-label="Multiplayer room and team quest">
      <div className="room-row">
        {!room ? (
          <form
            className="join-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!roomInput.trim() || !nameInput.trim()) return;
              onJoinRoom(roomInput.trim().toUpperCase(), nameInput.trim());
            }}
          >
            <span className="room-label">Crew Room</span>
            <input
              className="mini-input"
              aria-label="Room code"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
              placeholder="CREW42"
              maxLength={12}
            />
            <input
              className="mini-input"
              aria-label="Player name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Your name"
              maxLength={18}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Join Room
            </button>
          </form>
        ) : (
          <div className="active-room">
            <span className="room-code-badge" data-testid="room-code">
              Room {room.code}
            </span>
            <div className="avatar-list" aria-label="Players in room">
              {players.map((p) => (
                <span
                  key={p.id}
                  className={`player-pill ${p.id === selfId ? 'is-self' : ''}`}
                  style={{ borderColor: p.color }}
                  title={p.lastCommand ? `Last: ${p.lastCommand}` : 'Ready'}
                >
                  {p.avatar ? (
                    <span aria-hidden="true">{p.avatar}</span>
                  ) : (
                    <span className="player-dot" style={{ backgroundColor: p.color }} />
                  )}
                  {p.name}
                  <span className="player-branch">({p.branch})</span>
                </span>
              ))}
            </div>
            <div className="room-actions">
              <button type="button" className="btn btn-sm" onClick={handleCopyInvite}>
                {copied ? 'Copied!' : 'Copy link'}
              </button>
              <button type="button" className="btn btn-sm" onClick={onLeaveRoom}>
                Leave
              </button>
            </div>
          </div>
        )}

        <div className="quest-actions">
          <button
            type="button"
            className={`btn btn-sm ${hasConflict ? 'btn-danger' : ''}`}
            onClick={() => onOpenEditor('README.md')}
          >
            {hasConflict ? 'Resolve README.md conflict' : 'Edit README.md'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-chaos"
            onClick={onChaosEdit}
            title="Simulate a teammate pushing a competing edit to origin/main"
          >
            Chaos: Teammate edit
          </button>
        </div>
      </div>

      <div className="quest-strip" aria-label="Team Quest progress">
        <div className="quest-title-row">
          <span className="quest-badge">
            {quest.completed ? 'Quest Complete!' : `${quest.completedCount}/${quest.totalCount}`}
          </span>
          <strong>{quest.title}</strong>
        </div>
        <div className="quest-steps">
          {quest.steps.map((step, idx) => (
            <span
              key={step.id}
              className={`quest-step ${step.done ? 'is-done' : ''}`}
              title={step.hint}
            >
              <span className="quest-step-num">{step.done ? '✓' : idx + 1}</span>
              {step.title}
            </span>
          ))}
        </div>
      </div>

      {room && room.feed.length > 0 && (
        <div className="crew-feed" aria-label="Recent crew activity">
          {room.feed.slice(0, 4).map((entry) => (
            <span key={entry.id} className={`feed-pill feed-${entry.kind}`}>
              <span className="player-dot" style={{ backgroundColor: entry.color }} />
              {entry.summary}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
