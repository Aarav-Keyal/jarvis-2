import type { HandGestureType, HandLandmarkPoint, HandTelemetryFrame } from '../types/jarvis';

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
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function isFingerExtended(lm: HandLandmarkPoint[], tipIdx: number, pipIdx: number): boolean {
  const wrist = lm[0];
  const tip = lm[tipIdx];
  const pip = lm[pipIdx];
  if (!wrist || !tip || !pip) return false;
  return dist2D(tip, wrist) > dist2D(pip, wrist) * 1.12;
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
  return dist2D(thumbTip, pinkyMcp) > dist2D(indexMcp, pinkyMcp) * 1.28;
}

function isPinching(lm: HandLandmarkPoint[], threshold = 0.055): { active: boolean; mid: { x: number; y: number } } {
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
  onStatus?: (loading: boolean, active: boolean, error?: string) => void;
}

export class HandTrackingEngine {
  private landmarker: {
    detectForVideo: (video: HTMLVideoElement, timestampMs: number) => {
      landmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
    };
    close?: () => void;
  } | null = null;

  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private active = false;
  private airDrawMode = false;
  private callbacks: HandTrackingCallbacks | null = null;

  private smoothedHands: HandLandmarkPoint[][] = [];
  private prevPinchMid: { x: number; y: number } | null = null;
  private prevWristX: number | null = null;
  private lastSwipeAt = 0;

  private fistStartAt: number | null = null;
  private fistFired = false;

  private twoHandStartDist: number | null = null;
  private twoHandStartExplode = 0;
  private externalExplodeValue = 0;
  private lastVideoTime = -1;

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

