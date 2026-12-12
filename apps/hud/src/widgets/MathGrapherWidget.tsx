import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Plus, RotateCcw, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { evaluateSafeMath } from './CalculatorWidget';

interface MathGrapherWidgetProps {
  initialEquation?: string;
}

const CURVE_COLORS = ['#f5b841', '#10e898', '#38bdf8', '#ec4899'];

export function MathGrapherWidget({ initialEquation }: MathGrapherWidgetProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [equations, setEquations] = useState<string[]>(() =>
    initialEquation ? [initialEquation] : ['x^2 - 4', '2*x + 1']
  );
  const [draft, setDraft] = useState('');
  const [scalePx, setScalePx] = useState(26);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef({ active: false, sx: 0, sy: 0, ox: 0, oy: 0 });

  useEffect(() => {
    if (!initialEquation || !initialEquation.trim()) return;
    setEquations((prev) =>
      prev.includes(initialEquation.trim()) ? prev : [initialEquation.trim(), ...prev.slice(0, 3)]
    );
  }, [initialEquation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#04070f';
    ctx.fillRect(0, 0, w, h);

    const ox = w / 2 + pan.x;
    const oy = h / 2 + pan.y;

    // Grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    const step = scalePx;
    for (let x = ox % step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = oy % step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, oy);
    ctx.lineTo(w, oy);
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, h);
    ctx.stroke();

    // Curves
    equations.forEach((eq, idx) => {
      const clean = eq.replace(/^y\s*=\s*/i, '').trim();
      if (!clean) return;
      const color = CURVE_COLORS[idx % CURVE_COLORS.length]!;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 6;
      ctx.beginPath();

      let started = false;
      let prevPy = 0;

      for (let px = 0; px <= w; px += 1.5) {
        const x = (px - ox) / scalePx;
        try {
          const y = evaluateSafeMath(clean, x);
          if (!Number.isFinite(y) || Math.abs(y) > 200) {
            started = false;
            continue;
          }
          const py = oy - y * scalePx;
          if (!started || Math.abs(py - prevPy) > h * 0.75) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
          prevPy = py;
        } catch {
          started = false;
        }
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    });
  }, [equations, scalePx, pan]);

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.ox + (e.clientX - dragRef.current.sx),
      y: dragRef.current.oy + (e.clientY - dragRef.current.sy),
    });
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <canvas
        ref={canvasRef}
        width={300}
        height={190}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          width: '100%',
          height: 175,
          borderRadius: 12,
          border: '1px solid rgba(var(--accent-rgb), 0.35)',
          cursor: 'grab',
          touchAction: 'none',
        }}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="hw-btn" onClick={() => setScalePx((s) => Math.min(80, s + 6))} title="Zoom In">
            <ZoomIn size={12} />
          </button>
          <button type="button" className="hw-btn" onClick={() => setScalePx((s) => Math.max(8, s - 6))} title="Zoom Out">
            <ZoomOut size={12} />
          </button>
          <button type="button" className="hw-btn" onClick={() => { setPan({ x: 0, y: 0 }); setScalePx(26); }} title="Reset View">
            <RotateCcw size={12} />
          </button>
        </div>
        <span style={{ fontSize: 10, color: 'var(--muted)' }}>Drag canvas to pan</span>
      </div>

      <form
        style={{ display: 'flex', gap: 5 }}
        onSubmit={(e) => {
          e.preventDefault();
          const eq = draft.trim();
          if (!eq) return;
          setEquations((prev) => [...prev.slice(0, 3), eq]);
          setDraft('');
        }}
      >
        <input
          className="field"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add f(x), e.g. sin(x)*2 or x^3 - 3x"
          style={{ fontSize: 12, padding: '5px 8px' }}
        />
        <button type="submit" className="btn-pill on" style={{ padding: '4px 10px' }}>
          <Plus size={13} />
        </button>
      </form>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {equations.map((eq, i) => (
          <span
            key={`${eq}_${i}`}
            className="tele-chip"
            style={{
              borderColor: CURVE_COLORS[i % CURVE_COLORS.length],
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            y = {eq}
            <button
              type="button"
              onClick={() => setEquations((prev) => prev.filter((_, idx) => idx !== i))}
              style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', padding: 0 }}
              aria-label="Remove equation"
            >
              <Trash2 size={10} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
