import { useEffect, useRef, useState } from 'react';
import { Bug, Eraser, Hand, PenTool, Sparkles, X } from 'lucide-react';
import { HAND_CONNECTIONS } from '../services/handTrackingEngine';
import type { HandTelemetryFrame, VisualCapture } from '../types/jarvis';

interface HandTrackingOverlayProps {
  active: boolean;
  loading: boolean;
  dualActive: boolean;
  airDrawMode: boolean;
  telemetry: HandTelemetryFrame | null;
  onToggleAirDraw: () => void;
  onSolveAirDraw: (capture: VisualCapture) => void;
  onStopTracking: () => void;
  captureFnRef?: { current: (() => VisualCapture | null) | null };
}

/**
 * Stealth Hand Tracking Overlay:
 * - ZERO hand skeleton, dots, or webcam preview over the front of the screen by default (`showDebug = false`).
 * - Tiny unobtrusive corner status pill + optional Air-Draw glowing ink canvas + opt-in Debug toggle.
 */
export function HandTrackingOverlay({
  active,
  loading,
  dualActive,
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
  // CRITICAL: Stealth invisible hand tracking by default (NEVER show hand on screen unless Debug clicked)
  const [showHandSkeleton, setShowHandSkeleton] = useState(false);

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

  useEffect(() => {
    if (!active) return;

    // Debug Hand Skeleton ONLY draws when user explicitly enables Debug mode
    const skCanvas = skeletonCanvasRef.current;
    const skCtx = skCanvas?.getContext('2d');
    if (skCanvas && skCtx) {
      skCtx.clearRect(0, 0, skCanvas.width, skCanvas.height);

      if (showHandSkeleton) {
        const accent =
          getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffae34';
        const hands = telemetry?.hands || [];

        for (const lmList of hands) {
          skCtx.strokeStyle = telemetry?.gesture === 'TWO_HAND_EXPLODE' ? '#38e8ff' : accent;
          skCtx.lineWidth = 2;
          skCtx.shadowColor = skCtx.strokeStyle;
          skCtx.shadowBlur = 8;

          for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
            const a = lmList[aIdx];
            const b = lmList[bIdx];
            if (!a || !b) continue;
            skCtx.beginPath();
            skCtx.moveTo(a.x * skCanvas.width, a.y * skCanvas.height);
            skCtx.lineTo(b.x * skCanvas.width, b.y * skCanvas.height);
            skCtx.stroke();
          }

          for (let i = 0; i < lmList.length; i++) {
            const pt = lmList[i]!;
            skCtx.beginPath();
            skCtx.arc(pt.x * skCanvas.width, pt.y * skCanvas.height, 3, 0, Math.PI * 2);
            skCtx.fillStyle = '#ffffff';
            skCtx.fill();
          }
        }
        skCtx.shadowBlur = 0;
      }
    }

    // Air-Draw holographic ink layer (renders strokes cleanly with zero skeleton overlay!)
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
  }, [active, airDrawMode, showHandSkeleton, telemetry]);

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

  const statusText = loading
    ? 'Linking Optics...'
    : dualActive
      ? 'Hand Control (Front + Side)'
      : 'Hand Control (Front)';

  return (
    <>
      <canvas ref={drawCanvasRef} className="hand-overlay-canvas" aria-hidden="true" />
      {showHandSkeleton && (
        <canvas ref={skeletonCanvasRef} className="hand-overlay-canvas" aria-hidden="true" />
      )}

      {/* Whisper-thin corner stealth pill — zero center clutter, zero hand skeleton over globe */}
      <div className="hand-stealth-pill liquid-glass">
        <span className="hand-stealth-status">
          <span className="dot" style={{ width: 6, height: 6 }} />
          <Hand size={12} style={{ color: 'var(--accent)' }} />
          <span>{statusText}</span>
        </span>

        <button
          type="button"
          className={`btn-pill${airDrawMode ? ' on' : ''}`}
          style={{ fontSize: 10.5, padding: '3px 8px' }}
          onClick={onToggleAirDraw}
        >
          <PenTool size={11} /> Air-Draw
        </button>

        <button
          type="button"
          className={`btn-pill${showHandSkeleton ? ' on' : ''}`}
          style={{ fontSize: 10.5, padding: '3px 8px' }}
          onClick={() => setShowHandSkeleton((v) => !v)}
          title="Optional hand skeleton visualizer (off by default)"
        >
          <Bug size={11} /> Debug
        </button>

        {hasInk && (
          <>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 10.5, padding: '3px 8px' }}
              onClick={clearInk}
            >
              <Eraser size={11} />
            </button>
            <button
              type="button"
              className="btn-pill on"
              style={{ fontSize: 10.5, padding: '3px 8px' }}
              onClick={handleSolveInk}
            >
              <Sparkles size={11} /> Solve
            </button>
          </>
        )}

        <button
          type="button"
          className="btn-pill danger"
          style={{ fontSize: 10.5, padding: '3px 7px' }}
          onClick={onStopTracking}
          title="Stop Hand Control & release cameras"
          aria-label="Stop Hand Tracking"
        >
          <X size={11} />
        </button>
      </div>
    </>
  );
}
