import { useEffect, useRef, useState } from 'react';
import { RefreshCw, ScanEye, Sparkles } from 'lucide-react';
import { cameraManager } from '../services/cameraManager';
import { captureSingleVideoFrame } from '../services/visionCapture';
import { fetchVisionRelayLatestFrame } from '../services/visionRelayClient';
import type { CameraDeviceOption, JarvisConfig, VisualCapture } from '../types/jarvis';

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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ownedStreamRef = useRef<MediaStream | null>(null);

  const [prefs, setPrefs] = useState(() => cameraManager.getPrefs());
  const [devices, setDevices] = useState<CameraDeviceOption[]>(() =>
    cameraManager.getCachedDevices()
  );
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
      if (ownedStreamRef.current) {
        ownedStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        });
        ownedStreamRef.current = null;
        cameraManager.registerLiveVideo(null);
      }
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const startOptics = async () => {
      releaseOwned();
      setRelayFrameUrl(null);

      const { devices: enumerated } = await cameraManager.resolveSelectedId();
      if (!active) return;
      setDevices(enumerated);

      if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
        try {
          const { stream, label } = await cameraManager.openSelectedStream(960, 720);
          if (stream) {
            if (!active) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            ownedStreamRef.current = stream;
            const el = videoRef.current;
            if (el) {
              el.srcObject = stream;
              await el.play().catch(() => {});
              cameraManager.registerLiveVideo(el);
            }
            setStatus(`AR OPTICS LOCK • ${label.toUpperCase()}`);
            return;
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
  }, [config, visionOnline, prefs.selectedDeviceId]);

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
        const v = videoRef.current;
        if (v && v.videoWidth > 0) {
          capture = captureSingleVideoFrame(v, 'AR Telemetry Scan');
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {devices.length > 0 && (
        <select
          className="field"
          style={{ fontSize: 11, padding: '4px 8px' }}
          value={prefs.selectedDeviceId}
          onChange={(e) => cameraManager.setSelectedDevice(e.target.value)}
          aria-label="Select AR Camera"
        >
          {devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.preferred ? `★ ${d.label} (Preferred)` : d.label}
            </option>
          ))}
        </select>
      )}

      <div className="ar-viewport">
        {relayFrameUrl ? (
          <img src={relayFrameUrl} alt="AR Telemetry Feed" className="ar-media" />
        ) : (
          <video ref={videoRef} playsInline muted autoPlay className="ar-media" />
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
          {scanning ? 'Scanning Frame...' : 'Scan & Pin Telemetry'}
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
