import { useEffect, useRef, useState } from 'react';
import { Eraser, Hand, PenTool, Sparkles, X } from 'lucide-react';
import { HAND_CONNECTIONS } from '../services/handTrackingEngine';
import type { HandTelemetryFrame, VisualCapture } from '../types/jarvis';

interface HandTrackingOverlayProps {
  active: boolean;
  loading: boolean;
  airDrawMode: boolean;
  telemetry: HandTelemetryFrame | null;
  onToggleAirDraw: () => void;
  onSolveAirDraw: (capture: VisualCapture) => void;
  onStopTracking: () => void;
  captureFnRef?: { current: (() => VisualCapture | null) | null };
}

const GESTURE_LABELS: Record<string, string> = {
  NONE: 'SCANNING HANDS',
  PINCH_GRAB: 'PINCH ROTATE',
  TWO_HAND_EXPLODE: 'TWO-HAND EXPLODE',
  FIST_REASSEMBLE: 'FIST REASSEMBLE',
  AIR_DRAW: 'AIR-DRAW ACTIVE',
  PEACE_LIFT: 'PEACE SIGN (PEN UP)',
  PALM_FLICK: 'PALM SWIPE',
};

export function HandTrackingOverlay({
  active,
  loading,
  airDrawMode,
  telemetry,
  onToggleAirDraw,
  onSolveAirDraw,
  onStopTracking,
  captureFnRef,
}: HandTrackingOverlayProps) {
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevInkRef = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);

  // Sync canvas sizes cleanly to window viewport
  useEffect(() => {
    if (!active) {
      prevInkRef.current = null;
      setHasInk(false);
      return;
    }

    const resizeCanvases = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (const canvas of [skeletonCanvasRef.current, drawCanvasRef.current]) {
        if (!canvas) continue;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
      }
    };

    resizeCanvases();
    window.addEventListener('resize', resizeCanvases);
    return () => window.removeEventListener('resize', resizeCanvases);
  }, [active]);

  // Draw glowing Stark hand skeleton + Air-Draw holographic ink every telemetry frame
  useEffect(() => {
    if (!active) return;

    const skCanvas = skeletonCanvasRef.current;
    const skCtx = skCanvas?.getContext('2d');
    if (skCanvas && skCtx) {
      skCtx.clearRect(0, 0, skCanvas.width, skCanvas.height);

      const accent =
        getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffae34';

      const hands = telemetry?.hands || [];
      for (const lmList of hands) {
        // Bone lines
        skCtx.strokeStyle =
          telemetry?.gesture === 'TWO_HAND_EXPLODE'
            ? '#38e8ff'
            : telemetry?.gesture === 'AIR_DRAW'
              ? '#22d3ee'
              : accent;
        skCtx.lineWidth = 2;
        skCtx.shadowColor = skCtx.strokeStyle;
        skCtx.shadowBlur = 10;

        for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
          const a = lmList[aIdx];
          const b = lmList[bIdx];
          if (!a || !b) continue;
          skCtx.beginPath();
          skCtx.moveTo(a.x * skCanvas.width, a.y * skCanvas.height);
          skCtx.lineTo(b.x * skCanvas.width, b.y * skCanvas.height);
          skCtx.stroke();
        }

        // Joint nodes & glowing fingertip reticles
        const tips = new Set([4, 8, 12, 16, 20]);
        for (let i = 0; i < lmList.length; i++) {
          const pt = lmList[i]!;
          const px = pt.x * skCanvas.width;
          const py = pt.y * skCanvas.height;
          skCtx.beginPath();
          skCtx.arc(px, py, tips.has(i) ? 5.5 : 2.5, 0, Math.PI * 2);
          skCtx.fillStyle = tips.has(i) ? '#ffffff' : skCtx.strokeStyle;
          skCtx.fill();

          if (i === 4 || i === 8) {
            skCtx.beginPath();
            skCtx.arc(px, py, 10, 0, Math.PI * 2);
            skCtx.strokeStyle = 'rgba(255,255,255,0.45)';
            skCtx.lineWidth = 1.2;
            skCtx.stroke();
          }
        }
      }

      // Draw holographic tension beam between hands during TWO_HAND_EXPLODE
      if (hands.length >= 2 && telemetry?.gesture === 'TWO_HAND_EXPLODE') {
        const idx0 = hands[0]?.[8];
        const idx1 = hands[1]?.[8];
        if (idx0 && idx1) {
          const x0 = idx0.x * skCanvas.width;
          const y0 = idx0.y * skCanvas.height;
          const x1 = idx1.x * skCanvas.width;
          const y1 = idx1.y * skCanvas.height;

          skCtx.beginPath();
          skCtx.setLineDash([6, 6]);
          skCtx.moveTo(x0, y0);
          skCtx.lineTo(x1, y1);
          skCtx.strokeStyle = '#38e8ff';
          skCtx.lineWidth = 2.4;
          skCtx.stroke();
          skCtx.setLineDash([]);

          const pct = Math.round((telemetry.explodeValue ?? 0) * 100);
          skCtx.font = '700 12px Inter, system-ui, sans-serif';
          skCtx.fillStyle = '#e0f7ff';
          skCtx.fillText(`EXPLODE ${pct}%`, (x0 + x1) * 0.5 - 38, (y0 + y1) * 0.5 - 10);
        }
      }
      skCtx.shadowBlur = 0;
    }

    // Air-Draw holographic ink layer
    const drawCanvas = drawCanvasRef.current;
    const drawCtx = drawCanvas?.getContext('2d');
    if (drawCanvas && drawCtx) {
      if (airDrawMode && telemetry?.gesture === 'AIR_DRAW' && telemetry.airDrawPoint) {
        const px = telemetry.airDrawPoint.x * drawCanvas.width;
        const py = telemetry.airDrawPoint.y * drawCanvas.height;
        const prev = prevInkRef.current;

        drawCtx.strokeStyle = '#38e8ff';
        drawCtx.lineWidth = 5;
        drawCtx.lineCap = 'round';
        drawCtx.lineJoin = 'round';
        drawCtx.shadowColor = '#38e8ff';
        drawCtx.shadowBlur = 14;

        drawCtx.beginPath();
        if (prev) {
          drawCtx.moveTo(prev.x, prev.y);
          drawCtx.lineTo(px, py);
        } else {
          drawCtx.moveTo(px, py);
          drawCtx.lineTo(px + 0.5, py + 0.5);
        }
        drawCtx.stroke();
        drawCtx.shadowBlur = 0;
        prevInkRef.current = { x: px, y: py };
        setHasInk(true);
      } else {
        prevInkRef.current = null;
      }
    }
  }, [active, airDrawMode, telemetry]);

  if (!active && !loading) return null;

  const clearInk = () => {
    const c = drawCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
    prevInkRef.current = null;
    setHasInk(false);
  };

  const captureInk = (): VisualCapture | null => {
    const c = drawCanvasRef.current;
    if (!c || !hasInk) return null;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = Math.min(1280, c.width);
    exportCanvas.height = Math.min(800, c.height);
    const eCtx = exportCanvas.getContext('2d');
    if (!eCtx) return null;

    eCtx.fillStyle = '#060912';
    eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    eCtx.drawImage(c, 0, 0, exportCanvas.width, exportCanvas.height);

    const dataUrl = exportCanvas.toDataURL('image/jpeg', 0.9);
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) return null;
    return {
      base64,
      mime: 'image/jpeg',
      source: 'screen',
      width: exportCanvas.width,
      height: exportCanvas.height,
      capturedVia: 'air-draw',
    };
  };

  if (captureFnRef) {
    captureFnRef.current = captureInk;
  }

  const handleSolveInk = () => {
    const cap = captureInk();
    if (cap) onSolveAirDraw(cap);
  };

  const gestureKey = telemetry?.gesture || 'NONE';
  const badgeText = loading
    ? 'INITIALIZING MEDIAPIPE...'
    : gestureKey === 'TWO_HAND_EXPLODE' && telemetry?.explodeValue !== null && telemetry?.explodeValue !== undefined
      ? `TWO-HAND EXPLODE ${Math.round(telemetry.explodeValue * 100)}%`
      : GESTURE_LABELS[gestureKey] || 'HAND TRACKING LIVE';

  return (
    <>
      <canvas ref={drawCanvasRef} className="hand-overlay-canvas" aria-hidden="true" />
      <canvas ref={skeletonCanvasRef} className="hand-overlay-canvas" aria-hidden="true" />

      <div className="hand-control-bar liquid-glass">
        <span className="hand-live-badge">
          <Hand size={13} style={{ color: 'var(--accent)' }} />
          <span>{badgeText}</span>
        </span>

        <button
          type="button"
          className={`btn-pill${airDrawMode ? ' on' : ''}`}
          style={{ fontSize: 11, padding: '4px 10px' }}
          onClick={onToggleAirDraw}
        >
          <PenTool size={12} /> Air-Draw
        </button>

        {hasInk && (
          <>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 11, padding: '4px 9px' }}
              onClick={clearInk}
            >
              <Eraser size={12} /> Clear
            </button>
            <button
              type="button"
              className="btn-pill on"
              style={{ fontSize: 11, padding: '4px 10px' }}
              onClick={handleSolveInk}
            >
              <Sparkles size={12} /> Solve Air-Draw
            </button>
          </>
        )}

        <button
          type="button"
          className="btn-pill danger"
          style={{ fontSize: 11, padding: '4px 9px' }}
          onClick={onStopTracking}
        >
          <X size={12} /> Stop Camera
        </button>
      </div>
    </>
  );
}
