import type { HandGestureType, HandLandmarkPoint, HandTelemetryFrame } from '../types/jarvis';
import { cameraManager } from './cameraManager';

const MP_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MP_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a: HandLandmarkPoint, b: HandLandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(lm: HandLandmarkPoint[], tipIdx: number, pipIdx: number): boolean {
  const wrist = lm[0];
  const tip = lm[tipIdx];
  const pip = lm[pipIdx];
  if (!wrist || !tip || !pip) return false;
  return dist2D(tip, wrist) > dist2D(pip, wrist) * 1.1;
}

function isFingerCurled(lm: HandLandmarkPoint[], tipIdx: number, pipIdx: number): boolean {
  const wrist = lm[0];
  const tip = lm[tipIdx];
  const pip = lm[pipIdx];
  if (!wrist || !tip || !pip) return false;
  return dist2D(tip, wrist) < dist2D(pip, wrist) * 1.03;
}

function isThumbExtended(lm: HandLandmarkPoint[]): boolean {
  const thumbTip = lm[4];
  const indexMcp = lm[5];
  const pinkyMcp = lm[17];
  if (!thumbTip || !indexMcp || !pinkyMcp) return false;
  return dist2D(thumbTip, pinkyMcp) > dist2D(indexMcp, pinkyMcp) * 1.26;
}

function getPalmCenter(lm: HandLandmarkPoint[]): { x: number; y: number } {
  const pts = [lm[0], lm[5], lm[9], lm[17]].filter(Boolean) as HandLandmarkPoint[];
  if (pts.length === 0) return { x: 0.5, y: 0.5 };
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / pts.length, y: sy / pts.length };
}

function isPinching(
  lm: HandLandmarkPoint[],
  threshold = 0.085
): { active: boolean; mid: { x: number; y: number } } {
  const thumb = lm[4];
  const index = lm[8];
  if (!thumb || !index) return { active: false, mid: { x: 0.5, y: 0.5 } };
  const d = dist2D(thumb, index);
  const middleCurled = isFingerCurled(lm, 12, 10);
  const ringCurled = isFingerCurled(lm, 16, 14);
  const pinkyCurled = isFingerCurled(lm, 20, 18);
  const notTightFist = !(middleCurled && ringCurled && pinkyCurled);
  return {
    active: d < threshold && notTightFist,
    mid: { x: (thumb.x + index.x) * 0.5, y: (thumb.y + index.y) * 0.5 },
  };
}

export interface HandTrackingCallbacks {
  onFrame: (frame: HandTelemetryFrame) => void;
  onStatus?: (loading: boolean, active: boolean, error?: string, dualActive?: boolean) => void;
}

interface MediaPipeLandmarker {
  detectForVideo: (video: HTMLVideoElement, timestampMs: number) => {
    landmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
  };
  close?: () => void;
}

export class HandTrackingEngine {
  private landmarker: MediaPipeLandmarker | null = null;

  private frontStream: MediaStream | null = null;
  private sideStream: MediaStream | null = null;
  private frontVideo: HTMLVideoElement | null = null;
  private sideVideo: HTMLVideoElement | null = null;

  private rafId: number | null = null;
  private active = false;
  private airDrawMode = false;
  private callbacks: HandTrackingCallbacks | null = null;

  private smoothedFront: HandLandmarkPoint[][] = [];
  private smoothedSide: HandLandmarkPoint[][] = [];
  private latestSideHands: HandLandmarkPoint[][] = [];

  private prevHandPos: { x: number; y: number } | null = null;
  private prevSource: 'front' | 'side' | null = null;
  private prevWristX: number | null = null;
  private lastSwipeAt = 0;

  private fistStartAt: number | null = null;
  private fistFired = false;

  private twoHandStartDist: number | null = null;
  private twoHandStartExplode = 0;
  private externalExplodeValue = 0;

  private baseSideDepthX: number | null = null;
  private smoothDepthDelta = 0;

  private lastFrontVideoTime = -1;
  private lastSideVideoTime = -1;
  private lastTimestampMs = 0;
  private sideTickCount = 0;

