import { useEffect, useRef, useState } from 'react';
import { Camera, ExternalLink, FlipHorizontal2 } from 'lucide-react';
import { cameraManager } from '../services/cameraManager';
import { captureSingleVideoFrame } from '../services/visionCapture';
import { fetchVisionRelayLatestFrame } from '../services/visionRelayClient';
import type { CameraDeviceOption, JarvisConfig, VisualCapture } from '../types/jarvis';

interface WebcamWidgetProps {
  config: JarvisConfig;
  visionOnline: boolean;
  onSnapAndAsk: (capture: VisualCapture) => void;
  onOpenVisionStudio: () => void;
}

export function WebcamWidget({
  config,
  visionOnline,
  onSnapAndAsk,
  onOpenVisionStudio,
}: WebcamWidgetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ownedStreamRef = useRef<MediaStream | null>(null);

  const [prefs, setPrefs] = useState(() => cameraManager.getPrefs());
  const [devices, setDevices] = useState<CameraDeviceOption[]>(() =>
    cameraManager.getCachedDevices()
  );
  const [mirror, setMirror] = useState(true);
  const [relayImg, setRelayImg] = useState<string | null>(null);
  const [status, setStatus] = useState('Initializing optics...');

  useEffect(() => {
    const syncPrefs = () => {
      setPrefs(cameraManager.getPrefs());
      setDevices(cameraManager.getCachedDevices());
    };
    return cameraManager.subscribe(syncPrefs);
  }, []);

  useEffect(() => {
    let active = true;
    let pollId: number | null = null;

    const releaseOwned = () => {
      if (ownedStreamRef.current) {
        ownedStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore stop error
          }
        });
        ownedStreamRef.current = null;
        cameraManager.registerLiveVideo(null);
      }
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const startOptics = async () => {
      releaseOwned();
      setRelayImg(null);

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
            setStatus(`${label.toUpperCase()} • LIVE`);
            return;
          }
        } catch {
          // Fall back cleanly to Vision Studio Relay
        }
      }

      if (config.visionRelay) {
        setStatus('VISION STUDIO RELAY (8010)');
        const pull = async () => {
          const frame = await fetchVisionRelayLatestFrame(config);
          if (active && frame) {
            setRelayImg(`data:${frame.mime};base64,${frame.base64}`);
          }
        };
        void pull();
        pollId = window.setInterval(() => void pull(), 800);
      } else {
        setStatus('Camera blocked or unavailable');
      }
    };

    void startOptics();

    return () => {
      active = false;
      if (pollId !== null) window.clearInterval(pollId);
      releaseOwned();
    };
  }, [config, prefs.selectedDeviceId]);

  const handleSnap = () => {
    if (relayImg) {
      onSnapAndAsk({
        base64: relayImg.split(',')[1] || '',
        mime: 'image/jpeg',
        source: 'camera',
        capturedVia: 'Webcam Widget (Relay)',
      });
      return;
    }

    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    onSnapAndAsk(captureSingleVideoFrame(v, 'Webcam Widget'));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {/* Clean Single Camera Selector (Logitech Preferred) */}
      {devices.length > 0 && (
        <select
          className="field"
          style={{ fontSize: 11, padding: '4px 8px' }}
          value={prefs.selectedDeviceId}
          onChange={(e) => cameraManager.setSelectedDevice(e.target.value)}
          aria-label="Select Camera"
        >
          {devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.preferred ? `★ ${d.label} (Preferred)` : d.label}
            </option>
          ))}
        </select>
      )}

      {/* Live Video Viewfinder */}
      <div
        style={{
          position: 'relative',
          borderRadius: 12,
          overflow: 'hidden',
          background: '#03050a',
          border: '1px solid rgba(var(--accent-rgb), 0.35)',
          aspectRatio: '16 / 10',
        }}
      >
        {relayImg ? (
          <img
            src={relayImg}
            alt="Vision Studio Live Feed"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: mirror ? 'scaleX(-1)' : undefined,
            }}
          />
        ) : (
          <video
            ref={videoRef}
            muted
            playsInline
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: mirror ? 'scaleX(-1)' : undefined,
            }}
          />
        )}

        {/* Stark Reticle Overlay */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              border: '1px dashed rgba(var(--accent-rgb), 0.5)',
            }}
          />
        </div>

        <span
          className="badge"
          style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(5,7,12,0.8)', fontSize: 9 }}
        >
          {status}
        </span>

        <button
          type="button"
          className="hw-btn"
          style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(5,7,12,0.75)' }}
          onClick={() => setMirror((m) => !m)}
          title="Flip Mirror"
        >
          <FlipHorizontal2 size={12} />
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          className="btn-pill on"
          style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
          onClick={handleSnap}
        >
          <Camera size={13} /> Snap &amp; Ask Jarvis
        </button>
        {(visionOnline || config.visionRelay) && (
          <button
            type="button"
            className="btn-pill"
            style={{ fontSize: 11 }}
            onClick={onOpenVisionStudio}
            title="Open Full Vision Studio HUD (8010)"
          >
            <ExternalLink size={12} /> Studio
          </button>
        )}
      </div>
    </div>
  );
}
