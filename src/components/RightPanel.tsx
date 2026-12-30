import { useEffect, useState } from 'react';
import type { GitState } from '../engine';
import { PLAYER_COLOR_CHOICES } from '../engine/profile';
import type { QuestSnapshot } from '../engine/quests';
import { REACTION_EMOJIS, type RoomFeedEntry, type RoomState } from '../engine/room';
import type { RoomInfoPayload } from '../multiplayer/protocol';
import type { ConnectionState } from '../multiplayer/transport';
import { copyTextSafe } from '../utils/browserSafe';

export type RightTabId = 'room' | 'quests' | 'github' | 'chat';

interface RightPanelProps {
  activeTab: RightTabId;
  onChangeTab: (tab: RightTabId) => void;
  room: RoomState | null;
  roomInfo: RoomInfoPayload | null;
  connectionState: ConnectionState;
  joined: boolean;
  selfId: string;
  initialName: string;
  initialColor: string;
  initialRoomCode?: string;
  gitState: GitState;
  quest: QuestSnapshot;
  activityFeed: RoomFeedEntry[];
  onJoinRoom: (roomCode: string, playerName: string, color: string) => void;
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
  roomInfo,
  connectionState,
  joined,
  selfId,
  initialName,
  initialColor,
  initialRoomCode = '',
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
  const [nameInput, setNameInput] = useState(initialName);
  const [colorInput, setColorInput] = useState(initialColor);
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomCode);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!joined && initialName) {
      setNameInput(initialName);
    }
  }, [initialName, joined]);

  useEffect(() => {
    if (!joined && initialColor) {
      setColorInput(initialColor);
    }
  }, [initialColor, joined]);

  useEffect(() => {
    if (!joined && initialRoomCode) {
      setRoomCodeInput(initialRoomCode);
    }
  }, [initialRoomCode, joined]);

  const players = room
    ? Object.values(room.players).sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const remoteBranches = Object.keys(gitState.remote.branches).sort();
  const prs = gitState.remote.prs ?? [];

  const activeRoomCode = room?.code ?? roomInfo?.roomCode ?? null;
  const shareUrl =
    roomInfo?.shareUrl ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const qrDataUrl = roomInfo?.qrDataUrl || '';

  async function handleCopyInvite() {
    if (!shareUrl) return;
    const ok = await copyTextSafe(shareUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  }

  const connectionLabel =
    connectionState === 'connected'
      ? 'Live'
      : connectionState === 'reconnecting'
        ? 'Reconnecting…'
        : connectionState === 'connecting'
          ? 'Connecting…'
          : 'Offline';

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
            {!joined ? (
              <form
                className="stack-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmedCode = roomCodeInput.trim().toUpperCase();
                  const trimmed = nameInput.trim();
                  if (!trimmedCode || !trimmed) return;
                  onJoinRoom(trimmedCode, trimmed, colorInput);
                }}
              >
                <div className="stack-row-between">
                  <span className="section-label">
                    {activeRoomCode ? `Join Room ${activeRoomCode}` : 'Join Room'}
                  </span>
                  <span className={`conn-pill conn-${connectionState}`}>{connectionLabel}</span>
                </div>

                <label className="stack-field">
                  <span>Room code</span>
                  <input
                    className="mini-input full-w"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    maxLength={12}
                    placeholder="Enter 6-character code"
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                </label>

                <label className="stack-field">
                  <span>Your name</span>
                  <input
                    className="mini-input full-w"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={18}
                    placeholder="Enter your name"
                    autoComplete="nickname"
                    required
                  />
                </label>

                <div className="stack-field">
                  <span>Pick your colour</span>
                  <div className="picker-row" role="radiogroup" aria-label="Player colour">
                    {PLAYER_COLOR_CHOICES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        role="radio"
                        aria-checked={colorInput === hex}
                        className={`color-opt ${colorInput === hex ? 'is-selected' : ''}`}
                        style={{ backgroundColor: hex }}
                        onClick={() => setColorInput(hex)}
                        aria-label={`Choose colour ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary full-w"
                  disabled={!roomCodeInput.trim() || !nameInput.trim()}
                >
                  Join Room
                </button>
              </form>
            ) : (
              <div className="stack-card">
                <div className="stack-row-between">
                  <span className="room-code-badge">
                    {activeRoomCode ? `Room ${activeRoomCode}` : 'Room'}
                  </span>
                  <span className={`conn-pill conn-${connectionState}`}>
                    {connectionLabel} · {players.length}
                  </span>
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
            )}

            {(shareUrl || qrDataUrl) && (
              <div className="stack-card room-share-card">
                <div className="stack-row-between">
                  <span className="section-label">Invite on LAN</span>
                  <button type="button" className="btn btn-sm" onClick={handleCopyInvite}>
                    {copied ? 'Copied!' : 'Copy URL'}
                  </button>
                </div>
                {shareUrl && (
                  <code className="room-lan-url" title={shareUrl}>
                    {shareUrl}
                  </code>
                )}
                {qrDataUrl && (
                  <div className="room-qr-wrap">
                    <img
                      src={qrDataUrl}
                      alt={`QR code to join GitSee room ${activeRoomCode ?? ''}`}
                      className="room-qr-img"
                    />
                    <span className="muted-sm">Scan on your phone or tablet</span>
                  </div>
                )}
              </div>
            )}

            <div className="stack-section">
              <span className="section-label">Players ({players.length})</span>
              {players.length === 0 ? (
                <p className="muted-sm">No one has joined yet. Enter your name above to start!</p>
              ) : (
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
                        <strong>
                          {p.name}
                          {p.id === selfId ? ' (you)' : ''}
                        </strong>
                        <span className="muted-sm">
                          ⎇ {p.branch}
                          {p.editingFile ? ` · editing ${p.editingFile}` : ''}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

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
                        <strong>
                          #{pr.id} {pr.title}
                        </strong>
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
