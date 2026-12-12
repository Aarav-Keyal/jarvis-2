import { useEffect, useRef, useState } from 'react';
import { THEMES } from '../config/themes';
import type { CoreState, ThemeId, UiMode } from '../types/jarvis';
import { audioAnalyzer } from './audioAnalyzer';
import { HolographicSphereEngine } from './sphereEngine';

interface HolographicSphereProps {
  theme: ThemeId;
  coreState: CoreState;
  uiMode: UiMode;
  shockwaveKey?: number;
  interactiveCore?: boolean;
  onTapCore?: () => void;
}

/**
 * Full-Viewport Fixed 3D Iron Man Holographic Sphere Background (`100vw x 100dvh`, z-index: 0).
 * Zero circular clipping masks, zero container boxes. Includes an invisible center hit target
 * in Speaking Mode so tapping the glowing sphere toggles Push-to-Talk or interrupts speech.
 */
export function HolographicSphere({
  theme,
  coreState,
  uiMode,
  shockwaveKey = 0,
  interactiveCore = true,
  onTapCore,
}: HolographicSphereProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitTargetRef = useRef<HTMLButtonElement | null>(null);
  const engineRef = useRef<HolographicSphereEngine | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Initialize Full-Viewport Three.js Engine once
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let engine: HolographicSphereEngine | null = null;
    try {
      engine = new HolographicSphereEngine(el, theme, uiMode, {
        onCoreScreenProjection: ({ x, y, radiusPx }) => {
          const btn = hitTargetRef.current;
          if (!btn) return;
          const size = Math.round(radiusPx * 1.75);
          btn.style.left = `${x.toFixed(1)}px`;
          btn.style.top = `${y.toFixed(1)}px`;
          btn.style.width = `${size}px`;
          btn.style.height = `${size}px`;
        },
      });
      engineRef.current = engine;
      setWebglFailed(false);
    } catch {
      setWebglFailed(true);
    }

    const handlePointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const nx = (e.clientX / w - 0.5) * 2;
      const ny = (e.clientY / h - 0.5) * 2;
      engineRef.current?.setPointer(nx, ny);
    };

    const handleHandSpin = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          dx: number;
          dy: number;
          depthDelta?: number;
          ringExpand?: number;
          dRoll?: number;
        }>
      ).detail;
      if (detail) {
        engineRef.current?.applyHandRotation(
          detail.dx,
          detail.dy,
          detail.depthDelta ?? 0,
          detail.ringExpand ?? 0,
          detail.dRoll ?? 0
        );
      }
    };

    const handleHandPulse = (e: Event) => {
      const intensity = (e as CustomEvent<{ intensity?: number }>).detail?.intensity ?? 0.85;
      engineRef.current?.triggerKineticPulse(intensity);
    };

    const handleHandReset = () => {
      engineRef.current?.resetOrientation();
    };

    const handleHandBrake = () => {
      engineRef.current?.brakeRotation();
    };

    const handleHandPunch = () => {
      engineRef.current?.applyPunchShockwave();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('jarvis:sphere-spin', handleHandSpin);
    window.addEventListener('jarvis:sphere-reset', handleHandReset);
    window.addEventListener('jarvis:sphere-brake', handleHandBrake);
    window.addEventListener('jarvis:sphere-punch', handleHandPunch);
    window.addEventListener('jarvis:sphere-pulse', handleHandPulse);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('jarvis:sphere-spin', handleHandSpin);
      window.removeEventListener('jarvis:sphere-reset', handleHandReset);
      window.removeEventListener('jarvis:sphere-brake', handleHandBrake);
      window.removeEventListener('jarvis:sphere-punch', handleHandPunch);
      window.removeEventListener('jarvis:sphere-pulse', handleHandPulse);
      engine?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    engineRef.current?.setCoreState(coreState);
  }, [coreState]);

  useEffect(() => {
    engineRef.current?.setUiMode(uiMode);
  }, [uiMode]);

  useEffect(() => {
    if (shockwaveKey > 0) {
      engineRef.current?.triggerShockwave();
    }
  }, [shockwaveKey]);

  // 2D Canvas fallback only if WebGL fails completely
  useEffect(() => {
    if (!webglFailed) return;
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#020306';
      ctx.fillRect(0, 0, w, h);

      t += 0.016;
      const frame = audioAnalyzer.sampleTelemetry(
        coreState === 'speaking',
        coreState === 'listening',
        t
      );
      const palette = THEMES[theme] ?? THEMES.gold;
      const dim = uiMode === 'texting' ? 0.28 : 1.0;
      const cx = w * 0.5;
      const cy = uiMode === 'texting' ? h * 0.34 : h * 0.44;
      const R = Math.min(w, h) * 0.22 * (1 + frame.level * 0.14);

      const grad = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 2.2);
      grad.addColorStop(0, `rgba(${palette.accentRgb}, ${0.5 * dim})`);
      grad.addColorStop(0.45, `rgba(${palette.accent2Rgb}, ${0.2 * dim})`);
      grad.addColorStop(1, 'rgba(2,3,6,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(${palette.accentRgb}, ${0.65 * dim})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.15, t * 0.5, t * 0.5 + Math.PI * 1.35);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${palette.accent2Rgb}, ${0.5 * dim})`;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.35, -t * 0.35, -t * 0.35 + Math.PI * 1.25);
      ctx.stroke();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [webglFailed, theme, coreState, uiMode]);

  return (
    <>
      <div className="jarvis-canvas-layer" aria-hidden="true">
        {!webglFailed ? (
          <div ref={hostRef} style={{ width: '100%', height: '100%' }} />
        ) : (
          <canvas ref={fallbackCanvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        )}
      </div>

      {interactiveCore && uiMode === 'speaking' && onTapCore && (
        <button
          ref={hitTargetRef}
          type="button"
          className="core-click-target"
          onClick={onTapCore}
          title="Tap J.A.R.V.I.S. Neural Core to Speak or Interrupt"
          aria-label="Tap J.A.R.V.I.S. Neural Core to Speak or Interrupt"
        />
      )}
    </>
  );
}
