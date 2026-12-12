import { useEffect, useRef, useState } from 'react';
import { Activity, CheckCircle2, Cpu, Eye, Music, Radio, ShieldCheck, X } from 'lucide-react';
import {
  checkLaptopHealth,
  fetchLaptopVitals,
  fetchSpotifyNowPlaying,
} from '../services/laptopAgentClient';
import { pingN8nCloud } from '../services/n8nClient';
import { checkVisionRelayHealth } from '../services/visionRelayClient';
import type { JarvisConfig } from '../types/jarvis';

interface DiagnosticsOverlayProps {
  open: boolean;
  config: JarvisConfig;
  wakeEnabled: boolean;
  onClose: () => void;
  onSpeakReport: (summary: string) => void;
}

interface SubsystemCheck {
  id: string;
  label: string;
  status: 'scanning' | 'pass' | 'standby';
  detail: string;
}

function probeWebGlGpu(): string {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return 'Canvas 2D Fallback';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext
      ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string)
      : (gl.getParameter(gl.RENDERER) as string);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return (raw || 'WebGL Active').replace(/ANGLE\s*\(([^)]+)\)/i, '$1').slice(0, 44);
  } catch {
    return 'WebGL Hardware Active';
  }
}

export function DiagnosticsOverlay({
  open,
  config,
  wakeEnabled,
  onClose,
  onSpeakReport,
}: DiagnosticsOverlayProps) {
  const [checks, setChecks] = useState<SubsystemCheck[]>([]);
  const [readiness, setReadiness] = useState<number>(0);
  const [scanDone, setScanDone] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const spokenRef = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;
  const wakeRef = useRef(wakeEnabled);
  wakeRef.current = wakeEnabled;
  const onSpeakRef = useRef(onSpeakReport);
  onSpeakRef.current = onSpeakReport;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      spokenRef.current = false;
      setPinnedOpen(false);
      return;
    }

    let cancelled = false;
    setScanDone(false);
    setReadiness(0);
    setChecks([
      { id: 'brain', label: 'n8n Cloud Brain', status: 'scanning', detail: 'Pinging webhook...' },
      { id: 'laptop', label: 'Windows OS Engine :8000', status: 'scanning', detail: 'Reading vitals...' },
      { id: 'vision', label: 'Vision Studio Optics :8010', status: 'scanning', detail: 'Probing relay...' },
      { id: 'spotify', label: 'Spotify Audio Bridge', status: 'scanning', detail: 'Checking stream...' },
      { id: 'webgl', label: 'WebGL 3D Core', status: 'scanning', detail: 'Inspecting GPU...' },
      { id: 'voice', label: 'Voice & Wake Array', status: 'scanning', detail: 'Checking mic...' },
    ]);

    const runSweep = async () => {
      const cfg = configRef.current;
      const wakeOn = wakeRef.current;
      const t0 = performance.now();
      const cloudPromise = cfg.token
        ? Promise.race([
            pingN8nCloud(cfg).then((res) => ({
              ok: Boolean(res.ok),
              ms: Math.round(performance.now() - t0),
            })),
            new Promise<{ ok: boolean; ms: number }>((resolve) =>
              window.setTimeout(() => resolve({ ok: false, ms: Math.round(performance.now() - t0) }), 3200)
            ),
          ]).catch(() => ({ ok: false, ms: Math.round(performance.now() - t0) }))
        : Promise.resolve({ ok: false, ms: 0 });

      const laptopPromise = checkLaptopHealth(cfg).catch(() => ({ ok: false, vision_studio_online: false }));
      const vitalsPromise = fetchLaptopVitals(cfg).catch(() => null);
      const visionPromise = checkVisionRelayHealth(cfg).catch(() => ({ ok: false }));
      const spotifyPromise = fetchSpotifyNowPlaying(cfg).catch(() => null);
      const micPromise =
        navigator.permissions?.query
          ? navigator.permissions
              .query({ name: 'microphone' as PermissionName })
              .then((p) => p.state)
              .catch(() => 'prompt')
          : Promise.resolve('prompt');

      const [cloudRes, laptopRes, vitalsRes, visionRes, spotifyRes, micState] = await Promise.all([
        cloudPromise,
        laptopPromise,
        vitalsPromise,
        visionPromise,
        spotifyPromise,
        micPromise,
      ]);

      if (cancelled) return;

      const gpuStr = probeWebGlGpu();
      const laptopOnline = Boolean(laptopRes.ok || vitalsRes?.ok);
      const visionOnline = Boolean(visionRes.ok || laptopRes.vision_studio_online || vitalsRes?.vision_studio_live);

      const nextChecks: SubsystemCheck[] = [
        {
          id: 'brain',
          label: 'Neural Brain (n8n Cloud)',
          status: cloudRes.ok ? 'pass' : 'standby',
          detail: cloudRes.ok
            ? `ONLINE • ${cloudRes.ms} ms latency`
            : cfg.token
              ? 'Unreachable — verify network'
              : 'Unpaired — set Access Token',
        },
        {
          id: 'laptop',
          label: 'Windows OS Engine :8000',
          status: laptopOnline ? 'pass' : 'standby',
          detail: vitalsRes
            ? `CPU ${vitalsRes.cpu}% • RAM ${vitalsRes.ram}% • ${vitalsRes.battery !== null ? `PWR ${vitalsRes.battery}%` : 'AC Power'}`
            : laptopOnline
              ? 'ONLINE • Port 8000 ready'
              : 'Standby — start laptop agent',
        },
        {
          id: 'vision',
          label: 'Vision Studio Optics :8010',
          status: visionOnline ? 'pass' : 'standby',
          detail: visionOnline ? 'ONLINE • Live optics relay ready' : 'Standby — browser camera fallback',
        },
        {
          id: 'spotify',
          label: 'Spotify Audio Bridge',
          status: spotifyRes?.spotify_running ? 'pass' : 'standby',
          detail: spotifyRes?.playing
            ? `PLAYING: ${spotifyRes.title.slice(0, 26)}`
            : spotifyRes?.spotify_running
              ? 'Spotify running (Paused)'
              : 'Standby',
        },
        {
          id: 'webgl',
          label: 'WebGL 3D Core & Audio FFT',
          status: 'pass',
          detail: `GPU: ${gpuStr}`,
        },
        {
          id: 'voice',
          label: 'Voice & Wake Word Engine',
          status: micState === 'granted' || wakeOn ? 'pass' : 'standby',
          detail: `${wakeOn ? 'Wake ON' : 'Wake Standby'} • Mic permission: ${micState}`,
        },
      ];

      const passed = nextChecks.filter((c) => c.status === 'pass').length;
      const pct = Math.round((passed / nextChecks.length) * 100);
      setChecks(nextChecks);
      setReadiness(pct);
      setScanDone(true);

      if (!spokenRef.current) {
        spokenRef.current = true;
        const pwrPart = vitalsRes?.battery !== null && vitalsRes ? `Laptop power at ${vitalsRes.battery}%. ` : '';
        const brainPart = cloudRes.ok
          ? `Neural Brain latency ${cloudRes.ms} milliseconds. `
          : 'Neural Brain on standby. ';
        onSpeakRef.current(
          `Diagnostics complete, Sir. System readiness ${pct} percent. ${pwrPart}${brainPart}Ready for deployment.`
        );
      }
    };

    void runSweep();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !scanDone || pinnedOpen) return;
    const timer = window.setTimeout(() => {
      onCloseRef.current();
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [open, scanDone, pinnedOpen]);

  if (!open) return null;

  const iconFor = (id: string) => {
    switch (id) {
      case 'brain':
        return <Radio size={14} />;
      case 'laptop':
        return <Cpu size={14} />;
      case 'vision':
        return <Eye size={14} />;
      case 'spotify':
        return <Music size={14} />;
      case 'webgl':
        return <Activity size={14} />;
      default:
        return <ShieldCheck size={14} />;
    }
  };

  return (
    <div
      className="diag-backdrop"
      role="dialog"
      aria-label="Iron Man Pre-Flight Diagnostics"
      onClick={() => setPinnedOpen(true)}
    >
      {/* Animated Horizontal Laser Scan Bar */}
      <div className="diag-laser-bar" aria-hidden="true" />

      <div className="diag-panel liquid-glass-warm" onClick={(e) => e.stopPropagation()}>
        <div className="diag-head">
          <div>
            <div className="diag-kicker">MARK IV • IRON MAN 1 SYSTEM SWEEP</div>
            <h2 className="diag-title">PRE-FLIGHT DIAGNOSTICS</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="diag-score">
              <span className="diag-score-num">{scanDone ? `${readiness}%` : 'SCAN'}</span>
              <span className="diag-score-sub">READINESS</span>
            </div>
            <button type="button" className="btn-pill btn-icon" onClick={onClose} aria-label="Close Diagnostics">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="diag-grid">
          {checks.map((c) => (
            <div key={c.id} className={`diag-card ${c.status}`}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 12.5 }}>
                  <span style={{ color: 'var(--accent)' }}>{iconFor(c.id)}</span>
                  {c.label}
                </span>
                <span className={`diag-pill ${c.status}`}>
                  {c.status === 'pass' ? (
                    <>
                      <CheckCircle2 size={10} style={{ display: 'inline', marginRight: 3 }} />
                      PASS
                    </>
                  ) : c.status === 'scanning' ? (
                    'SCANNING'
                  ) : (
                    'STANDBY'
                  )}
                </span>
              </div>
              <div className="diag-detail">{c.detail}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>
            {scanDone
              ? pinnedOpen
                ? 'Pinned open — click Close when ready.'
                : 'Auto-closing in a few seconds (click card to keep open)...'
              : 'Sweeping cloud, hardware, WebGL, and audio subsystems...'}
          </span>
          <button type="button" className="btn-pill" style={{ fontSize: 11 }} onClick={onClose}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
