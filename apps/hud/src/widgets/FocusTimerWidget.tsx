import { useState } from 'react';
import type { FocusTimerState } from '../types/jarvis';

interface FocusTimerWidgetProps {
  timer: FocusTimerState;
  onStartTimer: (seconds: number, label: string) => void;
  onTogglePause: () => void;
  onAddFiveMinutes: () => void;
  onReset: () => void;
}

const CIRCUMFERENCE = 2 * Math.PI * 30; // ~188.5

function fmt(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const rem = String(s % 60).padStart(2, '0');
  return `${m}:${rem}`;
}

export function FocusTimerWidget({
  timer,
  onStartTimer,
  onTogglePause,
  onAddFiveMinutes,
  onReset,
}: FocusTimerWidgetProps) {
  const [customMins, setCustomMins] = useState('25');

  const fraction = timer.total > 0 ? Math.max(0, Math.min(1, timer.remaining / timer.total)) : 1;
  const dashOffset = CIRCUMFERENCE * (1 - fraction);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
          <circle
            cx="36"
            cy="36"
            r="30"
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="5"
          />
          <circle
            cx="36"
            cy="36"
            r="30"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE.toFixed(2)}
            strokeDashoffset={dashOffset.toFixed(2)}
            transform="rotate(-90 36 36)"
            style={{ transition: 'stroke-dashoffset 0.35s linear' }}
          />
        </svg>

        <div>
          <div className="timer-lbl">{timer.label || 'FOCUS SPRINT'}</div>
          <div className="timer-digits" style={{ fontSize: 27 }}>
            {fmt(timer.remaining)}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
            {timer.running ? 'ACTIVE COUNTDOWN' : timer.remaining > 0 ? 'PAUSED' : 'READY'}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
        {[10, 25, 45, 60].map((m) => (
          <button
            key={m}
            type="button"
            className="ops-btn"
            style={{ padding: '5px 4px', textAlign: 'center', fontSize: 11 }}
            onClick={() => onStartTimer(m * 60, `${m}M SPRINT`)}
          >
            {m}m
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <input
          className="field"
          type="number"
          min={1}
          max={180}
          value={customMins}
          onChange={(e) => setCustomMins(e.target.value)}
          style={{ width: 72, padding: '5px 8px', fontSize: 12 }}
        />
        <button
          type="button"
          className="btn-pill"
          style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
          onClick={() => {
            const mins = Math.max(1, Math.min(180, Number(customMins) || 25));
            onStartTimer(mins * 60, 'CUSTOM SPRINT');
          }}
        >
          Start Custom
        </button>
      </div>

      <div className="timer-btns" style={{ marginTop: 0 }}>
        <button
          type="button"
          onClick={() => {
            if (timer.remaining === 0) onStartTimer(1500, 'FOCUS SPRINT');
            else onTogglePause();
          }}
        >
          {timer.running ? 'Pause' : timer.remaining > 0 ? 'Resume' : 'Start 25m'}
        </button>
        <button type="button" onClick={onAddFiveMinutes}>
          +5m
        </button>
        <button type="button" onClick={onReset}>
          Reset
        </button>
      </div>
    </div>
  );
}