  public setAirDrawMode(enabled: boolean): void {
    this.airDrawMode = enabled;
  }

  public syncExternalExplode(val: number): void {
    if (this.twoHandStartDist === null) {
      this.externalExplodeValue = Math.max(0, Math.min(1, val));
    }
  }

  public isRunning(): boolean {
    return this.active;
  }

  public hasDualStreams(): boolean {
    return Boolean(this.frontStream && this.sideStream);
  }

  private createHiddenVideo(stream: MediaStream): HTMLVideoElement {
    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.srcObject = stream;
    video.style.cssText =
      'position:fixed;width:2px;height:2px;opacity:0.001;pointer-events:none;left:-10px;top:-10px;';
    document.body.appendChild(video);
    return video;
  }

  private nextTimestampMs(): number {
    const now = performance.now();
    this.lastTimestampMs = Math.max(now, this.lastTimestampMs + 1);
    return this.lastTimestampMs;
  }

  public async start(callbacks: HandTrackingCallbacks): Promise<boolean> {
    this.callbacks = callbacks;
    if (this.active) return true;

    callbacks.onStatus?.(true, false, undefined, false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Webcam API unavailable in this browser.');
      }

      const fStream = await cameraManager.openRoleStream('front', 640, 480);
      if (!fStream) {
        throw new Error('Could not open primary front camera for hand tracking.');
      }
      this.frontStream = fStream;
      const fVid = this.createHiddenVideo(fStream);
      await fVid.play();
      this.frontVideo = fVid;
      cameraManager.registerLiveVideo('front', fVid);

      // Optional Side Logitech Camera for dual-angle fusion & depth
      const { hasDual } = await cameraManager.resolveRoleIds();
      if (hasDual) {
        const sStream = await cameraManager.openRoleStream('side', 640, 480);
        if (sStream) {
          try {
            this.sideStream = sStream;
            const sVid = this.createHiddenVideo(sStream);
            await sVid.play();
            this.sideVideo = sVid;
            cameraManager.registerLiveVideo('side', sVid);
          } catch {
            sStream.getTracks().forEach((t) => t.stop());
            this.sideStream = null;
          }
        }
      }

      if (!this.landmarker) {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM_CDN);
        try {
          this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: MP_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch {
          this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: MP_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }
      }

      this.active = true;
      this.lastFrontVideoTime = -1;
      this.lastSideVideoTime = -1;
      this.lastTimestampMs = 0;
      const dualActive = Boolean(this.frontVideo && this.sideVideo);
      callbacks.onStatus?.(false, true, undefined, dualActive);
      this.runLoop();
      return true;
    } catch (err) {
      this.stop();
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start MediaPipe Hand Tracking (check camera permission or internet for model load).';
      callbacks.onStatus?.(false, false, msg, false);
      return false;
    }
  }

  private smoothLandmarks(
    rawHands: Array<Array<{ x: number; y: number; z?: number }>>,
    cache: HandLandmarkPoint[][],
    mirrorX: boolean
  ): HandLandmarkPoint[][] {
    const smoothed: HandLandmarkPoint[][] = [];
    for (let h = 0; h < rawHands.length; h++) {
      const raw = rawHands[h]!;
      const prev = cache[h];
      const nextHand: HandLandmarkPoint[] = [];

      for (let i = 0; i < raw.length; i++) {
        const r = raw[i]!;
        const rx = mirrorX ? 1 - r.x : r.x;
        const ry = r.y;
        const rz = r.z ?? 0;

        const p = prev?.[i];
        if (!p || Math.hypot(rx - p.x, ry - p.y) > 0.28) {
          nextHand.push({ x: rx, y: ry, z: rz });
        } else {
          const alpha = 0.35;
          nextHand.push({
            x: p.x + (rx - p.x) * alpha,
            y: p.y + (ry - p.y) * alpha,
            z: p.z + (rz - p.z) * alpha,
          });
        }
      }
      smoothed.push(nextHand);
    }
    return smoothed;
  }

  private runLoop(): void {
    const step = () => {
      if (!this.active || !this.frontVideo || !this.landmarker) return;
      this.rafId = requestAnimationFrame(step);

      let updatedFront = false;
      if (
        this.frontVideo.readyState >= 2 &&
        this.frontVideo.currentTime !== this.lastFrontVideoTime
      ) {
        this.lastFrontVideoTime = this.frontVideo.currentTime;
        try {
          const res = this.landmarker.detectForVideo(this.frontVideo, this.nextTimestampMs());
          this.smoothedFront = this.smoothLandmarks(res?.landmarks || [], this.smoothedFront, true);
          updatedFront = true;
        } catch {
          // Ignore transient MediaPipe frame decode error
        }
      }

      // Staggered ~15-20 FPS inference on Side Logitech Camera when available
      this.sideTickCount = (this.sideTickCount + 1) % 2;
      if (
        this.sideTickCount === 0 &&
        this.sideVideo &&
        this.sideVideo.readyState >= 2 &&
        this.sideVideo.currentTime !== this.lastSideVideoTime
      ) {
        this.lastSideVideoTime = this.sideVideo.currentTime;
        try {
          const resSide = this.landmarker.detectForVideo(this.sideVideo, this.nextTimestampMs());
          this.smoothedSide = this.smoothLandmarks(resSide?.landmarks || [], this.smoothedSide, false);
          this.latestSideHands = this.smoothedSide;
        } catch {
          // Ignore transient side frame decode error
        }
      }

      if (updatedFront) {
        const frame = this.classifyDualCameraGestures(this.smoothedFront, this.latestSideHands);
        this.callbacks?.onFrame(frame);
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  private classifyDualCameraGestures(
    frontHands: HandLandmarkPoint[][],
    sideHands: HandLandmarkPoint[][]
  ): HandTelemetryFrame {
    const now = performance.now();
    const dualActive = Boolean(this.sideVideo);

    const hasFront = frontHands.length > 0;
    const hasSide = sideHands.length > 0;
    const activeHands = hasFront ? frontHands : sideHands;
    const sourceRole: 'front' | 'side' = hasFront ? 'front' : 'side';
    const activeCameraRole: HandTelemetryFrame['activeCameraRole'] =
      hasFront && hasSide ? 'both' : hasFront ? 'front' : hasSide ? 'side' : 'none';

    let gesture: HandGestureType = 'NONE';
    let handDelta = { dx: 0, dy: 0 };
    let pinchDelta = { dx: 0, dy: 0 };
    let pointer = { x: 0.5, y: 0.5 };
    let explodeValue: number | null = null;
    let airDrawPoint: { x: number; y: number } | null = null;
    let palmSwipeDir: -1 | 0 | 1 = 0;

    // Side Camera true Z-depth estimation when both cameras see hands
    if (hasFront && hasSide && sideHands[0]?.[0]) {
      const sideWristX = sideHands[0][0].x;
      if (this.baseSideDepthX === null) {
        this.baseSideDepthX = sideWristX;
      }
      const rawDepth = Math.max(-0.26, Math.min(0.26, (sideWristX - this.baseSideDepthX) * 0.9));
      this.smoothDepthDelta += (rawDepth - this.smoothDepthDelta) * 0.25;
    } else if (!hasSide) {
      this.baseSideDepthX = null;
      this.smoothDepthDelta *= 0.9;
    }

    if (activeHands.length === 0) {
      this.prevHandPos = null;
      this.prevSource = null;
      this.prevWristX = null;
      this.twoHandStartDist = null;
      this.fistStartAt = null;
      this.fistFired = false;
      return {
        handsCount: 0,
        dualActive,
        activeCameraRole,
        gesture,
        handDelta,
        pinchDelta,
        depthDelta: this.smoothDepthDelta,
        pointer,
        explodeValue,
        airDrawPoint,
        palmSwipeDir,
        hands: [],
      };
    }

    const h0 = activeHands[0]!;
    const wrist0 = h0[0];
    const indexTip0 = h0[8];
    const palm0 = getPalmCenter(h0);
    if (indexTip0) pointer = { x: indexTip0.x, y: indexTip0.y };

    // Reset previous delta anchor cleanly when seamlessly handing off front <-> side
    if (this.prevSource !== null && this.prevSource !== sourceRole) {
      this.prevHandPos = null;
    }
    this.prevSource = sourceRole;

    // 1. Two-Hand Pinch & Pull/Push (Explode / Expand Rings)
    if (activeHands.length >= 2) {
      const h1 = activeHands[1]!;
      const p0 = isPinching(h0, 0.085);
      const p1 = isPinching(h1, 0.085);
      if (p0.active && p1.active) {
        const d = Math.hypot(p0.mid.x - p1.mid.x, p0.mid.y - p1.mid.y);
        if (this.twoHandStartDist === null) {
          this.twoHandStartDist = d;
          this.twoHandStartExplode = this.externalExplodeValue;
        }
        const deltaDist = d - this.twoHandStartDist;
        explodeValue = Math.max(0, Math.min(1, this.twoHandStartExplode + deltaDist * 2.5));
        this.externalExplodeValue = explodeValue;
        gesture = 'TWO_HAND_EXPLODE';
        this.prevHandPos = null;
        this.fistStartAt = null;
        this.fistFired = false;
        return {
          handsCount: activeHands.length,
          dualActive,
          activeCameraRole,
          gesture,
          handDelta,
          pinchDelta,
          depthDelta: this.smoothDepthDelta,
          pointer,
          explodeValue,
          airDrawPoint,
          palmSwipeDir,
          hands: activeHands,
        };
      }
    }
    this.twoHandStartDist = null;

    // 2. Open-Palm Rapid Horizontal Swipe
    const idxExt = isFingerExtended(h0, 8, 6);
    const midExt = isFingerExtended(h0, 12, 10);
    const ringExt = isFingerExtended(h0, 16, 14);
    const pinkyExt = isFingerExtended(h0, 20, 18);
    const thumbExt = isThumbExtended(h0);

    if (thumbExt && idxExt && midExt && ringExt && pinkyExt && wrist0) {
      if (this.prevWristX !== null) {
        const vx = wrist0.x - this.prevWristX;
        if (Math.abs(vx) > 0.095 && now - this.lastSwipeAt > 900) {
          this.lastSwipeAt = now;
          gesture = 'PALM_FLICK';
          palmSwipeDir = vx > 0 ? 1 : -1;
        }
      }
      this.prevWristX = wrist0.x;
    } else {
      this.prevWristX = wrist0 ? wrist0.x : null;
    }

    if (gesture === 'PALM_FLICK') {
      this.prevHandPos = palm0;
      this.fistStartAt = null;
      this.fistFired = false;
      return {
        handsCount: activeHands.length,
        dualActive,
        activeCameraRole,
        gesture,
        handDelta,
        pinchDelta,
        depthDelta: this.smoothDepthDelta,
        pointer,
        explodeValue,
        airDrawPoint,
        palmSwipeDir,
        hands: activeHands,
      };
    }

    // 3. Closed Fist Hold (> 450ms) -> Reassemble / Snap Upright
    const allCurled =
      isFingerCurled(h0, 8, 6) &&
      isFingerCurled(h0, 12, 10) &&
      isFingerCurled(h0, 16, 14) &&
      isFingerCurled(h0, 20, 18);
    if (allCurled) {
      if (this.fistStartAt === null) {
        this.fistStartAt = now;
        this.fistFired = false;
      } else if (!this.fistFired && now - this.fistStartAt > 450) {
        this.fistFired = true;
        gesture = 'FIST_REASSEMBLE';
        this.externalExplodeValue = 0;
        explodeValue = 0;
      }
      this.prevHandPos = null;
      return {
        handsCount: activeHands.length,
        dualActive,
        activeCameraRole,
        gesture,
        handDelta,
        pinchDelta,
        depthDelta: this.smoothDepthDelta,
        pointer,
        explodeValue,
        airDrawPoint,
        palmSwipeDir,
        hands: activeHands,
      };
    } else {
      this.fistStartAt = null;
      this.fistFired = false;
    }

    // 4. Air-Draw Mode Gestures (Peace Lift & Index Point)
    if (this.airDrawMode) {
      const midCurled = isFingerCurled(h0, 12, 10);
      const ringCurled = isFingerCurled(h0, 16, 14);
      const pinkyCurled = isFingerCurled(h0, 20, 18);

      if (idxExt && midExt && ringCurled && pinkyCurled) {
        gesture = 'PEACE_LIFT';
        this.prevHandPos = null;
        return {
          handsCount: activeHands.length,
          dualActive,
          activeCameraRole,
          gesture,
          handDelta,
          pinchDelta,
          depthDelta: this.smoothDepthDelta,
          pointer,
          explodeValue,
          airDrawPoint: null,
          palmSwipeDir,
          hands: activeHands,
        };
      }

      const pinchDraw = isPinching(h0, 0.065);
      if (idxExt && midCurled && ringCurled && pinkyCurled && !pinchDraw.active && indexTip0) {
        gesture = 'AIR_DRAW';
        airDrawPoint = { x: indexTip0.x, y: indexTip0.y };
        this.prevHandPos = null;
        return {
          handsCount: activeHands.length,
          dualActive,
          activeCameraRole,
          gesture,
          handDelta,
          pinchDelta,
          depthDelta: this.smoothDepthDelta,
          pointer,
          explodeValue,
          airDrawPoint,
          palmSwipeDir,
          hands: activeHands,
        };
      }
    }

    // 5. Default Hand Control = Free Orbit + Pinch Turbo (1.8x boost when pinched!)
    const pinch = isPinching(h0, 0.085);
    const trackPt = pinch.active ? pinch.mid : palm0;

    if (this.prevHandPos) {
      const rawDx = trackPt.x - this.prevHandPos.x;
      const rawDy = trackPt.y - this.prevHandPos.y;
      const deadzone = 0.004;
      const dx = Math.abs(rawDx) > deadzone ? rawDx : 0;
      const dy = Math.abs(rawDy) > deadzone ? rawDy : 0;
      const mult = pinch.active ? 1.8 : 1.0;

      handDelta = { dx: dx * mult, dy: dy * mult };
      if (pinch.active) {
        pinchDelta = handDelta;
      }
    }
    this.prevHandPos = trackPt;
    gesture = pinch.active ? 'PINCH_GRAB' : 'FREE_ORBIT';

    return {
      handsCount: activeHands.length,
      dualActive,
      activeCameraRole,
      gesture,
      handDelta,
      pinchDelta,
      depthDelta: this.smoothDepthDelta,
      pointer,
      explodeValue,
      airDrawPoint,
      palmSwipeDir,
      hands: activeHands,
    };
  }

  /**
   * Stops animation loop and releases BOTH front & side camera hardware streams (LED off).
   */
  public stop(): void {
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    cameraManager.registerLiveVideo('front', null);
    cameraManager.registerLiveVideo('side', null);

    for (const s of [this.frontStream, this.sideStream]) {
      if (s) {
        for (const track of s.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore stop error
          }
        }
      }
    }
    this.frontStream = null;
    this.sideStream = null;

    for (const v of [this.frontVideo, this.sideVideo]) {
      if (v) {
        v.srcObject = null;
        v.remove();
      }
    }
    this.frontVideo = null;
    this.sideVideo = null;

    this.smoothedFront = [];
    this.smoothedSide = [];
    this.latestSideHands = [];
    this.prevHandPos = null;
    this.prevSource = null;
    this.prevWristX = null;
    this.baseSideDepthX = null;
    this.smoothDepthDelta = 0;
    this.twoHandStartDist = null;
    this.fistStartAt = null;
    this.fistFired = false;
    this.callbacks?.onStatus?.(false, false, undefined, false);
  }
}

export const handTrackingEngine = new HandTrackingEngine();
