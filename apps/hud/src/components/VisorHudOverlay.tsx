import { useEffect, useState } from 'react';
import { PERSONA_MAP } from '../config/themes';
import type { LaptopVitalsResponse, PersonaMode, ThemeId } from '../types/jarvis';

interface VisorHudOverlayProps {
  active: boolean;
  vitalsData: LaptopVitalsResponse | null;
  cloudOnline: boolean;
  persona: PersonaMode;
  theme: ThemeId;
  handPointerX?: number | null;
}

/**
 * Iron Man 3 — Mark 42 Helmet Visor HUD Overlay (pointer-events: none, non-intrusive translucent arcs).
 */
export function VisorHudOverlay({
  active,
  vitalsData,
  cloudOnline,
  persona,
  theme,
  handPointerX,
}: VisorHudOverlayProps) {
  const [pointerNormX, setPointerNormX] = useState(0);

  useEffect(() => {
    if (!active) return;
    const onMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      setPointerNormX((e.clientX / w - 0.5) * 2);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [active]);

  if (!active) return null;

  const effectiveX = typeof handPointerX === 'number' ? (handPointerX - 0.5) * 2 : pointerNormX;
  const headingDeg = Math.round(((180 + effectiveX * 70) + 360) % 360);
  const batteryPct = vitalsData?.battery ?? 100;
  const cpuPct = vitalsData?.cpu ?? 12;
  const ramPct = vitalsData?.ram ?? 48;

  const leftDash = 220;
  const leftOffset = leftDash - (leftDash * Math.max(0, Math.min(100, batteryPct))) / 100;
  const rightOffset = leftDash - (leftDash * Math.max(0, Math.min(100, ramPct))) / 100;

  return (
    <div className="visor-hud-layer" aria-hidden="true">
      {/* Top Heading Compass Bar */}
      <div className="visor-compass">
        <div
          className="visor-compass-track"
          style={{ transform: `translateX(${(-effectiveX * 60).toFixed(1)}px)` }}
        >
          <span>270° W</span>
          <span>•</span>
          <span>315° NW</span>
          <span>•</span>
          <span className="visor-hdg-active">{String(headingDeg).padStart(3, '0')}°</span>
          <span>•</span>
          <span>045° NE</span>
          <span>•</span>
          <span>090° E</span>
        </div>
      </div>

      {/* Left Curved Telemetry Arc (Power & CPU) */}
      <svg className="visor-arc left" viewBox="0 0 120 320">
        <path
          d="M 100 30 Q 26 160 100 290"
          fill="none"
          stroke="rgba(56,232,255,0.16)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M 100 30 Q 26 160 100 290"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={leftDash}
          strokeDashoffset={leftOffset}
        />
        <text x="12" y="154" fill="#38e8ff" fontSize="11" fontWeight="700">
          PWR {batteryPct}%
        </text>
        <text x="12" y="172" fill="#cbd5e1" fontSize="9.5">
          CPU {cpuPct}%
        </text>
      </svg>

      {/* Right Curved Telemetry Arc (RAM & Neural Link) */}
      <svg className="visor-arc right" viewBox="0 0 120 320">
        <path
          d="M 20 30 Q 94 160 20 290"
          fill="none"
          stroke="rgba(56,232,255,0.16)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M 20 30 Q 94 160 20 290"
          fill="none"
          stroke="#38e8ff"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={leftDash}
          strokeDashoffset={rightOffset}
        />
        <text x="58" y="154" fill="#38e8ff" fontSize="11" fontWeight="700">
          RAM {ramPct}%
        </text>
        <text x="48" y="172" fill="#cbd5e1" fontSize="9.5">
          {cloudOnline ? 'LINK OK' : 'SYNC'} • {PERSONA_MAP[persona].shortLabel.toUpperCase()}
        </text>
      </svg>

      {/* Bottom Corner Mark 42 Vignette Frame */}
      <div className="visor-corner-tag">
        MARK XLII VISOR • {theme.toUpperCase()}
      </div>
    </div>
  );
}