  public async start(callbacks: HandTrackingCallbacks): Promise<boolean> {
    this.callbacks = callbacks;
    if (this.active) return true;

    callbacks.onStatus?.(true, false);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Webcam API unavailable in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      this.stream = stream;

      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.srcObject = stream;
      video.style.cssText =
        'position:fixed;width:2px;height:2px;opacity:0.001;pointer-events:none;left:-10px;top:-10px;';
      document.body.appendChild(video);
      await video.play();
      this.videoEl = video;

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
            minHandDetectionConfidence: 0.55,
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
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }
      }

      this.active = true;
      this.lastVideoTime = -1;
      callbacks.onStatus?.(false, true);
      this.runLoop();
      return true;
    } catch (err) {
      this.stop();
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start MediaPipe Hand Tracking (check camera permission or internet for model load).';
      callbacks.onStatus?.(false, false, msg);
      return false;
    }
  }

  private runLoop(): void {
    const step = () => {
      if (!this.active || !this.videoEl || !this.landmarker) return;
      this.rafId = requestAnimationFrame(step);

      const video = this.videoEl;
      if (video.readyState < 2 || video.currentTime === this.lastVideoTime) {
        return;
      }
      this.lastVideoTime = video.currentTime;

      let result;
      try {
        result = this.landmarker.detectForVideo(video, performance.now());
      } catch {
        return;
      }

      const rawHands = result?.landmarks || [];
      const smoothed: HandLandmarkPoint[][] = [];

      for (let h = 0; h < rawHands.length; h++) {
        const raw = rawHands[h]!;
        const prev = this.smoothedHands[h];
        const nextHand: HandLandmarkPoint[] = [];

        for (let i = 0; i < raw.length; i++) {
          const r = raw[i]!;
          // Mirror horizontally for natural selfie interaction
          const rx = 1 - r.x;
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
      this.smoothedHands = smoothed;

      const frame = this.classifyGestures(smoothed);
      this.callbacks?.onFrame(frame);
    };

    this.rafId = requestAnimationFrame(step);
  }

  private classifyGestures(hands: HandLandmarkPoint[][]): HandTelemetryFrame {
    const now = performance.now();
    let gesture: HandGestureType = 'NONE';
    let pinchDelta = { dx: 0, dy: 0 };
    let pointer = { x: 0.5, y: 0.5 };
    let explodeValue: number | null = null;
    let airDrawPoint: { x: number; y: number } | null = null;
    let palmSwipeDir: -1 | 0 | 1 = 0;

    if (hands.length === 0) {
      this.prevPinchMid = null;
      this.prevWristX = null;
      this.twoHandStartDist = null;
      this.fistStartAt = null;
      this.fistFired = false;
      return {
        handsCount: 0,
        gesture,
        pinchDelta,
        pointer,
        explodeValue,
        airDrawPoint,
        palmSwipeDir,
        hands,
      };
    }

    const h0 = hands[0]!;
    const wrist0 = h0[0];
    const indexTip0 = h0[8];
    if (indexTip0) {
      pointer = { x: indexTip0.x, y: indexTip0.y };
    }

    // Check Two-Hand Pinch & Pull/Push first
    if (hands.length >= 2) {
      const h1 = hands[1]!;
      const p0 = isPinching(h0, 0.065);
      const p1 = isPinching(h1, 0.065);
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
        this.prevPinchMid = null;
        this.fistStartAt = null;
        this.fistFired = false;
        return {
          handsCount: hands.length,
          gesture,
          pinchDelta,
          pointer,
          explodeValue,
          airDrawPoint,
          palmSwipeDir,
          hands,
        };
      }
    }
    this.twoHandStartDist = null;

    // Open-Palm Rapid Horizontal Swipe
    const idxExt = isFingerExtended(h0, 8, 6);
    const midExt = isFingerExtended(h0, 12, 10);
    const ringExt = isFingerExtended(h0, 16, 14);
    const pinkyExt = isFingerExtended(h0, 20, 18);
    const thumbExt = isThumbExtended(h0);

    if (thumbExt && idxExt && midExt && ringExt && pinkyExt && wrist0) {
      if (this.prevWristX !== null) {
        const vx = wrist0.x - this.prevWristX;
        if (Math.abs(vx) > 0.09 && now - this.lastSwipeAt > 900) {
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
      this.prevPinchMid = null;
      this.fistStartAt = null;
      this.fistFired = false;
      return {
        handsCount: hands.length,
        gesture,
        pinchDelta,
        pointer,
        explodeValue,
        airDrawPoint,
        palmSwipeDir,
        hands,
      };
    }

    // Closed Fist Hold (> 450ms) -> Reassemble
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
      this.prevPinchMid = null;
      return {
        handsCount: hands.length,
        gesture,
        pinchDelta,
        pointer,
        explodeValue,
        airDrawPoint,
        palmSwipeDir,
        hands,
      };
    } else {
      this.fistStartAt = null;
      this.fistFired = false;
    }

    // Air-Draw Mode Gestures (Peace Lift & Index Point)
    if (this.airDrawMode) {
      const midCurled = isFingerCurled(h0, 12, 10);
      const ringCurled = isFingerCurled(h0, 16, 14);
      const pinkyCurled = isFingerCurled(h0, 20, 18);

      if (idxExt && midExt && ringCurled && pinkyCurled) {
        gesture = 'PEACE_LIFT';
        this.prevPinchMid = null;
        return {
          handsCount: hands.length,
          gesture,
          pinchDelta,
          pointer,
          explodeValue,
          airDrawPoint: null,
          palmSwipeDir,
          hands,
        };
      }

      const pinch0 = isPinching(h0, 0.055);
      if (idxExt && midCurled && ringCurled && pinkyCurled && !pinch0.active && indexTip0) {
        gesture = 'AIR_DRAW';
        airDrawPoint = { x: indexTip0.x, y: indexTip0.y };
        this.prevPinchMid = null;
        return {
          handsCount: hands.length,
          gesture,
          pinchDelta,
          pointer,
          explodeValue,
          airDrawPoint,
          palmSwipeDir,
          hands,
        };
      }
    }

    // Single-Hand Pinch Grab & Orbit/Rotate
    const pinch = isPinching(h0, 0.055);
    if (pinch.active) {
      gesture = 'PINCH_GRAB';
      if (this.prevPinchMid) {
        pinchDelta = {
          dx: pinch.mid.x - this.prevPinchMid.x,
          dy: pinch.mid.y - this.prevPinchMid.y,
        };
      }
      this.prevPinchMid = pinch.mid;
    } else {
      this.prevPinchMid = null;
    }

    return {
      handsCount: hands.length,
      gesture,
      pinchDelta,
      pointer,
      explodeValue,
      airDrawPoint,
      palmSwipeDir,
      hands,
    };
  }

  /**
   * Stops animation loop and guarantees hardware webcam tracks are stopped (LED off).
   */
  public stop(): void {
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop failure
        }
      }
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl.remove();
      this.videoEl = null;
    }
    this.smoothedHands = [];
    this.prevPinchMid = null;
    this.prevWristX = null;
    this.twoHandStartDist = null;
    this.fistStartAt = null;
    this.fistFired = false;
    this.callbacks?.onStatus?.(false, false);
  }
}

export const handTrackingEngine = new HandTrackingEngine();
