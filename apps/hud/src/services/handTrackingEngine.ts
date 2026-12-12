import type { HandGestureType, HandLandmarkPoint, HandTelemetryFrame } from '../types/jarvis';
import { cameraManager } from './cameraManager';
import { classifySingleHandRaw, GestureStabilizer } from './handGestureClassifier';

const MP_WASM_CDNS = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm',
  'https://unpkg.com/@mediapipe/tasks-vision@1.4.0/wasm',
];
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
  private stabilizer = new GestureStabilizer();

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

  private async initLandmarker(): Promise<MediaPipeLandmarker> {
    const vision = await import('@mediapipe/tasks-vision');
    let lastErr: unknown = null;

    for (const wasmUrl of MP_WASM_CDNS) {
      try {
        const fileset = await vision.FilesetResolver.forVisionTasks(wasmUrl);
        for (const delegate of ['GPU', 'CPU'] as const) {
          try {
            return await vision.HandLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: MP_MODEL_URL,
                delegate,
              },
              runningMode: 'VIDEO',
              numHands: 2,
              minHandDetectionConfidence: 0.45,
              minHandPresenceConfidence: 0.45,
              minTrackingConfidence: 0.45,
            });
          } catch (delErr) {
            lastErr = delErr;
          }
        }
      } catch (cdnErr) {
        lastErr = cdnErr;
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new Error('MediaPipe WASM/model failed to load from CDN.');
  }

  public async start(callbacks: HandTrackingCallbacks): Promise<boolean> {
    this.callbacks = callbacks;
    if (this.active) return true;

    this.stabilizer.reset();
    callbacks.onStatus?.(true, false, undefined, false);

    try {
      if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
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

      // Optional Side Logitech Camera for dual-angle fusion & Z-depth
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
        this.landmarker = await this.initLandmarker();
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
          ? `Hand AI error: ${err.message}`
          : 'Could not start MediaPipe Hand Tracking (check camera permission or internet).';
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
          const alpha = 0.38;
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
          // Ignore transient frame decode error
        }
      }

      // Staggered Side Logitech inference (~15-20 FPS)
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

    let sideWristX: number | null = null;
    if (hasFront && hasSide && sideHands[0]?.[0]) {
      sideWristX = sideHands[0][0].x;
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
      this.stabilizer.reset();
      this.prevHandPos = null;
      this.prevSource = null;
      this.prevWristX = null;
      this.twoHandStartDist = null;
      return {
        handsCount: 0,
        dualActive,
        activeCameraRole,
        gesture: 'NONE',
        rawGesture: 'NONE',
        punchImpulse: false,
        holdDurationMs: 0,
        palmScale: 0,
        pinchRatio: 1,
        fingersExtended: { thumb: false, index: false, middle: false, ring: false, pinky: false },
        handDelta: { dx: 0, dy: 0 },
        pinchDelta: { dx: 0, dy: 0 },
        depthDelta: this.smoothDepthDelta,
        pointer: { x: 0.5, y: 0.5 },
        explodeValue: null,
        airDrawPoint: null,
        palmSwipeDir: 0,
        hands: [],
      };
    }

    const h0 = activeHands[0]!;
    const wrist0 = h0[0];
    const indexTip0 = h0[8];
    const c0 = classifySingleHandRaw(h0);
    const pointer = indexTip0 ? { x: indexTip0.x, y: indexTip0.y } : c0.palmCenter;

    if (this.prevSource !== null && this.prevSource !== sourceRole) {
      this.prevHandPos = null;
    }
    this.prevSource = sourceRole;

    // 1. Two-Hand Interaction (PINCH_GRAB, OK_SIGN, or OPEN_PALM across both hands -> Explode / Ring Expand)
    if (activeHands.length >= 2) {
      const h1 = activeHands[1]!;
      const c1 = classifySingleHandRaw(h1);
      const activeSet = new Set<HandGestureType>(['PINCH_GRAB', 'OK_SIGN', 'OPEN_PALM']);
      if (activeSet.has(c0.gesture) && activeSet.has(c1.gesture)) {
        const pt0 = c0.gesture === 'OPEN_PALM' ? c0.palmCenter : c0.pinchMid;
        const pt1 = c1.gesture === 'OPEN_PALM' ? c1.palmCenter : c1.pinchMid;
        const d = Math.hypot(pt0.x - pt1.x, pt0.y - pt1.y);
        if (this.twoHandStartDist === null) {
          this.twoHandStartDist = d;
          this.twoHandStartExplode = this.externalExplodeValue;
        }
        const deltaDist = d - this.twoHandStartDist;
        const explodeValue = Math.max(0, Math.min(1, this.twoHandStartExplode + deltaDist * 2.5));
        this.externalExplodeValue = explodeValue;
        this.prevHandPos = null;

        return {
          handsCount: activeHands.length,
          dualActive,
          activeCameraRole,
          gesture: 'TWO_HAND_EXPLODE',
          rawGesture: 'TWO_HAND_EXPLODE',
          punchImpulse: false,
          holdDurationMs: 0,
          palmScale: c0.palmScale,
          pinchRatio: c0.pinchRatio,
          fingersExtended: c0.fingersExtended,
          handDelta: { dx: 0, dy: 0 },
          pinchDelta: { dx: 0, dy: 0 },
          depthDelta: this.smoothDepthDelta,
          pointer,
          explodeValue,
          airDrawPoint: null,
          palmSwipeDir: 0,
          hands: activeHands,
        };
      }
    }
    this.twoHandStartDist = null;

    // 2. Stabilize Single-Hand Pose via 5-Frame Majority Filter + Hold Timer + Punch Impulse
    const { stableGesture, holdDurationMs, punchImpulse } = this.stabilizer.update(
      c0.gesture,
      c0.palmScale,
      now,
      sideWristX
    );

    // 3. Detect Rapid Open-Palm Horizontal Swipe (PALM_FLICK)
    let palmSwipeDir: -1 | 0 | 1 = 0;
    if (stableGesture === 'OPEN_PALM' && wrist0) {
      if (this.prevWristX !== null) {
        const vx = wrist0.x - this.prevWristX;
        if (Math.abs(vx) > 0.095 && now - this.lastSwipeAt > 900) {
          this.lastSwipeAt = now;
          palmSwipeDir = vx > 0 ? 1 : -1;
        }
      }
      this.prevWristX = wrist0.x;
    } else {
      this.prevWristX = wrist0 ? wrist0.x : null;
    }

    if (palmSwipeDir !== 0) {
      return {
        handsCount: activeHands.length,
        dualActive,
        activeCameraRole,
        gesture: 'PALM_FLICK',
        rawGesture: c0.gesture,
        punchImpulse: false,
        holdDurationMs,
        palmScale: c0.palmScale,
        pinchRatio: c0.pinchRatio,
        fingersExtended: c0.fingersExtended,
        handDelta: { dx: 0, dy: 0 },
        pinchDelta: { dx: 0, dy: 0 },
        depthDelta: this.smoothDepthDelta,
        pointer,
        explodeValue: null,
        airDrawPoint: null,
        palmSwipeDir,
        hands: activeHands,
      };
    }

    // 4. Rotation & Action Computation per Pose
    let handDelta = { dx: 0, dy: 0 };
    let pinchDelta = { dx: 0, dy: 0 };
    let airDrawPoint: { x: number; y: number } | null = null;
    let explodeValue: number | null = null;

    if (stableGesture === 'FIST') {
      // Kinetic brake + reassemble on hold
      this.prevHandPos = null;
      if (holdDurationMs > 350) {
        this.externalExplodeValue = 0;
        explodeValue = 0;
      }
    } else if (
      stableGesture === 'OK_SIGN' ||
      stableGesture === 'PINCH_GRAB' ||
      stableGesture === 'OPEN_PALM'
    ) {
      const trackPt = stableGesture === 'OPEN_PALM' ? c0.palmCenter : c0.pinchMid;
      if (this.prevHandPos) {
        const rawDx = trackPt.x - this.prevHandPos.x;
        const rawDy = trackPt.y - this.prevHandPos.y;
        const deadzone = 0.0035;
        const dx = Math.abs(rawDx) > deadzone ? rawDx : 0;
        const dy = Math.abs(rawDy) > deadzone ? rawDy : 0;
        const mult =
          stableGesture === 'OK_SIGN' ? 2.2 : stableGesture === 'PINCH_GRAB' ? 1.8 : 1.05;
        handDelta = { dx: dx * mult, dy: dy * mult };
        if (stableGesture === 'PINCH_GRAB' || stableGesture === 'OK_SIGN') {
          pinchDelta = handDelta;
        }
      }
      this.prevHandPos = trackPt;
    } else {
      this.prevHandPos = null;
    }

    if (this.airDrawMode && stableGesture === 'INDEX_POINT' && indexTip0) {
      airDrawPoint = { x: indexTip0.x, y: indexTip0.y };
    }

    return {
      handsCount: activeHands.length,
      dualActive,
      activeCameraRole,
      gesture: punchImpulse ? 'PUNCH_IMPULSE' : stableGesture,
      rawGesture: c0.gesture,
      punchImpulse,
      holdDurationMs,
      palmScale: c0.palmScale,
      pinchRatio: c0.pinchRatio,
      fingersExtended: c0.fingersExtended,
      handDelta,
      pinchDelta,
      depthDelta: this.smoothDepthDelta,
      pointer,
      explodeValue,
      airDrawPoint,
      palmSwipeDir: 0,
      hands: activeHands,
    };
  }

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
            // Ignore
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

    this.stabilizer.reset();
    this.smoothedFront = [];
    this.smoothedSide = [];
    this.latestSideHands = [];
    this.prevHandPos = null;
    this.prevSource = null;
    this.prevWristX = null;
    this.baseSideDepthX = null;
    this.smoothDepthDelta = 0;
    this.twoHandStartDist = null;
    this.callbacks?.onStatus?.(false, false, undefined, false);
  }
}

export const handTrackingEngine = new HandTrackingEngine();
