import { useEffect, useRef, useState } from 'react';
import { RefreshCw, ScanEye, Sparkles } from 'lucide-react';
import type { JarvisConfig, VisualCapture } from '../types/jarvis';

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
  const streamRef = useRef<MediaStream | null>(null);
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

    const stopTracks = () => {
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) {
          try {
            t.stop();
          } catch {
            // Ignore stop error
          }
        }
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startBrowserCam = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('Optics unavailable in this browser');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'environment' },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStatus('OPTICS AR LOCK • LIVE');
      } catch {
        setStatus('Camera permission denied');
      }
    };

    if (visionOnline && config.visionRelay) {
      const base = config.visionRelay.trim().replace(/\/+$/, '');
      setStatus('VISION STUDIO 8010 • AR STREAM');
      const pullRelay = async () => {
        try {
          const r = await fetch(`${base}/api/frame`, { signal: AbortSignal.timeout(1800) });
          if (!r.ok) throw new Error('no frame');
          const d = (await r.json()) as { ok?: boolean; image_base64?: string };
          if (active && d.ok && d.image_base64) {
            setRelayFrameUrl(`data:image/jpeg;base64,${d.image_base64}`);
          } else if (active && !streamRef.current) {
            void startBrowserCam();
          }
        } catch {
          if (active && !streamRef.current) void startBrowserCam();
        }
      };
      void pullRelay();
      pollTimer = window.setInterval(() => void pullRelay(), 700);
    } else {
      void startBrowserCam();
    }

    return () => {
      active = false;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      stopTracks();
    };
  }, [config.visionRelay, visionOnline]);

  const handleScanAndPin = async () => {
    setScanning(true);
    try {
      let base64 = '';
      let w = 640;
      let h = 480;

      if (relayFrameUrl) {
        base64 = relayFrameUrl.split(',')[1] || '';
      } else if (videoRef.current && videoRef.current.videoWidth > 0) {
        const v = videoRef.current;
        w = v.videoWidth;
        h = v.videoHeight;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(v, 0, 0, w, h);
          base64 = c.toDataURL('image/jpeg', 0.88).split(',')[1] || '';
        }
      }

      if (!base64) {
        setStatus('No active optics frame yet');
        return;
      }

      const tags = await onScanArFrame({
        base64,
        mime: 'image/jpeg',
        source: 'camera',
        width: w,
        height: h,
        capturedVia: 'ar-telemetry',
      });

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="ar-viewport">
        {relayFrameUrl ? (
          <img src={relayFrameUrl} alt="AR Telemetry Feed" className="ar-media" />
        ) : (
          <video ref={videoRef} playsInline muted autoPlay className="ar-media" />
        )}

        {/* Iron Man 2 SVG Blueprint Reticle Overlay */}
        <svg className="ar-svg" viewBox="0 0 400 260" preserveAspectRatio="none" aria-hidden="true">
          {/* Subtle Blueprint Grid */}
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

          {/* Corner Tactical Brackets */}
          <path d="M 12 36 L 12 12 L 42 12" fill="none" stroke="#38e8ff" strokeWidth="2" />
          <path d="M 358 12 L 388 12 L 388 36" fill="none" stroke="#38e8ff" strokeWidth="2" />
          <path d="M 12 224 L 12 248 L 42 248" fill="none" stroke="#38e8ff" strokeWidth="2" />
          <path d="M 358 248 L 388 248 L 388 224" fill="none" stroke="#38e8ff" strokeWidth="2" />

          {/* Rotating Center Reticle */}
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

        {/* Live Telemetry Readout */}
        <div className="ar-hud-top">
          <span>{status}</span>
          <span>{clockText}</span>
        </div>

        {/* Floating Stark Callout Pins from Vision Analysis */}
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
