import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Ear, MessageSquare, Mic, Settings, Shield, Sparkles, Timer, Zap } from 'lucide-react';
import { PERSONAS, THEME_IDS, THEMES } from '../config/themes';
import type { VoiceState } from '../services/speechRecognition';
import type { PersonaMode, ThemeId, UiMode } from '../types/jarvis';

interface TopBarProps {
  cloudOnline: boolean;
  ownerMode: boolean;
  lockdown: boolean;
  laptopOnline: boolean;
  visionOnline: boolean;
  hasToken: boolean;
  persona: PersonaMode;
  activeTheme: ThemeId;
  uiMode: UiMode;
  wakeEnabled: boolean;
  conversationActive: boolean;
  voiceState: VoiceState;
  micLevel: number;
  micAlive: boolean;
  timerText: string;
  timerActive: boolean;
  guardianLocked: boolean;
  guardianBlocked: boolean;
  onSelectPersona: (persona: PersonaMode) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectUiMode: (mode: UiMode) => void;
  onToggleWake: () => void;
  onOpenFeatures: () => void;
  onOpenGuardian: () => void;
  onToggleTimer: () => void;
  onOpenDrawer: () => void;
  onOpenSettings: () => void;
}

/**
 * Whisper-Thin Apple VisionOS Liquid Glass Top Bar (Zero Clutter):
 * - Left: Minimal status dot + J.A.R.V.I.S. + clickable OWNER/Persona dropdown popover
 * - Center: Ultra-slim translucent Speaking | Texting segmented pill
 * - Right: Wake On/Off (with live mic pulse dot), ✨ Features, ⚡ Vault, ⚙️ Settings
 */
