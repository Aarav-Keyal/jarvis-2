import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Eraser, Grid, Sparkles, Trash2, Undo2 } from 'lucide-react';
import type { VisualCapture } from '../types/jarvis';

interface WhiteboardWidgetProps {
  onAskSketch: (capture: VisualCapture) => void;
}

const INK_COLORS = ['#f5b841', '#10e898', '#38bdf8', '#ec4899', '#ffffff'];

export function WhiteboardWidget({ onAskSketch }: WhiteboardWidgetProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  const [ink, setInk] = useState('#f5b841');
  const [size, setSize] = useState(3);
  const [eraser, setEraser] = useState(false);
  const [showGrid, setShowGrid] = useState(true);

  const paintBackground = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#04070e';
    ctx.fillRect(0, 0, w, h);
    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 20; x < w; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 20; y < h; y += 20) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    paintBackground(ctx, canvas.width, canvas.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getLocalPt = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const handleDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    historyRef.current = [...historyRef.current.slice(-14), ctx.getImageData(0, 0, canvas.width, canvas.height)];
    drawingRef.current = true;
    lastPtRef.current = getLocalPt(e);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const next = getLocalPt(e);

    ctx.strokeStyle = eraser ? '#04070e' : ink;
    ctx.lineWidth = eraser ? size * 4 : size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    lastPtRef.current = next;
  };

  const handleUp = (e: PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = false;
    lastPtRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const prev = historyRef.current.pop();
    if (canvas && ctx && prev) {
      ctx.putImageData(prev, 0, 0);
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    historyRef.current = [...historyRef.current.slice(-14), ctx.getImageData(0, 0, canvas.width, canvas.height)];
    paintBackground(ctx, canvas.width, canvas.height);
  };

  const handleAsk = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    onAskSketch({
      base64: dataUrl.split(',')[1] || '',
      mime: 'image/jpeg',
      source: 'camera',
      width: canvas.width,
      height: canvas.height,
      capturedVia: 'Whiteboard Sketch',
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <canvas
        ref={canvasRef}
        width={340}
        height={210}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        style={{
          width: '100%',
          height: 185,
          borderRadius: 12,
          border: '1px solid rgba(var(--accent-rgb), 0.35)',
          touchAction: 'none',
          cursor: 'crosshair',
        }}
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {INK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setInk(c);
                setEraser(false);
              }}
              style={{
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: c,
                border: !eraser && ink === c ? '2px solid #fff' : '1px solid rgba(255,255,255,0.3)',
                cursor: 'pointer',
              }}
              aria-label={`Color ${c}`}
            />
          ))}
          <input
            type="range"
            min={2}
            max={8}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            style={{ width: 52 }}
            title="Stroke Size"
          />
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`hw-btn${eraser ? ' on' : ''}`}
            onClick={() => setEraser((v) => !v)}
            title="Eraser"
          >
            <Eraser size={12} />
          </button>
          <button
            type="button"
            className={`hw-btn${showGrid ? ' on' : ''}`}
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle Grid (applied on Clear)"
          >
            <Grid size={12} />
          </button>
          <button type="button" className="hw-btn" onClick={handleUndo} title="Undo">
            <Undo2 size={12} />
          </button>
          <button type="button" className="hw-btn" onClick={handleClear} title="Clear">
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      <button
        type="button"
        className="btn-pill on"
        style={{ justifyContent: 'center', fontSize: 11.5 }}
        onClick={handleAsk}
      >
        <Sparkles size={13} /> Ask J.A.R.V.I.S. About This Sketch
      </button>
    </div>
  );
}
