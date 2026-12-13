import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Clock,
  Flame,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Shield,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Square,
  Trophy,
  X,
} from 'lucide-react';
import { sendGuardianOverrideLan } from '../services/laptopAgentClient';
import { sendGuardianOverrideNtfy } from '../services/n8nClient';
import type {
  GuardianOverrideAction,
  GuardianStatusResponse,
  JarvisConfig,
} from '../types/jarvis';

const isAndroidApk = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

interface GuardianModalProps {
  open: boolean;
  config: JarvisConfig;
  status: GuardianStatusResponse | null;
  laptopOnline: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onStatusUpdate: (next: GuardianStatusResponse) => void;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

export function GuardianModal({
  open,
  config,
  status,
  laptopOnline,
  onClose,
  onRefresh,
  onStatusUpdate,
  onToast,
}: GuardianModalProps) {
  const [sending, setSending] = useState<GuardianOverrideAction | null>(null);
  const [deliveryInfo, setDeliveryInfo] = useState<string>('');

  if (!open) return null;

  const mode = (status?.override_mode || 'ACTIVE').toUpperCase();
  const rewardUnlocked = Boolean(status?.reward_unlocked);
  const ytUsed = status?.yt_entertainment_minutes ?? 0;
  const ytLimit = status?.yt_limit_minutes ?? 120;
  const shortsUsed = status?.yt_shorts_minutes ?? 0;
  const shortsLimit = status?.shorts_limit_minutes ?? 20;
  const studyMins = (status?.study_minutes ?? 0) + (status?.yt_study_minutes ?? 0);
  const workMins = status?.work_minutes ?? 0;
  const streakDays = status?.streak_days ?? 0;

  const ytPct = ytLimit > 0 ? Math.min(100, Math.round((ytUsed / ytLimit) * 100)) : 100;
  const shortsPct =
    shortsLimit > 0
      ? Math.min(100, Math.round((shortsUsed / shortsLimit) * 100))
      : shortsUsed > 0
        ? 100
        : 0;

  let statusPill = '🛡️ STRICT LOCK ACTIVE';
  let pillTone = 'ok';
  if (mode === 'STOPPED' || status?.enabled === false) {
    statusPill = '🛑 STOPPED';
    pillTone = 'err';
  } else if (mode === 'PAUSED') {
    statusPill = '⏸️ PAUSED';
    pillTone = 'warn';
  } else if (rewardUnlocked) {
    statusPill = '🏆 MERIT REWARD UNLOCKED';
    pillTone = 'ok';
  }

  const handleAndroidOverride = async (action: GuardianOverrideAction) => {
    if (!isAndroidApk || sending) return;
    setSending(action);
    setDeliveryInfo('');
    try {
      const [lanRes, ntfyOk] = await Promise.all([
        sendGuardianOverrideLan(config, action),
        sendGuardianOverrideNtfy(config, action),
      ]);
      if (lanRes.status) {
        onStatusUpdate(lanRes.status);
      }
      const hasNtfy = Boolean(config.guardianNtfyTopic?.trim());
      const lanTag = lanRes.ok ? 'LAN ✓' : 'LAN offline';
      const ntfyTag = hasNtfy ? (ntfyOk ? ' • ntfy SSE ✓' : ' • ntfy failed') : '';
      setDeliveryInfo(`Dispatched (${lanTag}${ntfyTag})`);

      if (lanRes.ok || ntfyOk) {
        onToast(`${action.replace('_', ' ')} sent (${lanTag}${ntfyTag})`, 'ok');
      } else {
        onToast('Could not reach laptop LAN (or optional ntfy topic not set)', 'err');
      }
    } finally {
      setSending(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Focus Guardian Telemetry"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-warm modal-box" style={{ maxWidth: 660 }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Shield size={18} style={{ color: 'var(--accent)' }} />
            <h2 className="modal-title" style={{ margin: 0, fontSize: 16 }}>
              FOCUS GUARDIAN • TELEMETRY
            </h2>
            <span className={`tele-chip ${pillTone}`} style={{ fontWeight: 800 }}>
              {statusPill}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-pill btn-icon"
              onClick={onRefresh}
              title="Refresh Live Telemetry"
              aria-label="Refresh Guardian Stats"
            >
              <RefreshCw size={14} />
            </button>
            <button
              type="button"
              className="btn-pill btn-icon"
              onClick={onClose}
              aria-label="Dismiss Guardian Modal"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Today Metrics Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <div className="card" style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700 }}>
              STUDY + YT STUDY
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--ok)', marginTop: 2 }}>
              {studyMins} min
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700 }}>
              PROJECT / CODE WORK
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#38e8ff', marginTop: 2 }}>
              {workMins} min
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700 }}>
              BLOCKED ATTEMPTS
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: (status?.blocked_attempts ?? 0) > 0 ? '#f87171' : '#e2e8f0',
                marginTop: 2,
              }}
            >
              {status?.blocked_attempts ?? 0}
            </div>
          </div>
        </div>

        {/* YouTube & Shorts Progress Bars */}
        <div className="card" style={{ padding: '11px 13px', marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>Entertainment YouTube Budget</span>
            <strong style={{ color: status?.yt_locked ? '#f87171' : 'var(--accent)' }}>
              {ytUsed} / {ytLimit} min {status?.yt_locked ? '• LOCKED' : ''}
            </strong>
          </div>
          <div
            style={{
              height: 7,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.08)',
              overflow: 'hidden',
              marginBottom: 10,
            }}
          >
            <div
              style={{
                width: `${ytPct}%`,
                height: '100%',
                background: status?.yt_locked ? '#ef4444' : 'var(--accent)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
            <span>YouTube Shorts Budget</span>
            <strong style={{ color: status?.shorts_locked ? '#f87171' : '#cbd5e1' }}>
              {shortsUsed} / {shortsLimit} min {status?.in_study_sprint ? '• SPRINT BLOCK' : status?.shorts_locked ? '• LOCKED' : ''}
            </strong>
          </div>
          <div
            style={{
              height: 7,
              borderRadius: 999,
              background: 'rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${shortsPct}%`,
                height: '100%',
                background: status?.shorts_locked ? '#ef4444' : '#38e8ff',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>

        {/* 3-Day Merit Reward Tracker + Completed Subjects */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <div className="card" style={{ padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700 }}>
              <Trophy size={14} style={{ color: rewardUnlocked ? '#34d399' : 'var(--accent)' }} />
              <span>3-Day Hard-Work Reward</span>
            </div>
            <div style={{ fontSize: 12.5, marginTop: 4, color: '#cbd5e1' }}>
              {rewardUnlocked
                ? `Unlocked! ${streakDays}-day streak → 210m YT limit active.`
                : `${streakDays} / 2 qualifying days (120m+ focus/day expands limit to 3.5 hrs).`}
            </div>
          </div>

          <div className="card" style={{ padding: '10px 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700 }}>
              <Flame size={14} style={{ color: 'var(--accent)' }} />
              <span>Completed Subjects Today</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
              {status?.subjects_completed?.length ? (
                status.subjects_completed.map((subj) => (
                  <span key={subj} className="tele-chip ok">
                    ✓ {subj}
                  </span>
                ))
              ) : (
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Say &ldquo;I finished Social Science&rdquo; to log progress.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Best-Friend Live Mentor Card */}
        <div
          className="card"
          style={{
            padding: '11px 13px',
            marginBottom: 12,
            borderColor: status?.should_rest
              ? 'rgba(56, 232, 255, 0.45)'
              : status?.yt_locked
                ? 'rgba(239, 68, 68, 0.45)'
                : undefined,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 11,
              fontWeight: 800,
              color: 'var(--accent)',
              marginBottom: 4,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={13} /> BEST-FRIEND GUIDANCE
            </span>
            {status?.next_exam_subject && (
              <span className="tele-chip">
                Next Exam: {status.next_exam_subject} ({status.next_exam_date})
              </span>
            )}
          </div>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: '#f1f5f9' }}>
            {status?.mentor_advice ||
              (laptopOnline
                ? 'Focus Guardian online — monitoring study time, coding work, and YouTube budget.'
                : 'Connect to Laptop Agent (or view synced status) to see live telemetry.')}
          </p>
        </div>

        {/* STRICT PLATFORM GATE: ANDROID APK ONLY REMOTE vs LAPTOP READ-ONLY LOCK */}
        {isAndroidApk ? (
          <div
            className="card"
            style={{
              padding: '12px',
              borderColor: 'rgba(239, 68, 68, 0.45)',
              background: 'rgba(239, 68, 68, 0.06)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 9,
                gap: 8,
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#f8fafc',
                }}
              >
                <Smartphone size={14} style={{ color: 'var(--accent)' }} />
                ANDROID MASTER REMOTE
              </span>
              {deliveryInfo && (
                <span style={{ fontSize: 11, color: '#34d399', fontWeight: 700 }}>
                  {deliveryInfo}
                </span>
              )}
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                className="btn-pill danger"
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  fontWeight: 800,
                  padding: '9px 12px',
                }}
                disabled={Boolean(sending)}
                onClick={() => void handleAndroidOverride('EMERGENCY_STOP')}
              >
                <Square size={13} />
                {sending === 'EMERGENCY_STOP'
                  ? 'Sending Emergency Stop...'
                  : '🛑 EMERGENCY STOP & CLOSE JARVIS ON LAPTOP'}
              </button>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 7,
                }}
              >
                <button
                  type="button"
                  className="btn-pill"
                  style={{ justifyContent: 'center' }}
                  disabled={Boolean(sending)}
                  onClick={() => void handleAndroidOverride('PAUSE_30M')}
                >
                  <PauseCircle size={13} />
                  ⏸️ Pause Blocker (30 Min)
                </button>

                <button
                  type="button"
                  className="btn-pill"
                  style={{ justifyContent: 'center' }}
                  disabled={Boolean(sending)}
                  onClick={() => void handleAndroidOverride('BONUS_30M')}
                >
                  <Clock size={13} />
                  ⏱️ +30 Min Bonus YouTube
                </button>

                <button
                  type="button"
                  className="btn-pill on"
                  style={{ justifyContent: 'center' }}
                  disabled={Boolean(sending)}
                  onClick={() => void handleAndroidOverride('RESUME')}
                >
                  <PlayCircle size={13} />
                  🛡️ Re-Arm Strict Lock
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '10px 12px',
              borderColor: status?.yt_locked
                ? 'rgba(239, 68, 68, 0.45)'
                : 'rgba(var(--accent-rgb), 0.35)',
              color: '#e2e8f0',
              fontSize: 12,
              fontWeight: 700,
              textAlign: 'center',
            }}
          >
            {status?.yt_locked ? (
              <ShieldAlert size={15} style={{ color: '#f87171', flexShrink: 0 }} />
            ) : (
              <Lock size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            )}
            <span>
              🔒 Always-On Lock Active — Pause or Stop Only From Your Android J.A.R.V.I.S. APK
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
