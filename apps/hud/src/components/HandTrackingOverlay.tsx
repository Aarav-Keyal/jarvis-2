import { useEffect, useRef, useState } from 'react';
import { Bug, CheckCircle2, Eraser, FlaskConical, Hand, PenTool, Sparkles, X } from 'lucide-react';
import { HAND_CONNECTIONS } from '../services/handTrackingEngine';
import type { HandGestureType, HandTelemetryFrame, VisualCapture } from '../types/jarvis';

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

function formatGestureBadge(t: HandTelemetryFrame | null): string {
  if (!t || t.handsCount === 0) return 'Show Hand';
  if (t.actionLabel) return t.actionLabel;
  if (t.punchImpulse) return '💥 PUNCH SHOCKWAVE';
  switch (t.gesture) {
    case 'FIST':
      return '✊ FIST · PUNCH';
    case 'OPEN_PALM':
      return '🖐️ PAPER · ORBIT';
    case 'OK_SIGN':
      return '👌 OK · GOOD';
    case 'PINCH_GRAB':
      return '🤏 PINCH ORBIT';
    case 'PEACE_SIGN':
      return '✌ PEACE';
    case 'THUMBS_UP':
      return '👍 THUMBS UP';
    case 'INDEX_POINT':
      return '☝️ POINT';
    case 'TWO_HAND_EXPLODE':
      return `👐 TWO-HAND SPREAD ${Math.round((t.explodeValue ?? 0) * 100)}%`;
    case 'PALM_FLICK':
      return '👋 PALM SWIPE';
    default:
      return t.pose !== 'NONE' ? t.pose.replace(/_/g, ' ') : 'HAND DETECTED';
  }
}

