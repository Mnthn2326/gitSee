import { useState } from 'react';
import type { GitState } from '../engine';
import type { QuestSnapshot } from '../engine/quests';
import { REACTION_EMOJIS, type RoomFeedEntry, type RoomState } from '../engine/room';

export type RightTabId = 'room' | 'quests' | 'github' | 'chat';

interface RightPanelProps {
  activeTab: RightTabId;
  onChangeTab: (tab: RightTabId) => void;
  room: RoomState | null;
  selfId: string;
  gitState: GitState;
  quest: QuestSnapshot;
  activityFeed: RoomFeedEntry[];
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onLeaveRoom: () => void;
  onChaosEdit: () => void;
  onReact: (emoji: string) => void;
  onRunCommand: (command: string) => void;
  onCollapse?: () => void;
  hideClose?: boolean;
}

const TABS: Array<{ id: RightTabId; label: string }> = [
  { id: 'room', label: 'Room' },
  { id: 'quests', label: 'Quests' },
  { id: 'github', label: 'GitHub' },
  { id: 'chat', label: 'Chat' },
];

export function RightPanel({
  activeTab,
  onChangeTab,
  room,
  selfId,
  gitState,
  quest,
  activityFeed,
  onJoinRoom,
  onLeaveRoom,
  onChaosEdit,
  onReact,
  onRunCommand,
  onCollapse,
  hideClose = false,
}: RightPanelProps) {
  const [roomInput, setRoomInput] = useState(room?.code ?? 'CREW42');
  const [nameInput, setNameInput] = useState('Asha');
  const [copied, setCopied] = useState(false);

  const players = room ? Object.values(room.players).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const remoteBranches = Object.keys(gitState.remote.branches).sort();
  const prs = gitState.remote.prs ?? [];

  function handleCopyInvite() {
    if (!room || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', room.code);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <aside className="panel right-panel" aria-label="Room, quests, GitHub, and chat panel">
      <div className="panel-header right-header">
        <div className="tab-row" role="tablist" aria-label="Right panel tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => onChangeTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {!hideClose && onCollapse && (
          <button
            type="button"
            className="btn-icon"
            onClick={onCollapse}
            aria-label="Collapse right panel"
            title="Collapse right panel"
          >
            »
          </button>
        )}
      </div>

      <div className="panel-body">
        {activeTab === 'room' && (
          <div className="panel-stack">
            {!room ? (
              <form
                className="stack-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!roomInput.trim() || !nameInput.trim()) return;
                  onJoinRoom(roomInput.trim().toUpperCase(), nameInput.trim());
                }}
              >
                <span className="section-label">Join or Create Room</span>
                <label className="stack-field">
                  <span>Room code</span>
                  <input
                    className="mini-input full-w"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    maxLength={12}
                    placeholder="CREW42"
                  />
                </label>
                <label className="stack-field">
                  <span>Your name</span>
                  <input
                    className="mini-input full-w"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={18}
                    placeholder="Asha"
                  />
                </label>
                <button type="submit" className="btn btn-primary full-w">
                  Join Room
                </button>
              </form>
            ) : (
              <>
                <div className="stack-card">
                  <div className="stack-row-between">
                    <span className="room-code-badge">Room {room.code}</span>
                    <span className="muted-sm">{players.length} online</span>
                  </div>
                  <div className="stack-btn-row">
                    <button type="button" className="btn btn-sm" onClick={handleCopyInvite}>
                      {copied ? 'Copied!' : 'Copy link'}
                    </button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={onLeaveRoom}>
                      Leave
                    </button>
                  </div>
                </div>

                <div className="stack-section">
                  <span className="section-label">Players</span>
                  <ul className="player-list-vertical" aria-label="Players in room">
                    {players.map((p) => (
                      <li
                        key={p.id}
                        className={`player-row-card ${p.id === selfId ? 'is-self' : ''}`}
                        style={{ borderColor: p.color }}
                      >
                        <span className="player-avatar-chip" style={{ backgroundColor: p.color }}>
                          {p.avatar ?? '👤'}
                        </span>
                        <div className="player-row-info">
                          <strong>{p.name}</strong>
                          <span className="muted-sm">
                            ⎇ {p.branch}
                            {p.editingFile ? ` · editing ${p.editingFile}` : ''}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            <div className="stack-section">
              <span className="section-label">Quick reactions</span>
              <div className="reaction-bar" role="group" aria-label="Send emoji reaction">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="btn-icon react-btn"
                    onClick={() => onReact(emoji)}
                    aria-label={`React with ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'quests' && (
          <div className="panel-stack">
            <div className="stack-card">
              <div className="stack-row-between">
                <strong>{quest.title}</strong>
                <span className="quest-badge">
                  {quest.completed ? 'Done!' : `${quest.completedCount}/${quest.totalCount}`}
                </span>
              </div>
              <ol className="quest-list-vertical">
                {quest.steps.map((step, idx) => (
                  <li key={step.id} className={`quest-row ${step.done ? 'is-done' : ''}`}>
                    <span className="quest-step-num">{step.done ? '✓' : idx + 1}</span>
                    <div>
                      <strong>{step.title}</strong>
                      <p className="muted-sm">{step.hint.replace(/`/g, '')}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <button
              type="button"
              className="btn btn-chaos full-w"
              onClick={onChaosEdit}
              title="Simulate a teammate pushing a competing edit to origin/main"
            >
              Chaos: Teammate edit
            </button>
          </div>
        )}

        {activeTab === 'github' && (
          <div className="panel-stack">
            <div className="stack-section">
              <span className="section-label">Remote branches (origin)</span>
              <ul className="gh-list">
                {remoteBranches.map((branch) => (
                  <li key={branch} className="gh-item">
                    <span className="gh-branch">origin/{branch}</span>
                    <code className="gh-sha">{gitState.remote.branches[branch]?.slice(0, 7)}</code>
                  </li>
                ))}
              </ul>
            </div>

            <div className="stack-section">
              <span className="section-label">Pull Requests ({prs.length})</span>
              {prs.length === 0 ? (
                <div className="stack-card">
                  <p className="muted-sm">
                    No PRs yet. Push a branch and run <code>gh pr create --title "My fix"</code>.
                  </p>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onRunCommand('gh pr create --title "Update page"')}
                  >
                    Try gh pr create
                  </button>
                </div>
              ) : (
                <ul className="gh-list">
                  {prs.map((pr) => (
                    <li key={pr.id} className="stack-card">
                      <div className="stack-row-between">
                        <strong>#{pr.id} {pr.title}</strong>
                        <span className="quest-badge">{pr.status}</span>
                      </div>
                      <span className="muted-sm">
                        {pr.sourceBranch} → {pr.targetBranch}
                      </span>
                      {pr.status !== 'merged' && (
                        <div className="stack-btn-row">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onRunCommand(`gh pr review ${pr.id} --approve`)}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => onRunCommand(`gh pr merge ${pr.id} --squash`)}
                          >
                            Squash merge
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'chat' && (
          <div className="panel-stack">
            <span className="section-label">Activity Feed ({activityFeed.length})</span>
            {activityFeed.length === 0 ? (
              <p className="muted-sm">Commands, conflicts, and crew updates appear here.</p>
            ) : (
              <ul className="feed-list-vertical" aria-label="Activity feed">
                {activityFeed.map((entry) => (
                  <li key={entry.id} className={`feed-item feed-${entry.kind}`}>
                    <span className="player-dot" style={{ backgroundColor: entry.color }} />
                    <div>
                      <p className="feed-summary">{entry.summary.replace(/`/g, '')}</p>
                      <code className="feed-cmd">{entry.command}</code>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
