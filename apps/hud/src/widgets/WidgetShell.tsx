import { useRef, type PointerEvent, type ReactNode } from 'react';
import { Minimize2, Maximize2, X } from 'lucide-react';
import type { WidgetId } from '../types/jarvis';

interface WidgetShellProps {
  id: WidgetId;
  title: string;
  icon: ReactNode;
  minimized: boolean;
  x: number;
  y: number;
  zIndex: number;
  width?: number;
  onFocus: (id: WidgetId) => void;
  onMove: (id: WidgetId, x: number, y: number) => void;
  onToggleMinimize: (id: WidgetId) => void;
  onClose: (id: WidgetId) => void;
  children: ReactNode;
}

export function WidgetShell({
  id,
  title,
  icon,
  minimized,
  x,
  y,
  zIndex,
  width = 310,
  onFocus,
  onMove,
  onToggleMinimize,
  onClose,
  children,
}: WidgetShellProps) {
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: x, origY: y });

  const effectiveWidth = minimized ? 205 : Math.min(width, window.innerWidth - 20);

  const handleHeaderPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    onFocus(id);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: x,
      origY: y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxW = Math.max(12, window.innerWidth - effectiveWidth - 10);
    const maxH = Math.max(60, window.innerHeight - 60);
    const nextX = Math.max(10, Math.min(maxW, dragRef.current.origX + dx));
    const nextY = Math.max(58, Math.min(maxH, dragRef.current.origY + dy));
    onMove(id, nextX, nextY);
  };

  const handleHeaderPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release error
    }
  };

  return (
    <section
      className="holo-widget liquid-glass-warm"
      style={{
        left: x,
        top: y,
        zIndex,
        width: effectiveWidth,
      }}
      onPointerDown={() => onFocus(id)}
      aria-label={`${title} Widget`}
    >
      {/* Tactical Corner HUD Brackets */}
      <span className="hw-bracket tl" aria-hidden="true" />
      <span className="hw-bracket tr" aria-hidden="true" />
      <span className="hw-bracket bl" aria-hidden="true" />
      <span className="hw-bracket br" aria-hidden="true" />

      <div
        className="hw-header"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
      >
        <div className="hw-title">
          <span className="hw-icon">{icon}</span>
          <span>{title}</span>
        </div>

        <div className="hw-actions">
          <button
            type="button"
            className="hw-btn"
            onClick={() => onToggleMinimize(id)}
            title={minimized ? 'Expand' : 'Minimize'}
            aria-label={minimized ? 'Expand widget' : 'Minimize widget'}
          >
            {minimized ? <Maximize2 size={11} /> : <Minimize2 size={11} />}
          </button>
          <button
            type="button"
            className="hw-btn hw-btn-close"
            onClick={() => onClose(id)}
            title="Close Widget"
            aria-label="Close widget"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {!minimized && <div className="hw-body">{children}</div>}
    </section>
  );
}
