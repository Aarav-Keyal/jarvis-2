import type { HandGestureType, HandLandmarkPoint, HandTelemetryFrame } from '../types/jarvis';
import { cameraManager } from './cameraManager';
import {
  classifySingleHandRaw,
  formatBitmask,
  GestureStabilizer,
  poseToCompatGesture,
} from './handGestureClassifier';
import { buildGestureSignature } from './gestureGrammarRouter';
import { SpatialTrajectoryEngine } from './spatialTrajectoryEngine';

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

interface MediaPipeResult {
  landmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
  handednesses?: Array<Array<{ categoryName?: string }>>;
}

interface MediaPipeLandmarker {
  detectForVideo: (video: HTMLVideoElement, timestampMs: number) => MediaPipeResult;
  close?: () => void;
}

export class HandTrackingEngine {
  private landmarker: MediaPipeLandmarker | null = null;
  private stabilizer = new GestureStabilizer();
  private spatial = new SpatialTrajectoryEngine();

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
  private frontHandednesses: string[] = [];
  private sideHandednesses: string[] = [];
  private latestSideHands: HandLandmarkPoint[][] = [];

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
    this.spatial.syncExternalExplode(val);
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
            return (await vision.HandLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: MP_MODEL_URL,
                delegate,
              },
              runningMode: 'VIDEO',
              numHands: 2,
              minHandDetectionConfidence: 0.45,
              minHandPresenceConfidence: 0.45,
              minTrackingConfidence: 0.45,
            })) as unknown as MediaPipeLandmarker;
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
    this.spatial.reset();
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

      // Optional Side Logitech Camera for dual-angle fusion & real Z-depth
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

  private extractHandednesses(res?: MediaPipeResult): string[] {
    return (res?.handednesses || []).map((list) => list?.[0]?.categoryName || '');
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
          this.frontHandednesses = this.extractHandednesses(res);
          updatedFront = true;
        } catch {
          // Ignore transient decode error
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
          this.smoothedSide = this.smoothLandmarks(
            resSide?.landmarks || [],
            this.smoothedSide,
            false
          );
          this.sideHandednesses = this.extractHandednesses(resSide);
          this.latestSideHands = this.smoothedSide;
        } catch {
          // Ignore transient side decode error
        }
      }

      if (updatedFront) {
        const frame = this.classifyDualCameraSpatialGestures(
          this.smoothedFront,
          this.latestSideHands
        );
        this.callbacks?.onFrame(frame);
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  private classifyDualCameraSpatialGestures(
    frontHands: HandLandmarkPoint[][],
    sideHands: HandLandmarkPoint[][]
  ): HandTelemetryFrame {
    const now = performance.now();
    const dualActive = Boolean(this.sideVideo);

    const hasFront = frontHands.length > 0;
    const hasSide = sideHands.length > 0;
    const activeHands = hasFront ? frontHands : sideHands;
    const mirrorChirality = hasFront;
    const handLabels = hasFront ? this.frontHandednesses : this.sideHandednesses;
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
      this.spatial.reset();
      return {
        handsCount: 0,
        dualActive,
        activeCameraRole,
        gesture: 'NONE',
        rawGesture: 'NONE',
        pose: 'NONE',
        fingerBitmask: 0,
        fingerBitmaskLabel: formatBitmask(0),
        fingerCurls: { thumb: 0.5, index: 0.5, middle: 0.5, ring: 0.5, pinky: 0.5 },
        rollAngle: 0,
        rollDeg: 0,
        rollDelta: 0,
        palmFacing: 'TOWARD_CAMERA',
        handedness: 'RIGHT',
        depthEstimate: 0,
        trajectory: 'IDLE',
        dualPrimitive: 'NONE',
        compassDir: 'CENTER',
        velocityMag: 0,
        signature: 'RIGHT:NONE:IDLE@GLOBE_CORE',
        actionLabel: 'Show Hand',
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
    const indexTip0 = h0[8];
    const rawC0 = classifySingleHandRaw(h0, {
      mirrorChirality,
      mpHandedness: handLabels[0],
    });
    const trackPt0 =
      rawC0.pose === 'OPEN_PALM' || rawC0.pose === 'STOP_PALM' || rawC0.pose === 'CUPPED_GRAB'
        ? rawC0.palmCenter
        : rawC0.pinchMid;
    const pointer = indexTip0 ? { x: indexTip0.x, y: indexTip0.y } : rawC0.palmCenter;

    let dualPrimitive: HandTelemetryFrame['dualPrimitive'] = 'NONE';
    let explodeValue: number | null = null;
    let steerRollDelta = 0;

    let trajOut;
    if (activeHands.length >= 2) {
      const h1 = activeHands[1]!;
      const rawC1 = classifySingleHandRaw(h1, {
        mirrorChirality,
        mpHandedness: handLabels[1],
      });
      const trackPt1 =
        rawC1.pose === 'OPEN_PALM' || rawC1.pose === 'STOP_PALM' || rawC1.pose === 'CUPPED_GRAB'
          ? rawC1.palmCenter
          : rawC1.pinchMid;
      const dualRes = this.spatial.updateDual(rawC0, trackPt0, rawC1, trackPt1, now, sideWristX);
      trajOut = dualRes.primary;
      dualPrimitive = dualRes.dual.dualPrimitive;
      explodeValue = dualRes.dual.explodeValue;
      steerRollDelta = dualRes.dual.steerRollDelta;
    } else {
      trajOut = this.spatial.updateSingle(rawC0, trackPt0, now, sideWristX);
    }

    // Refine STOP_PALM when stationary OPEN_PALM is facing directly at camera
    const refinedC0 =
      trajOut.isStationary && rawC0.pose === 'OPEN_PALM' && rawC0.palmFacing === 'TOWARD_CAMERA'
        ? classifySingleHandRaw(h0, {
            mirrorChirality,
            mpHandedness: handLabels[0],
            isStationary: true,
          })
        : rawC0;

    // 5-frame pose majority stabilization + punch detection
    const { stablePose, stableGesture, holdDurationMs, punchImpulse } = this.stabilizer.update(
      refinedC0.pose,
      refinedC0.palmScale,
      now,
      sideWristX
    );

    const effectiveHoldMs = Math.max(holdDurationMs, trajOut.holdDurationMs);
    const rollDelta =
      Math.abs(steerRollDelta) > Math.abs(trajOut.rollDelta) ? steerRollDelta : trajOut.rollDelta;

    const handDelta = { dx: trajOut.dx, dy: trajOut.dy };
    const pinchDelta =
      stablePose === 'PINCH' || stablePose === 'OK_SIGN' ? handDelta : { dx: 0, dy: 0 };

    let airDrawPoint: { x: number; y: number } | null = null;
    if (this.airDrawMode && stablePose === 'INDEX_POINT' && indexTip0) {
      airDrawPoint = { x: indexTip0.x, y: indexTip0.y };
    }

    const palmSwipeDir: -1 | 0 | 1 =
      trajOut.trajectory === 'FLICK_RIGHT'
        ? 1
        : trajOut.trajectory === 'FLICK_LEFT'
          ? -1
          : 0;

    let legacyGesture: HandGestureType = stableGesture;
    if (punchImpulse) legacyGesture = 'PUNCH_IMPULSE';
    else if (
      dualPrimitive === 'TWO_HAND_SPREAD' ||
      dualPrimitive === 'TWO_HAND_SQUEEZE' ||
      explodeValue !== null
    ) {
      legacyGesture = 'TWO_HAND_EXPLODE';
    } else if (palmSwipeDir !== 0 && stablePose === 'OPEN_PALM') {
      legacyGesture = 'PALM_FLICK';
    } else {
      legacyGesture = poseToCompatGesture(stablePose);
    }

    const depthEstimate =
      sideWristX !== null
        ? Math.max(0, Math.min(1, refinedC0.depthEstimate * 0.5 + (sideWristX - 0.15) * 0.7))
        : refinedC0.depthEstimate;

    const defaultSignature =
      dualPrimitive !== 'NONE'
        ? buildGestureSignature('BOTH', stablePose, refinedC0.fingerBitmask, dualPrimitive, 'GLOBE_CORE')
        : buildGestureSignature(
            refinedC0.handedness,
            stablePose,
            refinedC0.fingerBitmask,
            trajOut.trajectory,
            'GLOBE_CORE'
          );

    return {
      handsCount: activeHands.length,
      dualActive,
      activeCameraRole,
      gesture: legacyGesture,
      rawGesture: refinedC0.gesture,
      pose: stablePose,
      fingerBitmask: refinedC0.fingerBitmask,
      fingerBitmaskLabel: refinedC0.fingerBitmaskLabel,
      fingerCurls: refinedC0.fingerCurls,
      rollAngle: refinedC0.rollAngle,
      rollDeg: refinedC0.rollDeg,
      rollDelta,
      palmFacing: refinedC0.palmFacing,
      handedness: refinedC0.handedness,
      depthEstimate,
      trajectory: trajOut.trajectory,
      dualPrimitive,
      compassDir: trajOut.compassDir,
      velocityMag: trajOut.velocityMag,
      signature: defaultSignature,
      actionLabel:
        dualPrimitive !== 'NONE'
          ? dualPrimitive.replace(/_/g, ' ')
          : stablePose.replace(/_/g, ' '),
      punchImpulse,
      holdDurationMs: effectiveHoldMs,
      palmScale: refinedC0.palmScale,
      pinchRatio: refinedC0.pinchRatio,
      fingersExtended: refinedC0.fingersExtended,
      handDelta,
      pinchDelta,
      depthDelta: trajOut.dzDepth,
      pointer,
      explodeValue,
      airDrawPoint,
      palmSwipeDir,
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
    this.spatial.reset();
    this.smoothedFront = [];
    this.smoothedSide = [];
    this.frontHandednesses = [];
    this.sideHandednesses = [];
    this.latestSideHands = [];
    this.baseSideDepthX = null;
    this.smoothDepthDelta = 0;
    this.callbacks?.onStatus?.(false, false, undefined, false);
  }
}

export const handTrackingEngine = new HandTrackingEngine();