export function TopBar({
  cloudOnline,
  ownerMode,
  lockdown,
  laptopOnline,
  visionOnline,
  hasToken,
  persona,
  activeTheme,
  uiMode,
  wakeEnabled,
  conversationActive,
  voiceState,
  micLevel,
  micAlive,
  timerText,
  timerActive,
  guardianLocked,
  guardianBlocked,
  onSelectPersona,
  onSelectTheme,
  onSelectUiMode,
  onToggleWake,
  onOpenFeatures,
  onOpenGuardian,
  onToggleTimer,
  onOpenDrawer,
  onOpenSettings,
}: TopBarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [popoverOpen]);

  let dotClass = 'dot warn';
  let badgeText = hasToken ? 'SYNC' : 'LINK';

  if (lockdown) {
    dotClass = 'dot err';
    badgeText = 'LOCKDOWN';
  } else if (cloudOnline) {
    dotClass = 'dot';
    if (laptopOnline && visionOnline) badgeText = ownerMode ? 'OWNER • VISION' : 'PC + VISION';
    else if (laptopOnline) badgeText = ownerMode ? 'OWNER • PC' : 'PC + CLOUD';
    else badgeText = ownerMode ? 'OWNER' : 'CLOUD';
  } else if (!hasToken) {
    badgeText = 'OFFLINE';
  }

  return (
    <div className="hud-header-wrap">
      <header className="topbar">
        {/* Top-Left: Minimal Status Pill + Quick Persona/Theme Popover */}
        <div className="topbar-left" ref={popRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="liquid-glass brand-pill"
            style={{ cursor: 'pointer' }}
            onClick={() => setPopoverOpen((v) => !v)}
            title="Switch Persona Mode & 3D Core Theme"
          >
            <span className={dotClass} />
            <span className="brand-title">
              J.A.R.V.I.S. <span>2.0</span>
            </span>
            <span className="badge hide-sm">{badgeText}</span>
            <ChevronDown size={11} style={{ color: 'var(--muted)' }} />
          </button>

          {popoverOpen && (
            <div className="liquid-glass-warm quick-persona-popover">
              <div className="form-lbl" style={{ marginBottom: 6 }}>
                Neural Persona Mode
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                {PERSONAS.map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    className={`persona-pill${persona === spec.id ? ' active' : ''}`}
                    style={{ border: '1px solid rgba(255,255,255,0.1)' }}
                    onClick={() => {
                      onSelectPersona(spec.id);
                      setPopoverOpen(false);
                    }}
                  >
                    {spec.fullLabel}
                  </button>
                ))}
              </div>
              <div className="form-lbl" style={{ marginBottom: 6 }}>
                3D Sphere Theme
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {THEME_IDS.map((tid) => {
                  const spec = THEMES[tid];
                  const active = activeTheme === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      title={spec.label}
                      onClick={() => {
                        onSelectTheme(tid);
                        setPopoverOpen(false);
                      }}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        background: spec.accent,
                        border: active ? '2px solid #fff' : '1px solid rgba(255,255,255,0.35)',
                        boxShadow: active ? `0 0 14px ${spec.accent}` : undefined,
                        cursor: 'pointer',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Top-Center: Slim Apple Liquid Glass Speaking | Texting Pill */}
        <div className="topbar-center">
          <div
            className="ios-switch-track"
            data-mode={uiMode}
            role="tablist"
            aria-label="Interaction Mode"
          >
            <div className="ios-switch-thumb" />
            <button
              type="button"
              role="tab"
              aria-selected={uiMode === 'speaking'}
              className={`ios-switch-btn${uiMode === 'speaking' ? ' active' : ''}`}
              onClick={() => onSelectUiMode('speaking')}
            >
              <Mic size={13} />
              <span>Speaking</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={uiMode === 'texting'}
              className={`ios-switch-btn${uiMode === 'texting' ? ' active' : ''}`}
              onClick={() => onSelectUiMode('texting')}
            >
              <MessageSquare size={13} />
              <span>Texting</span>
            </button>
          </div>
        </div>

        {/* Top-Right: Unified Wake Word + ✨ Features + ⚡ Vault + ⚙️ Settings */}
        <div className="topbar-right">
          <button
            type="button"
            className={`btn-pill${wakeEnabled || conversationActive ? ' on' : ''}`}
            onClick={onToggleWake}
            title="Hands-Free Voice: Say 'Jarvis' to activate -> keep talking -> say 'End'"
          >
            <Ear size={13} />
            <span className="hide-sm">
              {conversationActive || voiceState === 'CONVERSATION_ACTIVE'
                ? 'Active'
                : wakeEnabled
                  ? 'Wake On'
                  : 'Wake Off'}
            </span>
            {(wakeEnabled || conversationActive) && (
              <span
                className="wake-telemetry-dot"
                style={{
                  background: micAlive ? 'var(--ok)' : '#f5b841',
                  transform: `scale(${(1 + micLevel * 0.75).toFixed(2)})`,
                  boxShadow: micAlive ? '0 0 8px var(--ok)' : '0 0 6px #f5b841',
                }}
              />
            )}
          </button>

          {timerActive && (
            <button
              type="button"
              className="btn-pill on"
              onClick={onToggleTimer}
              title="Focus Timer Active"
            >
              <Timer size={13} />
              <span>{timerText}</span>
            </button>
          )}

          <button
            type="button"
            className={`btn-pill${guardianBlocked ? ' danger' : guardianLocked ? ' on' : ''}`}
            onClick={onOpenGuardian}
            title="Focus Guardian & Android Kill-Switch Telemetry"
            aria-label="Focus Guardian"
          >
            <Shield size={13} style={{ color: guardianBlocked ? '#f87171' : 'var(--accent)' }} />
            <span className="hide-sm">Guardian</span>
          </button>

          <button
            type="button"
            className="btn-pill"
            onClick={onOpenFeatures}
            title="J.A.R.V.I.S. Mark V Features & Voice Matrix"
          >
            <Sparkles size={13} style={{ color: 'var(--accent)' }} />
            <span className="hide-sm">Features</span>
          </button>

          <button
            type="button"
            className="btn-pill"
            onClick={onOpenDrawer}
            title="Cloud Vault, Countdown Radar, Audit & Laptop Ops"
          >
            <Zap size={13} />
            <span className="hide-sm">Vault</span>
          </button>

          <button
            type="button"
            className="btn-pill btn-icon"
            onClick={onOpenSettings}
            title="Neural Link Settings"
            aria-label="Neural Link Settings"
          >
            <Settings size={15} />
          </button>
        </div>
      </header>
    </div>
  );
}
