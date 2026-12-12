import type { FocusTimerState } from '../types/jarvis';

interface FocusTimerOverlayProps {
  timer: FocusTimerState;
  onTogglePause: () => void;
  onAddFiveMinutes: () => void;
  onStop: () => void;
}

const CIRCUMFERENCE = 2 * Math.PI * 22; // ~138.23

export function formatTimerDigits(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function FocusTimerOverlay({
  timer,
  onTogglePause,
  onAddFiveMinutes,
  onStop,
}: FocusTimerOverlayProps) {
  if (!timer.open) return null;

  const fraction = timer.total > 0 ? Math.max(0, Math.min(1, timer.remaining / timer.total)) : 0;
  const dashOffset = CIRCUMFERENCE * (1 - fraction);

  return (
    <div className="timer-float" role="region" aria-label="Focus Timer">
      <div className="timer-ring-box">
        <svg width="54" height="54" viewBox="0 0 54 54" aria-hidden="true">
          <circle
            cx="27"
            cy="27"
            r="22"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="4"
          />
          <circle
            cx="27"
            cy="27"
            r="22"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE.toFixed(2)}
            strokeDashoffset={dashOffset.toFixed(2)}
            transform="rotate(-90 27 27)"
            style={{ transition: 'stroke-dashoffset 0.35s linear' }}
          />
        </svg>
        <div>
          <div className="timer-lbl">{timer.label.toUpperCase()}</div>
          <div className="timer-digits">{formatTimerDigits(timer.remaining)}</div>
        </div>
      </div>
      <div className="timer-btns">
        <button type="button" onClick={onTogglePause}>
          {timer.running ? 'Pause' : 'Resume'}
        </button>
        <button type="button" onClick={onAddFiveMinutes}>
          +5m
        </button>
        <button type="button" onClick={onStop}>
          Stop
        </button>
      </div>
    </div>
  );
}
