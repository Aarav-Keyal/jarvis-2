import { useEffect, useRef, useState } from 'react';
import { Camera, ExternalLink, FlipHorizontal2 } from 'lucide-react';
import { fetchVisionRelayLatestFrame } from '../services/visionRelayClient';
import type { JarvisConfig, VisualCapture } from '../types/jarvis';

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
  const streamRef = useRef<MediaStream | null>(null);
  const [mirror, setMirror] = useState(true);
  const [relayImg, setRelayImg] = useState<string | null>(null);
  const [status, setStatus] = useState('Initializing optics...');

  useEffect(() => {
    let active = true;
    let pollId: number | null = null;

    const stopStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        });
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startOptics = async () => {
      // Try device camera first unless Vision Studio already locks hardware
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 960 } },
            audio: false,
          });
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }
          setRelayImg(null);
          setStatus('LIVE OPTICS');
          return;
        } catch {
          // Fall back to Vision Studio Relay polling if hardware is held by Vision Studio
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
      stopStream();
    };
  }, [config]);

  const handleSnap = () => {
    if (relayImg) {
      const b64 = relayImg.split(',')[1] || '';
      onSnapAndAsk({
        base64: b64,
        mime: 'image/jpeg',
        source: 'camera',
        capturedVia: 'Webcam Widget (Relay)',
      });
      return;
    }

    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const maxW = 960;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    onSnapAndAsk({
      base64: dataUrl.split(',')[1] || '',
      mime: 'image/jpeg',
      source: 'camera',
      width: canvas.width,
      height: canvas.height,
      capturedVia: 'Webcam Widget',
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
              width: 44,
              height: 44,
              borderRadius: '50%',
              border: '1px dashed rgba(var(--accent-rgb), 0.55)',
            }}
          />
        </div>

        <span
          className="badge"
          style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(5,7,12,0.78)' }}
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
          <Camera size={13} /> Snap & Ask Jarvis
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
