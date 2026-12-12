import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, RefreshCw, ScanEye, Sparkles } from 'lucide-react';
import { cameraManager } from '../services/cameraManager';
import { captureSingleVideoFrame, stitchStereoFrames } from '../services/visionCapture';
import { fetchVisionRelayLatestFrame } from '../services/visionRelayClient';
import type {
  CameraCaptureMode,
  CameraDeviceOption,
  JarvisConfig,
  VisualCapture,
} from '../types/jarvis';

interface ArPin {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
}

interface ArTelemetryWidgetProps {
  config: JarvisConfig;
  visionOnline: boolean;
  externalPins?: string[];
  onScanArFrame: (capture: VisualCapture) => Promise<string[]>;
}

const DEFAULT_PIN_SLOTS = [
  { xPct: 24, yPct: 28 },
  { xPct: 72, yPct: 32 },
  { xPct: 28, yPct: 68 },
  { xPct: 70, yPct: 72 },
];

export function ArTelemetryWidget({
  config,
  visionOnline,
  externalPins,
  onScanArFrame,
}: ArTelemetryWidgetProps) {
  const frontVideoRef = useRef<HTMLVideoElement | null>(null);
  const sideVideoRef = useRef<HTMLVideoElement | null>(null);
  const ownedFrontRef = useRef<MediaStream | null>(null);
  const ownedSideRef = useRef<MediaStream | null>(null);

  const [prefs, setPrefs] = useState(() => cameraManager.getPrefs());
  const [devices, setDevices] = useState<CameraDeviceOption[]>(() =>
    cameraManager.getCachedDevices()
  );
  const [dualLive, setDualLive] = useState(false);
  const [relayFrameUrl, setRelayFrameUrl] = useState<string | null>(null);
  const [status, setStatus] = useState('Initializing AR Optics...');
  const [scanning, setScanning] = useState(false);
  const [clockText, setClockText] = useState(() => new Date().toLocaleTimeString());
  const [pins, setPins] = useState<ArPin[]>([]);

  useEffect(() => {
    const id = window.setInterval(() => setClockText(new Date().toLocaleTimeString()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const syncPrefs = () => {
      setPrefs(cameraManager.getPrefs());
      setDevices(cameraManager.getCachedDevices());
    };
    return cameraManager.subscribe(syncPrefs);
  }, []);

  useEffect(() => {
    if (externalPins && externalPins.length > 0) {
      setPins(
        externalPins.slice(0, 4).map((text, idx) => {
          const slot = DEFAULT_PIN_SLOTS[idx % DEFAULT_PIN_SLOTS.length]!;
          return {
            id: `ext_${idx}`,
            label: text,
            xPct: slot.xPct,
            yPct: slot.yPct,
          };
        })
      );
    }
  }, [externalPins]);

  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;

    const releaseOwned = () => {
      if (ownedFrontRef.current) {
        ownedFrontRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        });
        ownedFrontRef.current = null;
        cameraManager.registerLiveVideo('front', null);
      }
      if (ownedSideRef.current) {
        ownedSideRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        });
        ownedSideRef.current = null;
        cameraManager.registerLiveVideo('side', null);
      }
      if (frontVideoRef.current) frontVideoRef.current.srcObject = null;
      if (sideVideoRef.current) sideVideoRef.current.srcObject = null;
    };

    const attachRole = async (
      role: 'front' | 'side',
      el: HTMLVideoElement | null
    ): Promise<boolean> => {
      if (!el) return false;
      const existing = cameraManager.getLiveVideo(role);
      if (existing && existing.srcObject) {
        el.srcObject = existing.srcObject;
        await el.play().catch(() => {});
        return true;
      }
      const stream = await cameraManager.openRoleStream(role, 640, 480);
      if (!stream) return false;
      if (!active) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      if (role === 'front') ownedFrontRef.current = stream;
      else ownedSideRef.current = stream;

      el.srcObject = stream;
      await el.play().catch(() => {});
      cameraManager.registerLiveVideo(role, el);
      return true;
    };

    const startOptics = async () => {
      releaseOwned();
      setRelayFrameUrl(null);
      setDualLive(false);

      const { hasDual, devices: enumerated } = await cameraManager.resolveRoleIds();
      if (!active) return;
      setDevices(enumerated);

      if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
        try {
          if (prefs.mode === 'both' && hasDual) {
            const [okF, okS] = await Promise.all([
              attachRole('front', frontVideoRef.current),
              attachRole('side', sideVideoRef.current),
            ]);
            if (okF && okS) {
              setDualLive(true);
              setStatus('STEREO AR LOCK • FRONT + SIDE');
              return;
            }
            if (okF || okS) {
              setDualLive(false);
              setStatus(okF ? 'AR OPTICS LOCK • FRONT' : 'AR OPTICS LOCK • SIDE LOGITECH');
              return;
            }
          } else {
            const wantSide = prefs.mode === 'side' && hasDual;
            const ok = await attachRole(
              wantSide ? 'side' : 'front',
              wantSide ? sideVideoRef.current : frontVideoRef.current
            );
            if (ok) {
              setDualLive(false);
              setStatus(wantSide ? 'AR OPTICS LOCK • SIDE LOGITECH' : 'AR OPTICS LOCK • LIVE');
              return;
            }
          }
        } catch {
          // Fall through to Vision Studio relay
        }
      }

      if (visionOnline && config.visionRelay) {
        setStatus('VISION STUDIO 8010 • AR STREAM');
        const pull = async () => {
          const frame = await fetchVisionRelayLatestFrame(config);
          if (active && frame) {
            setRelayFrameUrl(`data:${frame.mime};base64,${frame.base64}`);
          }
        };
        void pull();
        pollTimer = window.setInterval(() => void pull(), 700);
      } else {
        setStatus('Camera permission denied or unavailable');
      }
    };

    void startOptics();

    return () => {
      active = false;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      releaseOwned();
    };
  }, [config, visionOnline, prefs.mode, prefs.frontDeviceId, prefs.sideDeviceId]);

  const handleScanAndPin = async () => {
    setScanning(true);
    try {
      let capture: VisualCapture | null = null;

      if (relayFrameUrl) {
        capture = {
          base64: relayFrameUrl.split(',')[1] || '',
          mime: 'image/jpeg',
          source: 'camera',
          capturedVia: 'ar-telemetry-relay',
        };
      } else {
        const fVid = frontVideoRef.current;
        const sVid = sideVideoRef.current;
        if (dualLive && fVid && fVid.videoWidth > 0 && sVid && sVid.videoWidth > 0) {
          capture = stitchStereoFrames(fVid, sVid, 'AR Dual Stereo Scan');
        } else {
          const role: 'front' | 'side' =
            prefs.mode === 'side' && sVid && sVid.videoWidth > 0 ? 'side' : 'front';
          const v = role === 'side' ? sVid : fVid;
          if (v && v.videoWidth > 0) {
            capture = captureSingleVideoFrame(v, 'AR Telemetry Scan', role);
          }
        }
      }

      if (!capture || !capture.base64) {
        setStatus('No active optics frame yet');
        return;
      }

      const tags = await onScanArFrame(capture);
      if (tags.length > 0) {
        setPins(
          tags.slice(0, 4).map((text, idx) => {
            const slot = DEFAULT_PIN_SLOTS[idx % DEFAULT_PIN_SLOTS.length]!;
            return {
              id: `pin_${Date.now()}_${idx}`,
              label: text,
              xPct: slot.xPct,
              yPct: slot.yPct,
            };
          })
        );
      }
    } finally {
      setScanning(false);
    }
  };

  const showSplit = dualLive || (prefs.mode === 'both' && devices.length >= 2);
  const showSideOnly = !showSplit && prefs.mode === 'side' && devices.length >= 2;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {/* Dual Camera Quick Mode Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {(['both', 'front', 'side'] as CameraCaptureMode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`btn-pill${prefs.mode === m ? ' on' : ''}`}
            style={{ fontSize: 10, padding: '2px 8px' }}
            disabled={m === 'side' && devices.length < 2}
            onClick={() => cameraManager.setCaptureMode(m)}
          >
            {m === 'both' ? 'Both' : m === 'front' ? 'Front' : 'Side'}
          </button>
        ))}

        {devices.length >= 2 && (
          <button
            type="button"
            className="btn-pill"
            style={{ fontSize: 10, padding: '2px 8px', marginLeft: 'auto' }}
            onClick={() => cameraManager.swapFrontAndSide()}
          >
            <ArrowLeftRight size={10} /> Swap
          </button>
        )}
      </div>

      <div
        className="ar-viewport"
        style={{
          display: 'grid',
          gridTemplateColumns: showSplit ? '1fr 1fr' : '1fr',
          gap: 1,
        }}
      >
        {relayFrameUrl ? (
          <img src={relayFrameUrl} alt="AR Telemetry Feed" className="ar-media" />
        ) : (
          <>
            <div style={{ position: 'relative', display: showSideOnly ? 'none' : 'block', minWidth: 0, height: '100%' }}>
              <video ref={frontVideoRef} playsInline muted autoPlay className="ar-media" />
              {showSplit && <span className="cam-split-tag">FRONT</span>}
            </div>
            <div style={{ position: 'relative', display: showSplit || showSideOnly ? 'block' : 'none', minWidth: 0, height: '100%' }}>
              <video ref={sideVideoRef} playsInline muted autoPlay className="ar-media" />
              {showSplit && <span className="cam-split-tag">SIDE · LOGITECH</span>}
            </div>
          </>
        )}

        {/* Iron Man 2 SVG Blueprint Reticle Overlay */}
        <svg className="ar-svg" viewBox="0 0 400 260" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <pattern id="arGrid" width="25" height="25" patternUnits="userSpaceOnUse">
              <path
                d="M 25 0 L 0 0 0 25"
                fill="none"
                stroke="rgba(56,232,255,0.12)"
                strokeWidth="0.6"
              />
            </pattern>
          </defs>
          <rect width="400" height="260" fill="url(#arGrid)" />

          <path d="M 12 36 L 12 12 L 42 12" fill="none" stroke="#38e8ff" strokeWidth="2" />
          <path d="M 358 12 L 388 12 L 388 36" fill="none" stroke="#38e8ff" strokeWidth="2" />
          <path d="M 12 224 L 12 248 L 42 248" fill="none" stroke="#38e8ff" strokeWidth="2" />
          <path d="M 358 248 L 388 248 L 388 224" fill="none" stroke="#38e8ff" strokeWidth="2" />

          <g className="ar-spin-cw" style={{ transformOrigin: '200px 130px' }}>
            <circle
              cx="200"
              cy="130"
              r="52"
              fill="none"
              stroke="rgba(56,232,255,0.65)"
              strokeWidth="1.2"
              strokeDasharray="16 10 4 10"
            />
          </g>
          <g className="ar-spin-ccw" style={{ transformOrigin: '200px 130px' }}>
            <circle
              cx="200"
              cy="130"
              r="34"
              fill="none"
              stroke="rgba(255,174,52,0.75)"
              strokeWidth="1.3"
              strokeDasharray="8 12"
            />
          </g>
          <line x1="186" y1="130" x2="214" y2="130" stroke="#38e8ff" strokeWidth="1" />
          <line x1="200" y1="116" x2="200" y2="144" stroke="#38e8ff" strokeWidth="1" />
        </svg>

        <div className="ar-hud-top">
          <span>{status}</span>
          <span>{clockText}</span>
        </div>

        {pins.map((pin) => (
          <div
            key={pin.id}
            className="ar-callout-pin"
            style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
          >
            <span className="ar-pin-dot" />
            <span className="ar-pin-card">{pin.label}</span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button
          type="button"
          className="btn-pill on"
          style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
          onClick={() => void handleScanAndPin()}
          disabled={scanning}
        >
          {scanning ? <RefreshCw size={12} className="spin" /> : <ScanEye size={12} />}
          {scanning ? 'Scanning Stereo...' : 'Scan & Pin Telemetry'}
        </button>

        {pins.length > 0 && (
          <button
            type="button"
            className="btn-pill"
            style={{ fontSize: 11 }}
            onClick={() => setPins([])}
          >
            <Sparkles size={11} /> Clear Pins
          </button>
        )}
      </div>
    </div>
  );
}
