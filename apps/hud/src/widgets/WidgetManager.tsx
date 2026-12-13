import {
  Calculator,
  Camera,
  Disc3,
  LineChart,
  NotebookPen,
  Timer,
} from 'lucide-react';
import type {
  FocusTimerState,
  JarvisConfig,
  VisualCapture,
  WidgetId,
  WidgetState,
} from '../types/jarvis';
import { CalculatorWidget } from './CalculatorWidget';
import { FocusTimerWidget } from './FocusTimerWidget';
import { MathGrapherWidget } from './MathGrapherWidget';
import { MusicDeckWidget } from './MusicDeckWidget';
import { ScratchpadWidget } from './ScratchpadWidget';
import { WebcamWidget } from './WebcamWidget';
import { WidgetShell } from './WidgetShell';

interface WidgetManagerProps {
  widgets: WidgetState[];
  config: JarvisConfig;
  laptopOnline: boolean;
  visionOnline: boolean;
  timer: FocusTimerState;
  onFocusWidget: (id: WidgetId) => void;
  onMoveWidget: (id: WidgetId, x: number, y: number) => void;
  onToggleMinimize: (id: WidgetId) => void;
  onCloseWidget: (id: WidgetId) => void;
  onStartTimer: (seconds: number, label: string) => void;
  onToggleTimerPause: () => void;
  onAddFiveMinutes: () => void;
  onResetTimer: () => void;
  onSaveScratchpadToVault: (content: string) => Promise<void>;
  onAskVisionImage: (prompt: string, capture: VisualCapture) => void;
  onOpenVisionStudio: () => void;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

const WIDGET_META: Record<WidgetId, { title: string; width: number }> = {
  calculator: { title: 'CALCULATOR', width: 300 },
  webcam: { title: 'OPTICS VIEWFINDER', width: 325 },
  timer: { title: 'FOCUS SPRINT', width: 290 },
  music: { title: 'SPOTIFY DECK', width: 315 },
  scratchpad: { title: 'SCRATCHPAD', width: 310 },
  grapher: { title: '2D MATH GRAPHER', width: 330 },
};

function renderIcon(id: WidgetId) {
  switch (id) {
    case 'calculator':
      return <Calculator size={13} />;
    case 'webcam':
      return <Camera size={13} />;
    case 'timer':
      return <Timer size={13} />;
    case 'music':
      return <Disc3 size={13} />;
    case 'scratchpad':
      return <NotebookPen size={13} />;
    case 'grapher':
      return <LineChart size={13} />;
  }
}

export function getSmartWidgetSlot(
  index: number,
  widgetWidth: number
): { x: number; y: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  if (vw < 680) {
    return {
      x: Math.max(10, Math.round((vw - Math.min(widgetWidth, vw - 20)) / 2)),
      y: 74 + (index % 3) * 34,
    };
  }

  const rightX = Math.max(20, vw - widgetWidth - 20);
  const bottomY = Math.max(110, vh - 365);
  const corners = [
    { x: 20, y: 74 },
    { x: rightX, y: 74 },
    { x: 20, y: bottomY },
    { x: rightX, y: bottomY },
  ];
  return corners[index % 4]!;
}

export function WidgetManager({
  widgets,
  config,
  laptopOnline,
  visionOnline,
  timer,
  onFocusWidget,
  onMoveWidget,
  onToggleMinimize,
  onCloseWidget,
  onStartTimer,
  onToggleTimerPause,
  onAddFiveMinutes,
  onResetTimer,
  onSaveScratchpadToVault,
  onAskVisionImage,
  onOpenVisionStudio,
  onToast,
}: WidgetManagerProps) {
  const openWidgets = widgets.filter((w) => w.open);
  if (!openWidgets.length) return null;

  return (
    <div className="widget-layer">
      {openWidgets.map((w, idx) => {
        const meta = WIDGET_META[w.id];
        if (!meta) return null;
        const fallback = getSmartWidgetSlot(idx, meta.width);
        const x = w.x ?? fallback.x;
        const y = w.y ?? fallback.y;

        return (
          <WidgetShell
            key={w.id}
            id={w.id}
            title={meta.title}
            icon={renderIcon(w.id)}
            minimized={w.minimized}
            x={x}
            y={y}
            zIndex={w.zIndex}
            width={meta.width}
            onFocus={onFocusWidget}
            onMove={onMoveWidget}
            onToggleMinimize={onToggleMinimize}
            onClose={onCloseWidget}
          >
            {w.id === 'calculator' && (
              <CalculatorWidget
                initialExpression={
                  typeof w.payload?.expression === 'string' ? w.payload.expression : undefined
                }
              />
            )}
            {w.id === 'webcam' && (
              <WebcamWidget
                config={config}
                visionOnline={visionOnline}
                onSnapAndAsk={(cap) =>
                  onAskVisionImage(
                    'owner Aarav, inspect what you see in my camera. If it is a math or science question, solve it cleanly step by step.',
                    cap
                  )
                }
                onOpenVisionStudio={onOpenVisionStudio}
              />
            )}
            {w.id === 'timer' && (
              <FocusTimerWidget
                timer={timer}
                onStartTimer={onStartTimer}
                onTogglePause={onToggleTimerPause}
                onAddFiveMinutes={onAddFiveMinutes}
                onReset={onResetTimer}
              />
            )}
            {w.id === 'music' && (
              <MusicDeckWidget
                config={config}
                laptopOnline={laptopOnline}
                onToast={onToast}
              />
            )}
            {w.id === 'scratchpad' && (
              <ScratchpadWidget
                onSaveToVault={onSaveScratchpadToVault}
                onToast={onToast}
              />
            )}
            {w.id === 'grapher' && (
              <MathGrapherWidget
                initialEquation={
                  typeof w.payload?.equation === 'string' ? w.payload.equation : undefined
                }
              />
            )}
          </WidgetShell>
        );
      })}
    </div>
  );
}