/**
 * Stealth Hand Tracking Overlay (Mark IV.2):
 * - ZERO hand skeleton / camera video over the front of the screen by default.
 * - Bottom-left corner pill shows live recognized pose + optional 🧪 Calibration Test Card.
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
  const [showHandSkeleton, setShowHandSkeleton] = useState(false);
  const [showTestCard, setShowTestCard] = useState(false);
  const [testedPoses, setTestedPoses] = useState<Partial<Record<HandGestureType, boolean>>>({});

  useEffect(() => {
    if (!active) {
      prevInkRef.current = null;
      setHasInk(false);
      setTestedPoses({});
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
    if (!active || !telemetry) return;

    if (
      telemetry.gesture === 'FIST' ||
      telemetry.gesture === 'PUNCH_IMPULSE' ||
      telemetry.gesture === 'OPEN_PALM' ||
      telemetry.gesture === 'OK_SIGN'
    ) {
      const normKey: HandGestureType =
        telemetry.gesture === 'PUNCH_IMPULSE' ? 'FIST' : telemetry.gesture;
      setTestedPoses((prev) => (prev[normKey] ? prev : { ...prev, [normKey]: true }));
    }

    const skCanvas = skeletonCanvasRef.current;
    const skCtx = skCanvas?.getContext('2d');
    if (skCanvas && skCtx) {
      skCtx.clearRect(0, 0, skCanvas.width, skCanvas.height);

      if (showHandSkeleton) {
        const accent =
          getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffae34';
        for (const lmList of telemetry.hands) {
          skCtx.strokeStyle = telemetry.gesture === 'TWO_HAND_EXPLODE' ? '#38e8ff' : accent;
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

          for (const pt of lmList) {
            skCtx.beginPath();
            skCtx.arc(pt.x * skCanvas.width, pt.y * skCanvas.height, 3, 0, Math.PI * 2);
            skCtx.fillStyle = '#ffffff';
            skCtx.fill();
          }
        }
        skCtx.shadowBlur = 0;
      }
    }

    // Air-Draw holographic ink layer
    const drawCanvas = drawCanvasRef.current;
    const drawCtx = drawCanvas?.getContext('2d');
    if (drawCanvas && drawCtx) {
      if (airDrawMode && telemetry.gesture === 'INDEX_POINT' && telemetry.airDrawPoint) {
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

  const camTag =
    telemetry?.activeCameraRole === 'both'
      ? '[F+S]'
      : telemetry?.activeCameraRole === 'side'
        ? '[S]'
        : telemetry?.activeCameraRole === 'front'
          ? '[F]'
          : '';

  const gestureBadge = loading
    ? '⏳ Initializing Hand AI...'
    : telemetry && telemetry.handsCount > 0
      ? `${formatGestureBadge(telemetry)} ${camTag}`
      : `Hand AI LIVE ${dualActive ? '(Front+Side)' : '(Front)'} · Show Hand`;

  const fingers = telemetry?.fingersExtended || {
    thumb: false,
    index: false,
    middle: false,
    ring: false,
    pinky: false,
  };

  return (
    <>
      <canvas ref={drawCanvasRef} className="hand-overlay-canvas" aria-hidden="true" />
      {showHandSkeleton && (
        <canvas ref={skeletonCanvasRef} className="hand-overlay-canvas" aria-hidden="true" />
      )}

      {/* Optional Compact Corner Gesture Calibration Card (NEVER blocks center globe!) */}
      {showTestCard && (
        <div className="hand-calib-card liquid-glass-warm">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--accent)', letterSpacing: 0.7 }}>
              6-DOF SPATIAL ENGINE ({telemetry?.activeCameraRole.toUpperCase() || 'IDLE'})
            </span>
            <button
              type="button"
              className="hw-btn"
              onClick={() => setShowTestCard(false)}
              aria-label="Close Calibration Card"
            >
              <X size={11} />
            </button>
          </div>

          <div className="calib-grammar-pill">
            1,500+ Spatial Gestures Active • Mask {telemetry?.fingerBitmaskLabel ?? '0b00000'}
          </div>

          <div className="calib-fingers-row">
            {(
              [
                ['T', fingers.thumb],
                ['I', fingers.index],
                ['M', fingers.middle],
                ['R', fingers.ring],
                ['P', fingers.pinky],
              ] as Array<[string, boolean]>
            ).map(([lbl, ext]) => (
              <div key={lbl} className={`calib-finger-bar${ext ? ' ext' : ''}`}>
                <span className="calib-finger-fill" />
                <span>{lbl}</span>
              </div>
            ))}
          </div>

          <div style={{ fontSize: 10, color: 'var(--muted)', display: 'flex', justifyContent: 'space-between' }}>
            <span>roll: {telemetry?.rollDeg ?? 0}°</span>
            <span>face: {telemetry?.palmFacing ?? '—'}</span>
            <span>traj: {telemetry?.trajectory ?? 'IDLE'}</span>
          </div>

          <div className="calib-signature-line" title={telemetry?.signature || ''}>
            {telemetry?.signature || 'RIGHT:NONE:IDLE@GLOBE_CORE'}
          </div>

          <div className="calib-check-row">
            <span className={`calib-check${testedPoses.FIST ? ' ok' : ''}`}>
              <CheckCircle2 size={11} /> ✊ Punch
            </span>
            <span className={`calib-check${testedPoses.OPEN_PALM ? ' ok' : ''}`}>
              <CheckCircle2 size={11} /> 🖐️ Paper
            </span>
            <span className={`calib-check${testedPoses.OK_SIGN ? ' ok' : ''}`}>
              <CheckCircle2 size={11} /> 👌 Good
            </span>
          </div>
        </div>
      )}

      {/* Whisper-thin corner stealth status pill */}
      <div className="hand-stealth-pill liquid-glass">
        <span className={`hand-stealth-status${telemetry && telemetry.handsCount > 0 ? ' active' : ''}`}>
          <span className="dot" style={{ width: 6, height: 6 }} />
          <Hand size={12} style={{ color: 'var(--accent)' }} />
          <span>{gestureBadge}</span>
        </span>

        <button
          type="button"
          className={`btn-pill${airDrawMode ? ' on' : ''}`}
          style={{ fontSize: 10, padding: '3px 7px' }}
          onClick={onToggleAirDraw}
        >
          <PenTool size={11} /> Air-Draw
        </button>

        <button
          type="button"
          className={`btn-pill${showTestCard ? ' on' : ''}`}
          style={{ fontSize: 10, padding: '3px 7px' }}
          onClick={() => setShowTestCard((v) => !v)}
          title="Live Gesture Calibration & Finger Readout"
        >
          <FlaskConical size={11} /> Test
        </button>

        <button
          type="button"
          className={`btn-pill${showHandSkeleton ? ' on' : ''}`}
          style={{ fontSize: 10, padding: '3px 7px' }}
          onClick={() => setShowHandSkeleton((v) => !v)}
          title="Optional hand skeleton overlay"
        >
          <Bug size={11} /> Debug
        </button>

        {hasInk && (
          <>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 10, padding: '3px 7px' }}
              onClick={clearInk}
            >
              <Eraser size={11} />
            </button>
            <button
              type="button"
              className="btn-pill on"
              style={{ fontSize: 10, padding: '3px 7px' }}
              onClick={handleSolveInk}
            >
              <Sparkles size={11} /> Solve
            </button>
          </>
        )}

        <button
          type="button"
          className="btn-pill danger"
          style={{ fontSize: 10, padding: '3px 7px' }}
          onClick={onStopTracking}
          title="Stop Hand AI & release cameras"
          aria-label="Stop Hand Tracking"
        >
          <X size={11} />
        </button>
      </div>
    </>
  );
}
