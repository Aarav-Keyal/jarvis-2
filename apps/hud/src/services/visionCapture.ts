import type { CameraCaptureMode, JarvisConfig, VisualCapture } from '../types/jarvis';
import { cameraManager } from './cameraManager';
import { captureLaptopCamera, captureLaptopScreen } from './laptopAgentClient';
import { fetchVisionRelayLatestFrame, triggerVisionStudioRemote } from './visionRelayClient';

function drawCoverPanel(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  bannerText: string
): void {
  const sw =
    source instanceof HTMLVideoElement ? source.videoWidth || 640 : source.naturalWidth || 640;
  const sh =
    source instanceof HTMLVideoElement ? source.videoHeight || 480 : source.naturalHeight || 480;
  const srcAspect = sw / Math.max(1, sh);
  const dstAspect = dw / Math.max(1, dh);

  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;
  if (srcAspect > dstAspect) {
    cropW = Math.round(sh * dstAspect);
    sx = Math.round((sw - cropW) * 0.5);
  } else {
    cropH = Math.round(sw / dstAspect);
    sy = Math.round((sh - cropH) * 0.5);
  }

  ctx.drawImage(source, sx, sy, cropW, cropH, dx, dy, dw, dh);

  ctx.fillStyle = 'rgba(4, 9, 20, 0.78)';
  ctx.fillRect(dx, dy, dw, 28);
  ctx.font = '700 12px Inter, system-ui, sans-serif';
  ctx.fillStyle = '#38e8ff';
  ctx.fillText(bannerText, dx + 12, dy + 19);
}

/**
 * Stitches front + side video/image frames into a clean 1280x480 dual_camera JPEG.
 */
export function stitchStereoFrames(
  frontSource: HTMLVideoElement | HTMLImageElement,
  sideSource: HTMLVideoElement | HTMLImageElement,
  capturedVia = 'Dual Stereo (Front + Side Logitech)'
): VisualCapture {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize dual-camera canvas.');

  drawCoverPanel(ctx, frontSource, 0, 0, 640, 480, 'FRONT VIEW');
  drawCoverPanel(ctx, sideSource, 640, 0, 640, 480, 'SIDE VIEW · LOGITECH');

  ctx.fillStyle = '#38e8ff';
  ctx.fillRect(639, 0, 2, 480);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  return {
    base64: dataUrl.split(',')[1] || '',
    mime: 'image/jpeg',
    source: 'dual_camera',
    width: 1280,
    height: 480,
    capturedVia,
    camerasUsed: ['front', 'side'],
  };
}

export function captureSingleVideoFrame(
  video: HTMLVideoElement,
  capturedVia = 'Device Camera',
  roleUsed: 'front' | 'side' = 'front'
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
    camerasUsed: [roleUsed],
  };
}

async function openTempVideo(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  await new Promise((r) => setTimeout(r, 340));
  return video;
}

/**
 * Synchronized Dual-Angle Stereo Capture (Front Integrated + Side Logitech):
 * 1) Reuses live open Front & Side <video> streams if Hand Tracking / Webcam is active
 * 2) Otherwise opens temporary device stream(s), stitches 1280x480 dual_camera JPEG, and stops tracks
 * 3) Falls back cleanly to Python Laptop Agent GET /api/camera?mode=both or Vision Studio 8010
 */
export async function captureDualCameraFrame(
  cfg: JarvisConfig,
  laptopOnline: boolean,
  modeOverride?: CameraCaptureMode
): Promise<VisualCapture> {
  const prefs = cameraManager.getPrefs();
  const mode = modeOverride ?? prefs.mode;

  const liveFront = cameraManager.getLiveVideo('front');
  const liveSide = cameraManager.getLiveVideo('side');

  if (mode === 'both' && liveFront && liveSide) {
    return stitchStereoFrames(liveFront, liveSide, 'Dual Stereo (Live Hand Optics)');
  }

  if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
    const { frontId, sideId, hasDual } = await cameraManager.resolveRoleIds();

    if (mode === 'both' && (hasDual || (liveFront && sideId))) {
      let tempFront: MediaStream | null = null;
      let tempSide: MediaStream | null = null;
      try {
        const fVid =
          liveFront ||
          ((tempFront = await cameraManager.openRoleStream('front', 640, 480))
            ? await openTempVideo(tempFront)
            : null);
        const sVid =
          liveSide ||
          ((tempSide = await cameraManager.openRoleStream('side', 640, 480))
            ? await openTempVideo(tempSide)
            : null);

        if (fVid && sVid) {
          return stitchStereoFrames(fVid, sVid);
        }
        if (fVid) return captureSingleVideoFrame(fVid, 'Front Camera', 'front');
        if (sVid) return captureSingleVideoFrame(sVid, 'Side Logitech Camera', 'side');
      } catch {
        // Fall through cleanly to single-camera or Python backend
      } finally {
        tempFront?.getTracks().forEach((t) => t.stop());
        tempSide?.getTracks().forEach((t) => t.stop());
      }
    }

    // Single camera mode ("front" | "side" | single device fallback)
    const targetRole: 'front' | 'side' =
      mode === 'side' && (liveSide || sideId) ? 'side' : 'front';
    const existing = cameraManager.getLiveVideo(targetRole);
    if (existing) {
      return captureSingleVideoFrame(
        existing,
        targetRole === 'side' ? 'Side Logitech Camera' : 'Front Camera',
        targetRole
      );
    }

    if (frontId || sideId) {
      let tempStream: MediaStream | null = null;
      try {
        tempStream = await cameraManager.openRoleStream(targetRole, 960, 720);
        if (tempStream) {
          const v = await openTempVideo(tempStream);
          return captureSingleVideoFrame(
            v,
            targetRole === 'side' ? 'Side Logitech Camera' : 'Front Camera',
            targetRole
          );
        }
      } catch {
        // Fall through to Laptop Agent / Vision Studio
      } finally {
        tempStream?.getTracks().forEach((t) => t.stop());
      }
    }
  }

  // Fallback Tier 2: Python Laptop Agent Dual/Single Camera
  if (laptopOnline && cfg.localAgent) {
    try {
      const localCam = await captureLaptopCamera(cfg, mode);
      if (localCam) {
        return {
          base64: localCam.base64,
          mime: localCam.mime,
          source: localCam.imageSource,
          capturedVia:
            localCam.imageSource === 'dual_camera'
              ? 'Laptop Agent Dual Stereo (8000)'
              : 'Laptop Agent (8000)',
        };
      }
    } catch {
      // Fall through to Vision Studio relay
    }
  }

  // Fallback Tier 3: Vision Studio 8010
  if (cfg.visionRelay) {
    const relayFrame = await fetchVisionRelayLatestFrame(cfg);
    if (relayFrame) {
      void triggerVisionStudioRemote(cfg, 'snap_and_show', { source: 'jarvis_hud' });
      return {
        base64: relayFrame.base64,
        mime: relayFrame.mime,
        source: relayFrame.source,
        capturedVia: 'Vision Studio (8010)',
      };
    }
  }

  throw new Error('Camera unavailable on this device. Tap the Photo button to upload an image.');
}

export async function captureCameraFrame(
  cfg: JarvisConfig,
  laptopOnline: boolean,
  modeOverride?: CameraCaptureMode
): Promise<VisualCapture> {
  return captureDualCameraFrame(cfg, laptopOnline, modeOverride);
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
