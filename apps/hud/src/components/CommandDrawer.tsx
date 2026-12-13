import { useState } from 'react';
import { Check, Eye, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import { GUARDIAN_CONTROL_NOTE_TITLE } from '../services/n8nClient';
import type {
  DashboardResponse,
  DrawerTab,
  LaptopVitalsResponse,
} from '../types/jarvis';

interface CommandDrawerProps {
  open: boolean;
  activeTab: DrawerTab;
  dashData: DashboardResponse | null;
  vitalsData: LaptopVitalsResponse | null;
  laptopOnline: boolean;
  visionOnline: boolean;
  onClose: () => void;
  onTabChange: (tab: DrawerTab) => void;
  onRefresh: () => void;
  onSaveNote: (payload: {
    title: string;
    category: string;
    content: string;
    due_date: string;
  }) => Promise<void>;
  onToggleNote: (payload: {
    title: string;
    status: 'active' | 'done';
    category: string;
    content: string;
    due_date?: string;
  }) => Promise<void>;
  onDeleteNote: (title: string) => Promise<void>;
  onRunLaptopRoutine: (routine: string) => Promise<void>;
  onRunLaptopSystem: (action: string) => Promise<void>;
  onOpenVisionStudio: () => Promise<void>;
}

export function CommandDrawer({
  open,
  activeTab,
  dashData,
  vitalsData,
  laptopOnline,
  visionOnline,
  onClose,
  onTabChange,
  onRefresh,
  onSaveNote,
  onToggleNote,
  onDeleteNote,
  onRunLaptopRoutine,
  onRunLaptopSystem,
  onOpenVisionStudio,
}: CommandDrawerProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('study');
  const [dueDate, setDueDate] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const syncMeta = dashData
    ? `Synced • ${dashData.mode === 'owner' ? `Owner (${dashData.session_mins_left ?? '--'}m left)` : 'Demo Mode'}`
    : 'Live Cloud Sync';

  const handleCreateNote = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    setSaving(true);
    try {
      await onSaveNote({
        title: cleanTitle,
        category,
        content: content.trim(),
        due_date: dueDate,
      });
      setTitle('');
      setContent('');
      setDueDate('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-label="Command Center 2.0">
        <div className="drawer-head">
          <div>
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                letterSpacing: '1px',
                color: 'var(--accent)',
              }}
            >
              COMMAND CENTER 2.0
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{syncMeta}</div>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-pill"
              style={{ padding: '5px 9px' }}
              onClick={onRefresh}
              title="Sync Cloud & Laptop Telemetry"
            >
              <RefreshCw size={13} />
            </button>
            <button
              type="button"
              className="btn-pill"
              style={{ padding: '5px 9px' }}
              onClick={onClose}
              title="Close Drawer"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="drawer-tabs">
          {(
            [
              ['vault', 'Vault'],
              ['radar', 'Radar'],
              ['audit', 'Audit'],
              ['laptop', 'Laptop'],
            ] as const
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              className={`d-tab${activeTab === tabId ? ' active' : ''}`}
              onClick={() => onTabChange(tabId)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="drawer-body">
          {activeTab === 'vault' && (
            <>
              <div className="card">
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--accent)',
                    marginBottom: 8,
                  }}
                >
                  + NEW CLOUD NOTE / TASK
                </div>
                <div className="note-form">
                  <input
                    className="field"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Title (e.g. Finish Math Olympiad Sheet)"
                  />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      className="field"
                      style={{ flex: 1 }}
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      <option value="study">Study</option>
                      <option value="math">Math</option>
                      <option value="homework">Homework</option>
                      <option value="project">Project</option>
                      <option value="idea">Idea</option>
                      <option value="reminder">Reminder</option>
                    </select>
                    <input
                      className="field"
                      type="date"
                      style={{ flex: 1 }}
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                  <input
                    className="field"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Details..."
                  />
                  <button
                    type="button"
                    className="btn-pill on"
                    style={{ justifyContent: 'center' }}
                    disabled={saving || !title.trim()}
                    onClick={() => void handleCreateNote()}
                  >
                    {saving ? 'Saving...' : 'Save to Cloud Vault'}
                  </button>
                </div>
              </div>

              {!dashData?.notes?.filter((n) => n.title !== GUARDIAN_CONTROL_NOTE_TITLE).length ? (
                <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>
                  No notes saved yet, Sir. Add one above or ask J.A.R.V.I.S. to save a task.
                </div>
              ) : (
                dashData.notes
                  .filter((n) => n.title !== GUARDIAN_CONTROL_NOTE_TITLE)
                  .map((n, idx) => {
                  const isDone = n.status === 'done';
                  return (
                    <div key={`${n.title}_${idx}`} className="card">
                      <div className="card-row">
                        <div>
                          <div className={`note-title${isDone ? ' done' : ''}`}>{n.title}</div>
                          <div className="note-meta">
                            {n.category}
                            {n.due_date ? ` • Due ${n.due_date}` : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            type="button"
                            className="btn-pill"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            title={isDone ? 'Mark Active' : 'Mark Done'}
                            onClick={() =>
                              void onToggleNote({
                                title: n.title,
                                status: isDone ? 'active' : 'done',
                                category: n.category,
                                content: n.content,
                                due_date: n.due_date,
                              })
                            }
                          >
                            {isDone ? <RotateCcw size={12} /> : <Check size={12} />}
                          </button>
                          <button
                            type="button"
                            className="btn-pill"
                            style={{ padding: '4px 8px', fontSize: 11, color: '#fca5a5' }}
                            title="Delete Note"
                            onClick={() => void onDeleteNote(n.title)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      {n.content && (
                        <div
                          style={{
                            fontSize: 12.5,
                            color: '#cbd5e1',
                            marginTop: 7,
                            lineHeight: 1.45,
                          }}
                        >
                          {n.content}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'radar' && (
            <>
              {!dashData?.milestones?.length ? (
                <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>
                  {dashData ? 'No active countdown milestones.' : 'Loading milestones...'}
                </div>
              ) : (
                dashData.milestones.map((m, idx) => (
                  <div key={`${m.label}_${idx}`} className="card">
                    <div className="card-row">
                      <div>
                        <div className="note-title">{m.label}</div>
                        <div className="note-meta">
                          {m.date} • {m.tag.toUpperCase()}
                        </div>
                      </div>
                      <div
                        style={{
                          fontSize: 19,
                          fontWeight: 800,
                          color: m.days_left <= 3 ? '#ef4444' : 'var(--accent)',
                        }}
                      >
                        {m.days_left >= 0 ? `${m.days_left}d` : 'DONE'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {activeTab === 'audit' && (
            <>
              {!dashData?.audit?.length ? (
                <div className="card" style={{ color: 'var(--muted)', fontSize: 13 }}>
                  No Guardian security audit entries yet.
                </div>
              ) : (
                dashData.audit.map((a, idx) => (
                  <div key={`${a.timestamp}_${idx}`} className="card">
                    <div className="card-row">
                      <div className="note-title" style={{ fontSize: 12.5 }}>
                        {a.tool_name || a.target_system}
                      </div>
                      <span className="badge">{a.target_system}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                      &ldquo;{a.command}&rdquo;
                    </div>
                    <div className="note-meta">
                      {a.decision} • {(a.timestamp || '').replace('T', ' ').slice(0, 19)}
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {activeTab === 'laptop' && (
            <>
              {!laptopOnline ? (
                <div className="card">
                  <div className="note-title" style={{ color: 'var(--accent)' }}>
                    Windows Laptop Agent Offline
                  </div>
                  <p
                    style={{
                      fontSize: 12.5,
                      color: '#cbd5e1',
                      lineHeight: 1.55,
                      margin: '8px 0 0',
                    }}
                  >
                    On your Windows 11 laptop, double-click{' '}
                    <code>launchers/Start_JARVIS_2.0_Complete.bat</code>.
                    <br />
                    <br />
                    To control your laptop remotely from your iPad Air or Android worldwide, run{' '}
                    <code>launchers/Start_JARVIS_Remote_Tunnel.bat</code> and paste its Cloudflare
                    HTTPS URL into <b>Settings → Laptop Agent URL</b> (or scan the 1-Tap Pairing
                    QR).
                  </p>
                </div>
              ) : (
                <>
                  <div className="card">
                    <div className="card-row">
                      <span className="note-title">Live Windows 11 Laptop Vitals</span>
                      <span className="badge">ONLINE</span>
                    </div>

                    <div style={{ marginTop: 10, fontSize: 12 }}>
                      CPU: <b>{vitalsData?.cpu ?? '--'}%</b>
                      <div className="vital-bar-bg">
                        <div
                          className="vital-bar-fill"
                          style={{ width: `${vitalsData?.cpu ?? 0}%` }}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: 8, fontSize: 12 }}>
                      RAM: <b>{vitalsData?.ram ?? '--'}%</b>
                      <div className="vital-bar-bg">
                        <div
                          className="vital-bar-fill"
                          style={{ width: `${vitalsData?.ram ?? 0}%` }}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: 8, fontSize: 12 }}>
                      Disk: <b>{vitalsData?.disk ?? '--'}%</b>
                      <div className="vital-bar-bg">
                        <div
                          className="vital-bar-fill"
                          style={{ width: `${vitalsData?.disk ?? 0}%` }}
                        />
                      </div>
                    </div>

                    <div className="note-meta" style={{ marginTop: 10 }}>
                      Battery:{' '}
                      {vitalsData?.battery != null
                        ? `${vitalsData.battery}%${vitalsData.plugged ? ' ⚡' : ''}`
                        : 'AC'}{' '}
                      • Active: {vitalsData?.active_window || 'Desktop'}
                    </div>

                    <div className="note-meta" style={{ marginTop: 4 }}>
                      ElevenLabs Pool: {vitalsData?.active_elevenlabs_keys ?? 0} key(s) • Vision
                      Studio (8010): {visionOnline ? 'LIVE' : 'Standby'}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-pill on"
                    style={{ justifyContent: 'center' }}
                    onClick={() => void onOpenVisionStudio()}
                  >
                    <Eye size={14} />{' '}
                    {visionOnline ? 'Focus Vision Studio HUD (8010)' : 'Launch Vision Studio (8010)'}
                  </button>

                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--accent)',
                      letterSpacing: '0.8px',
                      marginTop: 4,
                    }}
                  >
                    1-TAP WORKSPACE ROUTINES
                  </div>
                  <div className="ops-grid">
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopRoutine('study_mode')}
                    >
                      📚 Study Mode
                      <br />
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>PW + NotebookLM</span>
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopRoutine('coding_mode')}
                    >
                      💻 Coding Mode
                      <br />
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>
                        VS Code + Terminal + GitHub
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopRoutine('focus_mode')}
                    >
                      🎯 Focus Mode
                      <br />
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>
                        Minimize All + PW
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopRoutine('exam_sprint')}
                    >
                      ⚡ Exam Sprint
                      <br />
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>
                        PW + Calc + Notepad
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopRoutine('chill_mode')}
                    >
                      🎵 Chill Mode
                      <br />
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>
                        Spotify + Chess
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('screenshot_save')}
                    >
                      📸 Save Screenshot
                      <br />
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>Desktop Folder</span>
                    </button>
                  </div>

                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--accent)',
                      letterSpacing: '0.8px',
                      marginTop: 4,
                    }}
                  >
                    QUICK HARDWARE CONTROLS
                  </div>
                  <div className="ops-grid">
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('volume_up')}
                    >
                      🔊 Volume +
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('volume_down')}
                    >
                      🔉 Volume -
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('media_play_pause')}
                    >
                      ⏯ Play / Pause
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('media_next')}
                    >
                      ⏭ Next Track
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('brightness_up')}
                    >
                      ☀️ Bright +
                    </button>
                    <button
                      type="button"
                      className="ops-btn"
                      onClick={() => void onRunLaptopSystem('lock_screen')}
                    >
                      🔒 Lock PC
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
