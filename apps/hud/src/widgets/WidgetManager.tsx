import { useState } from 'react';
import {
  Activity,
  Atom,
  Box,
  Calculator,
  Camera,
  Clock,
  Disc3,
  Hammer,
  LineChart,
  NotebookPen,
  PenTool,
  Repeat,
  ScanEye,
  Timer,
  Watch,
} from 'lucide-react';
import type {
  FocusTimerState,
  ForgePresetId,
  HoloModelId,
  HoloShaderMode,
  JarvisConfig,
  LaptopVitalsResponse,
  MilestoneItem,
  ThemeId,
  VisualCapture,
  WidgetId,
  WidgetState,
} from '../types/jarvis';
import { ArTelemetryWidget } from './ArTelemetryWidget';
import { CalculatorWidget } from './CalculatorWidget';
import { ClockRadarWidget } from './ClockRadarWidget';
import { ConverterWidget } from './ConverterWidget';
import { FocusTimerWidget } from './FocusTimerWidget';
import { HologramForgeWidget } from './HologramForgeWidget';
import { HoloLabWidget } from './HoloLabWidget';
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
  activeTheme: ThemeId;
  laptopOnline: boolean;
  visionOnline: boolean;
  handTrackingActive: boolean;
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
  onToggleHandTracking: () => void;
  onExplodeSynced: (value: number) => void;
  onPromptForge: (prompt: string) => void;
  onScanArFrame: (capture: VisualCapture) => Promise<string[]>;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

const WIDGET_META: Record<WidgetId, { title: string; width: number }> = {
  calculator: { title: 'CALCULATOR', width: 300 },
  webcam: { title: 'DUAL OPTICS VIEWFINDER', width: 375 },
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
  holo_lab: { title: 'BADASSIUM 3D HOLO LAB', width: 580 },
  forge: { title: 'HOLOGRAM FORGE STUDIO', width: 520 },
  ar_telemetry: { title: 'AR STEREO SCANNER', width: 410 },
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
    case 'holo_lab':
      return <Box size={13} />;
    case 'forge':
      return <Hammer size={13} />;
    case 'ar_telemetry':
      return <ScanEye size={13} />;
  }
}

export function getCornerSlotPosition(
  corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right',
  widgetWidth: number
): { x: number; y: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  if (vw < 680) {
    return {
      x: Math.max(10, Math.round((vw - Math.min(widgetWidth, vw - 20)) / 2)),
      y: corner.startsWith('bottom') ? Math.max(110, vh - 365) : 74,
    };
  }

  const rightX = Math.max(20, vw - widgetWidth - 20);
  const bottomY = Math.max(110, vh - 365);

  if (corner === 'top-left') return { x: 20, y: 74 };
  if (corner === 'top-right') return { x: rightX, y: 74 };
  if (corner === 'bottom-left') return { x: 20, y: bottomY };
  return { x: rightX, y: bottomY };
}

export function getSmartWidgetSlot(
  index: number,
  widgetWidth: number
): { x: number; y: number } {
  const corners: Array<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'> = [
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
  ];
  if (typeof window !== 'undefined' && window.innerWidth < 680) {
    return {
      x: Math.max(10, Math.round((window.innerWidth - Math.min(widgetWidth, window.innerWidth - 20)) / 2)),
      y: 74 + (index % 3) * 34,
    };
  }
  return getCornerSlotPosition(corners[index % 4]!, widgetWidth);
}

export function WidgetManager({
  widgets,
  config,
  activeTheme,
  laptopOnline,
  visionOnline,
  handTrackingActive,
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
  onToggleHandTracking,
  onExplodeSynced,
  onPromptForge,
  onScanArFrame,
  onToast,
}: WidgetManagerProps) {
  const [expandedMap, setExpandedMap] = useState<Partial<Record<WidgetId, boolean>>>({});

  const openWidgets = widgets.filter((w) => w.open);
  if (!openWidgets.length) return null;

  return (
    <div className="widget-layer">
      {openWidgets.map((w, idx) => {
        const meta = WIDGET_META[w.id];
        const isExpanded = Boolean(expandedMap[w.id]);
        const effectiveMaxW =
          typeof window !== 'undefined' ? Math.max(300, window.innerWidth - 36) : 920;
        const dynamicWidth =
          isExpanded && w.id === 'holo_lab'
            ? Math.min(920, effectiveMaxW)
            : isExpanded && w.id === 'forge'
              ? Math.min(840, effectiveMaxW)
              : meta.width;

        const fallback = getSmartWidgetSlot(idx, dynamicWidth);
        const x = isExpanded ? Math.max(18, Math.round((window.innerWidth - dynamicWidth) / 2)) : (w.x ?? fallback.x);
        const y = isExpanded ? 70 : (w.y ?? fallback.y);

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
            width={dynamicWidth}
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
            {w.id === 'holo_lab' && (
              <HoloLabWidget
                activeTheme={activeTheme}
                handTrackingActive={handTrackingActive}
                externalModel={w.payload?.model as HoloModelId | undefined}
                externalShader={w.payload?.shader as HoloShaderMode | undefined}
                externalExplode={
                  typeof w.payload?.explode === 'number' ? w.payload.explode : undefined
                }
                externalSliceEnabled={
                  typeof w.payload?.sliceEnabled === 'boolean'
                    ? w.payload.sliceEnabled
                    : undefined
                }
                externalSliceHeight={
                  typeof w.payload?.sliceHeight === 'number'
                    ? w.payload.sliceHeight
                    : undefined
                }
                expanded={isExpanded}
                onToggleExpand={() =>
                  setExpandedMap((m) => ({ ...m, holo_lab: !m.holo_lab }))
                }
                onToggleHandTracking={onToggleHandTracking}
                onExplodeChange={onExplodeSynced}
                onAskAboutModel={(msgPrompt, cap) => onAskVisionImage(msgPrompt, cap)}
                onToast={onToast}
              />
            )}
            {w.id === 'forge' && (
              <HologramForgeWidget
                initialPreset={w.payload?.preset as ForgePresetId | undefined}
                customHtmlCode={
                  typeof w.payload?.html_code === 'string'
                    ? w.payload.html_code
                    : typeof w.payload?.html === 'string'
                      ? w.payload.html
                      : undefined
                }
                customTitle={typeof w.payload?.title === 'string' ? w.payload.title : undefined}
                customPrompt={typeof w.payload?.prompt === 'string' ? w.payload.prompt : undefined}
                expanded={isExpanded}
                onToggleExpand={() => setExpandedMap((m) => ({ ...m, forge: !m.forge }))}
                onPromptForge={onPromptForge}
                onToast={onToast}
              />
            )}
            {w.id === 'ar_telemetry' && (
              <ArTelemetryWidget
                config={config}
                visionOnline={visionOnline}
                externalPins={
                  Array.isArray(w.payload?.pins)
                    ? (w.payload?.pins as string[])
                    : undefined
                }
                onScanArFrame={onScanArFrame}
              />
            )}
          </WidgetShell>
        );
      })}
    </div>
  );
}
