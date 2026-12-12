import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Camera,
  Expand,
  FileUp,
  Hand,
  Layers,
  Minimize2,
  Scissors,
  Tag,
} from 'lucide-react';
import {
  HOLO_PRESETS,
  HoloLabEngine,
  type HoloCallout2D,
  type HoloModelTelemetry,
} from '../core/holoLabEngine';
import type {
  HoloModelId,
  HoloShaderMode,
  ThemeId,
  VisualCapture,
} from '../types/jarvis';

interface HoloLabWidgetProps {
  activeTheme: ThemeId;
  handTrackingActive: boolean;
  externalModel?: HoloModelId;
  externalShader?: HoloShaderMode;
  externalExplode?: number;
  externalSliceEnabled?: boolean;
  externalSliceHeight?: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleHandTracking: () => void;
  onExplodeChange: (value: number) => void;
  onAskAboutModel: (prompt: string, capture: VisualCapture) => void;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

const SHADERS: Array<{ id: HoloShaderMode; label: string }> = [
  { id: 'hologram', label: 'Hologram' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'xray', label: 'X-Ray' },
  { id: 'thermal', label: 'Thermal' },
];

export function HoloLabWidget({
  activeTheme,
  handTrackingActive,
  externalModel,
  externalShader,
  externalExplode,
  externalSliceEnabled,
  externalSliceHeight,
  expanded,
  onToggleExpand,
  onToggleHandTracking,
  onExplodeChange,
  onAskAboutModel,
  onToast,
}: HoloLabWidgetProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HoloLabEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [modelId, setModelId] = useState<HoloModelId>(externalModel || 'arc_reactor');
  const [shaderMode, setShaderMode] = useState<HoloShaderMode>(externalShader || 'hologram');
  const [explode, setExplode] = useState<number>(externalExplode ?? 0);
  const [sliceEnabled, setSliceEnabled] = useState<boolean>(Boolean(externalSliceEnabled));
  const [sliceY, setSliceY] = useState<number>(externalSliceHeight ?? 0);
  const [labelsEnabled, setLabelsEnabled] = useState<boolean>(true);
  const [dragOver, setDragOver] = useState(false);

  const [telemetry, setTelemetry] = useState<HoloModelTelemetry | null>(null);
  const [callouts, setCallouts] = useState<HoloCallout2D[]>([]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let eng: HoloLabEngine | null = null;
    try {
      eng = new HoloLabEngine(el, activeTheme, {
        onTelemetry: (t) => setTelemetry(t),
        onCallouts: (c) => setCallouts(c),
      });
      engineRef.current = eng;
      if (externalModel && externalModel !== 'custom_cad') {
        eng.loadPreset(externalModel);
      }
      if (externalShader) eng.setShaderMode(externalShader);
      if (typeof externalExplode === 'number') eng.setExplode(externalExplode);
      if (externalSliceEnabled) eng.setSlice(true, externalSliceHeight ?? 0);
    } catch {
      onToast('WebGL unavailable for 3D Hologram Lab', 'err');
    }

    const handleRotate = (e: Event) => {
      const d = (e as CustomEvent<{ dx: number; dy: number; dRoll?: number }>).detail;
      if (d) eng?.applyHandTransform(d.dx, d.dy, d.dRoll ?? 0, 0, 0);
    };
    const handleTransform = (e: Event) => {
      const d = (
        e as CustomEvent<{
          dx?: number;
          dy?: number;
          dRoll?: number;
          explodeDelta?: number;
          sliceDelta?: number;
        }>
      ).detail;
      if (d && eng) {
        const res = eng.applyHandTransform(
          d.dx ?? 0,
          d.dy ?? 0,
          d.dRoll ?? 0,
          d.explodeDelta ?? 0,
          d.sliceDelta ?? 0
        );
        if (d.explodeDelta) setExplode(res.explode);
        if (d.sliceDelta) {
          setSliceEnabled(res.sliceEnabled);
          setSliceY(res.sliceY);
        }
      }
    };
    const handleCycle = () => {
      const next = eng?.cyclePreset();
      if (next) {
        setModelId(next);
        setExplode(0);
      }
    };
    const handleCyclePrev = () => {
      const prev = eng?.cyclePresetPrev();
      if (prev) {
        setModelId(prev);
        setExplode(0);
      }
    };

    window.addEventListener('jarvis:holo-rotate', handleRotate);
    window.addEventListener('jarvis:holo-transform', handleTransform);
    window.addEventListener('jarvis:holo-cycle', handleCycle);
    window.addEventListener('jarvis:holo-cycle-prev', handleCyclePrev);
    return () => {
      window.removeEventListener('jarvis:holo-rotate', handleRotate);
      window.removeEventListener('jarvis:holo-transform', handleTransform);
      window.removeEventListener('jarvis:holo-cycle', handleCycle);
      window.removeEventListener('jarvis:holo-cycle-prev', handleCyclePrev);
      eng?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setTheme(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    if (externalModel && externalModel !== 'custom_cad' && externalModel !== modelId) {
      setModelId(externalModel);
      engineRef.current?.loadPreset(externalModel);
    }
  }, [externalModel, modelId]);

  useEffect(() => {
    if (externalShader && externalShader !== shaderMode) {
      setShaderMode(externalShader);
      engineRef.current?.setShaderMode(externalShader);
    }
  }, [externalShader, shaderMode]);

  useEffect(() => {
    if (typeof externalExplode === 'number') {
      setExplode(externalExplode);
      engineRef.current?.setExplode(externalExplode);
    }
  }, [externalExplode]);

  useEffect(() => {
    if (typeof externalSliceEnabled === 'boolean') {
      setSliceEnabled(externalSliceEnabled);
      engineRef.current?.setSlice(externalSliceEnabled, externalSliceHeight ?? sliceY);
    }
    if (typeof externalSliceHeight === 'number') {
      setSliceY(externalSliceHeight);
      if (externalSliceEnabled ?? sliceEnabled) {
        engineRef.current?.setSlice(true, externalSliceHeight);
      }
    }
  }, [externalSliceEnabled, externalSliceHeight, sliceEnabled, sliceY]);

  const handleSelectModel = (id: HoloModelId) => {
    setModelId(id);
    setExplode(0);
    onExplodeChange(0);
    engineRef.current?.loadPreset(id);
  };

  const handleSelectShader = (mode: HoloShaderMode) => {
    setShaderMode(mode);
    engineRef.current?.setShaderMode(mode);
  };

  const handleExplodeInput = (next: number) => {
    setExplode(next);
    onExplodeChange(next);
    engineRef.current?.setExplode(next);
  };

  const handleToggleSlice = () => {
    const next = !sliceEnabled;
    setSliceEnabled(next);
    engineRef.current?.setSlice(next, sliceY);
  };

  const handleSliceHeight = (val: number) => {
    setSliceY(val);
    engineRef.current?.setSlice(true, val);
    if (!sliceEnabled) setSliceEnabled(true);
  };

  const handleLoadCadFile = async (file: File) => {
    if (!engineRef.current) return;
    try {
      const stats = await engineRef.current.loadCadFile(file);
      setModelId('custom_cad');
      setExplode(0);
      onExplodeChange(0);
      onToast(`Loaded CAD model: ${stats.title}`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to parse CAD file', 'err');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleLoadCadFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handleLoadCadFile(file);
  };

  const handleSnapToVision = () => {
    const dataUrl = engineRef.current?.captureSnapshotDataUrl();
    if (!dataUrl) return;
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) return;
    onAskAboutModel(
      `owner Aarav, inspect this 3D hologram CAD assembly (${telemetry?.title || modelId}, shader: ${shaderMode}, explode: ${Math.round(explode * 100)}%). Explain its components, structural design, or math geometry cleanly.`,
      {
        base64,
        mime: 'image/jpeg',
        source: 'screen',
        capturedVia: 'holo-lab',
      }
    );
  };

  return (
    <div className="hololab-wrap">
      {/* Top Model Selector Row */}
      <div className="hololab-strip">
        {HOLO_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`btn-pill${modelId === p.id ? ' on' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 9px' }}
            onClick={() => handleSelectModel(p.id)}
          >
            {p.shortLabel}
          </button>
        ))}

        <button
          type="button"
          className={`btn-pill${modelId === 'custom_cad' ? ' on' : ''}`}
          style={{ fontSize: 10.5, padding: '3px 9px' }}
          onClick={() => fileInputRef.current?.click()}
        >
          <FileUp size={11} /> Load .STL/.OBJ/.GLB
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".stl,.obj,.glb,.gltf"
          hidden
          onChange={handleFileChange}
        />
      </div>

      {/* 3D Interactive Hologram Stage + Callout Overlay */}
      <div
        className={`hololab-stage${expanded ? ' expanded' : ''}${dragOver ? ' drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <div ref={viewportRef} className="hololab-canvas-host" />

        {/* Projected 2D CAD Part Callout Leader Labels */}
        {labelsEnabled && callouts.length > 0 && (
          <div className="hololab-callouts" aria-hidden="true">
            {callouts.map((c) => (
              <div
                key={c.id}
                className="holo-callout-pin"
                style={{ left: `${c.x.toFixed(0)}px`, top: `${c.y.toFixed(0)}px` }}
              >
                <span className="holo-callout-dot" />
                <span className="holo-callout-line" />
                <span className="holo-callout-text">{c.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Telemetry Readout */}
        {telemetry && (
          <div className="hololab-stats">
            <span>{telemetry.title}</span>
            <span>• {telemetry.partsCount} parts</span>
            {telemetry.triangles > 0 && <span>• {telemetry.triangles.toLocaleString()} tris</span>}
            <span>• {telemetry.dimensionsLabel}</span>
          </div>
        )}

        {dragOver && (
          <div className="hololab-drop-hint">Drop .STL / .OBJ / .GLB CAD Model</div>
        )}
      </div>

      {/* Shader Mode Row + Utility Toggles */}
      <div className="hololab-controls-row">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {SHADERS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`btn-pill${shaderMode === s.id ? ' on' : ''}`}
              style={{ fontSize: 10.5, padding: '3px 9px' }}
              onClick={() => handleSelectShader(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          <button
            type="button"
            className={`btn-pill${labelsEnabled ? ' on' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 8px' }}
            onClick={() => {
              const next = !labelsEnabled;
              setLabelsEnabled(next);
              engineRef.current?.setLabelsEnabled(next);
            }}
            title="Toggle CAD Callout Labels"
          >
            <Tag size={11} /> Labels
          </button>

          <button
            type="button"
            className={`btn-pill${handTrackingActive ? ' on' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 8px' }}
            onClick={onToggleHandTracking}
            title="Link Mid-Air MediaPipe Hand Gestures"
          >
            <Hand size={11} /> {handTrackingActive ? 'Hands Linked' : 'Link Hands'}
          </button>

          <button
            type="button"
            className="btn-pill"
            style={{ fontSize: 10.5, padding: '3px 8px' }}
            onClick={onToggleExpand}
            title={expanded ? 'Compact Workbench' : 'Expand Cinema Workbench'}
          >
            {expanded ? <Minimize2 size={11} /> : <Expand size={11} />}
          </button>

          <button
            type="button"
            className="btn-pill on"
            style={{ fontSize: 10.5, padding: '3px 9px' }}
            onClick={handleSnapToVision}
            title="Ask J.A.R.V.I.S. Vision Cortex about this 3D assembly"
          >
            <Camera size={11} /> Ask Jarvis
          </button>
        </div>
      </div>

      {/* Explode View & Laser Cross-Section Sliders */}
      <div className="hololab-sliders">
        <label className="hololab-slider-item">
          <span className="hololab-slider-lbl">
            <Layers size={11} /> Explode <b>{Math.round(explode * 100)}%</b>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explode}
            onChange={(e) => handleExplodeInput(Number(e.target.value))}
          />
        </label>

        <div className="hololab-slider-item">
          <button
            type="button"
            className={`btn-pill${sliceEnabled ? ' on' : ''}`}
            style={{ fontSize: 10.5, padding: '2px 8px' }}
            onClick={handleToggleSlice}
          >
            <Scissors size={11} /> {sliceEnabled ? 'Slice ON' : 'Laser Slice'}
          </button>
          <input
            type="range"
            min={-1.5}
            max={1.5}
            step={0.02}
            value={sliceY}
            onChange={(e) => handleSliceHeight(Number(e.target.value))}
            disabled={!sliceEnabled}
            aria-label="Laser cross-section slice height"
          />
        </div>
      </div>
    </div>
  );
}
