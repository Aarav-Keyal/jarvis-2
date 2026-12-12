import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Camera, ExternalLink, FlipHorizontal2 } from 'lucide-react';
import { cameraManager } from '../services/cameraManager';
import { captureSingleVideoFrame, stitchStereoFrames } from '../services/visionCapture';
import { fetchVisionRelayLatestFrame } from '../services/visionRelayClient';
import type {
  CameraCaptureMode,
  CameraDeviceOption,
  JarvisConfig,
  VisualCapture,
} from '../types/jarvis';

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
  const frontVideoRef = useRef<HTMLVideoElement | null>(null);
  const sideVideoRef = useRef<HTMLVideoElement | null>(null);
  const ownedFrontRef = useRef<MediaStream | null>(null);
  const ownedSideRef = useRef<MediaStream | null>(null);

  const [prefs, setPrefs] = useState(() => cameraManager.getPrefs());
  const [devices, setDevices] = useState<CameraDeviceOption[]>(() =>
    cameraManager.getCachedDevices()
  );
  const [dualLive, setDualLive] = useState(false);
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
      if (ownedFrontRef.current) {
        ownedFrontRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore stop error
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
            // Ignore stop error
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
      setRelayImg(null);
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
              setStatus('DUAL STEREO • FRONT + SIDE');
              return;
            }
            if (okF || okS) {
              setDualLive(false);
              setStatus(okF ? 'FRONT CAMERA LIVE' : 'SIDE LOGITECH LIVE');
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
              setStatus(wantSide ? 'SIDE LOGITECH LIVE' : 'FRONT CAMERA LIVE');
              return;
            }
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
  }, [config, prefs.mode, prefs.frontDeviceId, prefs.sideDeviceId]);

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

    const fVid = frontVideoRef.current;
    const sVid = sideVideoRef.current;
    if (dualLive && fVid && fVid.videoWidth > 0 && sVid && sVid.videoWidth > 0) {
      onSnapAndAsk(stitchStereoFrames(fVid, sVid, 'Webcam Dual Stereo'));
      return;
    }

    const activeRole: 'front' | 'side' =
      prefs.mode === 'side' && sVid && sVid.videoWidth > 0 ? 'side' : 'front';
    const v = activeRole === 'side' ? sVid : fVid;
    if (!v || !v.videoWidth) return;
    onSnapAndAsk(captureSingleVideoFrame(v, `Webcam Widget (${activeRole})`, activeRole));
  };

  const setMode = (m: CameraCaptureMode) => cameraManager.setCaptureMode(m);
  const showSplit = dualLive || (prefs.mode === 'both' && devices.length >= 2);
  const showSideOnly = !showSplit && prefs.mode === 'side' && devices.length >= 2;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {/* Dual/Single Camera Controls */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {(['both', 'front', 'side'] as CameraCaptureMode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`btn-pill${prefs.mode === m ? ' on' : ''}`}
            style={{ fontSize: 10, padding: '2px 8px' }}
            disabled={m !== 'front' && devices.length < 2 && m === 'side'}
            onClick={() => setMode(m)}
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
            title="Swap Front / Side Cameras"
          >
            <ArrowLeftRight size={10} /> Swap
          </button>
        )}
      </div>

      {/* Live Video Split or Single Viewfinder */}
      <div
        style={{
          position: 'relative',
          borderRadius: 12,
          overflow: 'hidden',
          background: '#03050a',
          border: '1px solid rgba(var(--accent-rgb), 0.35)',
          aspectRatio: showSplit ? '16 / 8' : '16 / 10',
          display: 'grid',
          gridTemplateColumns: showSplit ? '1fr 1fr' : '1fr',
          gap: 1,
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
          <>
            <div
              style={{
                position: 'relative',
                display: showSideOnly ? 'none' : 'block',
                minWidth: 0,
                height: '100%',
              }}
            >
              <video
                ref={frontVideoRef}
                muted
                playsInline
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: mirror ? 'scaleX(-1)' : undefined,
                }}
              />
              {showSplit && (
                <span className="cam-split-tag">FRONT</span>
              )}
            </div>

            <div
              style={{
                position: 'relative',
                display: showSplit || showSideOnly ? 'block' : 'none',
                minWidth: 0,
                height: '100%',
              }}
            >
              <video
                ref={sideVideoRef}
                muted
                playsInline
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
              {showSplit && (
                <span className="cam-split-tag">SIDE · LOGITECH</span>
              )}
            </div>
          </>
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
          <Camera size={13} /> {showSplit ? 'Snap Dual Stereo & Ask' : 'Snap & Ask Jarvis'}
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
