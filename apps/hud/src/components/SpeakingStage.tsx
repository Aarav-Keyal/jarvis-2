import { FileText, Hand } from 'lucide-react';
import type { VoiceState } from '../services/speechRecognition';
import type { AppUsageItem, CoreState, TtsTier } from '../types/jarvis';

interface SpeakingStageProps {
  visible: boolean;
  coreState: CoreState;
  wakeEnabled: boolean;
  liveMode: boolean;
  voiceState: VoiceState;
  followUpSecsLeft: number;
  micLevel: number;
  statusSubOverride?: string | null;
  hudTag: string;
  replyText: string | null;
  replyDimmed: boolean;
  transcriptText: string;
  fileUrl?: string;
  appsUsed: AppUsageItem[];
  execMs?: number;
  ttsTier: TtsTier;
  onInterrupt: () => void;
}

const CORE_STATE_MAP: Record<CoreState, string> = {
  idle: 'NEURAL CORE • STANDBY',
  listening: 'NEURAL CORE • LISTENING...',
  thinking: 'NEURAL CORE • PROCESSING',
  speaking: 'NEURAL CORE • SPEAKING',
  alert: 'GUARDIAN ALERT • TELEMETRY',
};

export function SpeakingStage({
  visible,
  coreState,
  wakeEnabled,
  liveMode,
  voiceState,
  followUpSecsLeft,
  micLevel,
  statusSubOverride,
  hudTag,
  replyText,
  replyDimmed,
  transcriptText,
  fileUrl,
  appsUsed,
  execMs,
  ttsTier,
  onInterrupt,
}: SpeakingStageProps) {
  if (!visible) return null;

  const isListeningLive = liveMode && voiceState === 'LIVE_LISTEN';
  const isFollowUp = !liveMode && voiceState === 'ACTIVE_LISTEN';
  const canInterrupt = coreState === 'speaking' || (liveMode && voiceState === 'SPEAKING');

  const dotClass = liveMode
    ? 'dot live-dot-badge'
    : coreState === 'listening'
      ? 'dot'
      : coreState === 'alert'
        ? 'dot err'
        : coreState === 'thinking' || coreState === 'speaking'
          ? 'dot warn'
          : 'dot';

  let label =
    statusSubOverride ||
    (coreState === 'idle' && wakeEnabled ? 'NEURAL CORE • SAY "JARVIS"' : CORE_STATE_MAP[coreState]);

  if (liveMode) {
    if (voiceState === 'SPEAKING' || coreState === 'speaking') {
      label = 'J.A.R.V.I.S. LIVE • SPEAKING';
    } else if (voiceState === 'PROCESSING' || coreState === 'thinking') {
      label = 'J.A.R.V.I.S. LIVE • PROCESSING';
    } else {
      label = 'J.A.R.V.I.S. LIVE • LISTENING';
    }
  } else if (isFollowUp && followUpSecsLeft > 0) {
    label = statusSubOverride
      ? `${statusSubOverride} (${followUpSecsLeft}s)`
      : `LISTENING • FOLLOW-UP (${followUpSecsLeft}s)`;
  }

  const showMicBars =
    isListeningLive || voiceState === 'ACTIVE_LISTEN' || coreState === 'listening';
  const showReplyCard = Boolean(replyText && replyText.trim());

  return (
    <section className="speaking-stage" aria-label="Speaking HUD">
      {/* Centered State Capsule below Sphere (Live, Follow-up countdown, Audio bars, Interrupt) */}
      <div className={`liquid-glass core-state-pill${liveMode ? ' live-stage-pill' : ''}`}>
        <span className={dotClass} />
        <span className="core-state-text">{label}</span>

        {showMicBars && (
          <span className="mic-eq-bars" aria-hidden="true">
            {[0.45, 0.9, 1.0, 0.6].map((w, idx) => (
              <span
                key={idx}
                className="mic-eq-bar"
                style={{
                  height: `${Math.max(4, Math.round(4 + micLevel * 12 * w))}px`,
                }}
              />
            ))}
          </span>
        )}

        {canInterrupt ? (
          <button
            type="button"
            className="btn-pill interrupt-mini-btn"
            onClick={onInterrupt}
            title="Interrupt speaking and listen immediately (Space)"
          >
            <Hand size={11} />
            <span>Interrupt</span>
          </button>
        ) : (
          <span style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.48)' }}>• {hudTag}</span>
        )}
      </div>

      {/* Sleek Translucent Reply Pill (only shown after reply, gently dims after 20s idle) */}
      {showReplyCard && (
        <div className={`liquid-glass-warm voice-card${replyDimmed ? ' dimmed' : ''}`}>
          <p className="voice-reply-text">{replyText}</p>

          {fileUrl && (
            <div style={{ marginTop: 7 }}>
              <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="pdf-card">
                <FileText size={14} />
                <span>Open Generated File / PDF</span>
              </a>
            </div>
          )}

          {transcriptText && <div className="voice-transcript">{transcriptText}</div>}

          {(appsUsed.length > 0 || execMs || ttsTier !== 'none') && (
            <div className="telemetry-row" style={{ justifyContent: 'center', marginTop: 6 }}>
              {appsUsed.map((app, idx) => (
                <span
                  key={`${app.name}_${idx}`}
                  className={`tele-chip ${app.status === 'error' || app.status === 'blocked' ? 'err' : 'ok'}`}
                >
                  {app.name}
                </span>
              ))}
              {typeof execMs === 'number' && execMs > 0 && (
                <span className="tele-chip">{Math.round(execMs)} ms</span>
              )}
              {ttsTier !== 'none' && <span className="tele-chip">Voice: {ttsTier}</span>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
