import { FileText, Square } from 'lucide-react';
import type { VoiceState } from '../services/speechRecognition';
import type { AppUsageItem, CoreState, TtsTier } from '../types/jarvis';

interface SpeakingStageProps {
  visible: boolean;
  coreState: CoreState;
  wakeEnabled: boolean;
  conversationActive: boolean;
  voiceState: VoiceState;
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
  onEndConversation: () => void;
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
  conversationActive,
  voiceState,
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
  onEndConversation,
}: SpeakingStageProps) {
  if (!visible) return null;

  const isListeningActive =
    conversationActive && (voiceState === 'CONVERSATION_ACTIVE' || coreState === 'listening');
  const showEndPill = conversationActive || coreState === 'speaking' || voiceState === 'SPEAKING';

  const dotClass = conversationActive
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

  if (conversationActive) {
    if (voiceState === 'SPEAKING' || coreState === 'speaking') {
      label = 'SPEAKING • SAY "END" OR TAP SPHERE';
    } else if (voiceState === 'PROCESSING' || coreState === 'thinking') {
      label = 'PROCESSING...';
    } else {
      label = 'ACTIVE • SAY "END" TO STOP';
    }
  }

  const showReplyCard = Boolean(replyText && replyText.trim());

  return (
    <section className="speaking-stage" aria-label="Speaking HUD">
      {/* Centered State Capsule below Sphere (Audio bars + instant End / Barge-In pill) */}
      <div className={`liquid-glass core-state-pill${conversationActive ? ' live-stage-pill' : ''}`}>
        <span className={dotClass} />
        <span className="core-state-text">{label}</span>

        {isListeningActive && (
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

        {showEndPill ? (
          <button
            type="button"
            className="btn-pill interrupt-mini-btn"
            onClick={onEndConversation}
            title="Stop speaking & return to Standby (or say 'End')"
          >
            <Square size={10} />
            <span>End</span>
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
