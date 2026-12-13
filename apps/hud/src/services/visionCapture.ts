import type { JarvisConfig, VisualCapture } from '../types/jarvis';
import { cameraManager } from './cameraManager';
import { captureLaptopCamera, captureLaptopScreen } from './laptopAgentClient';
import { fetchVisionRelayLatestFrame, triggerVisionStudioRemote } from './visionRelayClient';

export function captureSingleVideoFrame(
  video: HTMLVideoElement,
  capturedVia = 'Device Camera'
): VisualCapture {
  const vw = video.videoWidth || 960;
  const vh = video.videoHeight || 720;
  const maxW = 960;
  const scale = vw > maxW ? maxW / vw : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize camera canvas.');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  return {
    base64: dataUrl.split(',')[1] || '',
    mime: 'image/jpeg',
    source: 'camera',
    width: canvas.width,
    height: canvas.height,
    capturedVia,
  };
}

/**
 * Clean 3-Tier Single-Camera Capture (Logitech Preferred, Zero Dual-Cam Locks):
 * 1) Active Webcam/AR widget video stream or selected single browser camera
 * 2) Windows Laptop Agent port 8000 /api/camera
 * 3) Vision Studio port 8010 /api/latest-frame
 */
export async function captureCameraFrame(
  cfg: JarvisConfig,
  laptopOnline: boolean
): Promise<VisualCapture> {
  const existing = cameraManager.getLiveVideo();
  if (existing) {
    return captureSingleVideoFrame(existing, 'Live Camera');
  }

  if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
    let tempStream: MediaStream | null = null;
    try {
      const opened = await cameraManager.openSelectedStream(960, 720);
      tempStream = opened.stream;
      if (tempStream) {
        const video = document.createElement('video');
        video.srcObject = tempStream;
        video.muted = true;
        video.playsInline = true;
        await video.play();
        await new Promise((r) => setTimeout(r, 320));
        return captureSingleVideoFrame(video, opened.label || 'Device Camera');
      }
    } catch {
      // Fall through cleanly to Python backend / Vision Studio
    } finally {
      tempStream?.getTracks().forEach((t) => t.stop());
    }
  }

  if (laptopOnline && cfg.localAgent) {
    try {
      const localCam = await captureLaptopCamera(cfg);
      if (localCam) {
        return {
          base64: localCam.base64,
          mime: localCam.mime,
          source: 'camera',
          capturedVia: 'Laptop Agent (8000)',
        };
      }
    } catch {
      // Fall through to Vision Studio relay
    }
  }

  if (cfg.visionRelay) {
    const relayFrame = await fetchVisionRelayLatestFrame(cfg);
    if (relayFrame) {
      void triggerVisionStudioRemote(cfg, 'snap_and_show', { source: 'jarvis_hud' });
      return {
        base64: relayFrame.base64,
        mime: relayFrame.mime,
        source: 'camera',
        capturedVia: 'Vision Studio (8010)',
      };
    }
  }

  throw new Error('Camera unavailable on this device. Tap the Photo button to upload an image.');
}

/**
 * Smart 2-Tier Screen Capture:
 * 1) Port 8000 Laptop Agent /api/screen
 * 2) Browser getDisplayMedia
 */
export async function captureScreenFrame(
  cfg: JarvisConfig,
  laptopOnline: boolean
): Promise<VisualCapture> {
  if (laptopOnline && cfg.localAgent) {
    try {
      const localScreen = await captureLaptopScreen(cfg);
      if (localScreen) {
        return {
          base64: localScreen.base64,
          mime: localScreen.mime,
          source: 'screen',
          capturedVia: 'Laptop Agent (8000)',
        };
      }
    } catch {
      // Fall through to browser display capture
    }
  }

  if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      await new Promise((r) => setTimeout(r, 350));

      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const maxW = 1280;
      const scale = vw > maxW ? maxW / vw : 1;

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize screen canvas.');
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const base64 = dataUrl.split(',')[1] || '';

      return {
        base64,
        mime: 'image/jpeg',
        source: 'screen',
        width: canvas.width,
        height: canvas.height,
        capturedVia: 'Display Share',
      };
    } finally {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    }
  }

  throw new Error(
    'Screen scan needs Windows Laptop Agent or Desktop Chrome. On iPad/Android, tap the Photo button to upload a screenshot!'
  );
}

/**
 * Compress any uploaded photo, homework sheet, or screenshot up to 1280px JPEG.
 */
export function compressImageFile(file: File): Promise<VisualCapture> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 1280;
        const largest = Math.max(img.width, img.height);
        const scale = largest > maxDim ? maxDim / largest : 1;

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        resolve({
          base64: dataUrl.split(',')[1] || '',
          mime: 'image/jpeg',
          source: 'camera',
          width: canvas.width,
          height: canvas.height,
          capturedVia: 'Uploaded Image',
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
