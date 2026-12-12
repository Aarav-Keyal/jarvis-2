import {
  Activity,
  Atom,
  Calculator,
  Camera,
  Clock,
  Disc3,
  LineChart,
  NotebookPen,
  PenTool,
  Repeat,
  Timer,
  Watch,
} from 'lucide-react';
import type {
  FocusTimerState,
  JarvisConfig,
  LaptopVitalsResponse,
  MilestoneItem,
  VisualCapture,
  WidgetId,
  WidgetState,
} from '../types/jarvis';
import { CalculatorWidget } from './CalculatorWidget';
import { ClockRadarWidget } from './ClockRadarWidget';
import { ConverterWidget } from './ConverterWidget';
import { FocusTimerWidget } from './FocusTimerWidget';
import { MathGrapherWidget } from './MathGrapherWidget';
import { MusicDeckWidget } from './MusicDeckWidget';
import { PeriodicTableWidget } from './PeriodicTableWidget';
import { ScratchpadWidget } from './ScratchpadWidget';
import { StopwatchWidget } from './StopwatchWidget';
import { VitalsWidget } from './VitalsWidget';
import { WebcamWidget } from './WebcamWidget';
import { WhiteboardWidget } from './WhiteboardWidget';
import { WidgetShell } from './WidgetShell';

interface WidgetManagerProps {
  widgets: WidgetState[];
  config: JarvisConfig;
  laptopOnline: boolean;
  visionOnline: boolean;
  vitalsData: LaptopVitalsResponse | null;
  milestones: MilestoneItem[];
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
  webcam: { title: 'OPTICS VIEWFINDER', width: 320 },
  timer: { title: 'FOCUS SPRINT', width: 290 },
  stopwatch: { title: 'STOPWATCH', width: 290 },
  music: { title: 'SPOTIFY DECK', width: 315 },
  vitals: { title: 'LAPTOP VITALS', width: 295 },
  scratchpad: { title: 'SCRATCHPAD', width: 310 },
  converter: { title: 'UNIT CONVERTER', width: 315 },
  periodic_table: { title: 'PERIODIC TABLE (118)', width: 340 },
  grapher: { title: '2D MATH GRAPHER', width: 330 },
  whiteboard: { title: 'HOLO WHITEBOARD', width: 350 },
  clock: { title: 'IST CLOCK & RADAR', width: 295 },
};

function renderIcon(id: WidgetId) {
  switch (id) {
    case 'calculator':
      return <Calculator size={13} />;
    case 'webcam':
      return <Camera size={13} />;
    case 'timer':
      return <Timer size={13} />;
    case 'stopwatch':
      return <Watch size={13} />;
    case 'music':
      return <Disc3 size={13} />;
    case 'vitals':
      return <Activity size={13} />;
    case 'scratchpad':
      return <NotebookPen size={13} />;
    case 'converter':
      return <Repeat size={13} />;
    case 'periodic_table':
      return <Atom size={13} />;
    case 'grapher':
      return <LineChart size={13} />;
    case 'whiteboard':
      return <PenTool size={13} />;
    case 'clock':
      return <Clock size={13} />;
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

  const slot = index % 4;
  const rightX = Math.max(20, vw - widgetWidth - 20);
  const bottomY = Math.max(110, vh - 365);

  if (slot === 0) return { x: 20, y: 74 }; // Top-Left
  if (slot === 1) return { x: rightX, y: 74 }; // Top-Right
  if (slot === 2) return { x: 20, y: bottomY }; // Bottom-Left
  return { x: rightX, y: bottomY }; // Bottom-Right
}

export function WidgetManager({
  widgets,
  config,
  laptopOnline,
  visionOnline,
  vitalsData,
  milestones,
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
            {w.id === 'stopwatch' && <StopwatchWidget />}
            {w.id === 'music' && (
              <MusicDeckWidget
                config={config}
                laptopOnline={laptopOnline}
                onToast={onToast}
              />
            )}
            {w.id === 'vitals' && (
              <VitalsWidget
                config={config}
                laptopOnline={laptopOnline}
                initialVitals={vitalsData}
              />
            )}
            {w.id === 'scratchpad' && (
              <ScratchpadWidget
                onSaveToVault={onSaveScratchpadToVault}
                onToast={onToast}
              />
            )}
            {w.id === 'converter' && <ConverterWidget />}
            {w.id === 'periodic_table' && <PeriodicTableWidget />}
            {w.id === 'grapher' && (
              <MathGrapherWidget
                initialEquation={
                  typeof w.payload?.equation === 'string' ? w.payload.equation : undefined
                }
              />
            )}
            {w.id === 'whiteboard' && (
              <WhiteboardWidget
                onAskSketch={(cap) =>
                  onAskVisionImage(
                    'owner Aarav, inspect this sketch/diagram from my holographic whiteboard and explain or solve it cleanly.',
                    cap
                  )
                }
              />
            )}
            {w.id === 'clock' && <ClockRadarWidget milestones={milestones} />}
          </WidgetShell>
        );
      })}
    </div>
  );
}
