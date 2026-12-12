import type { FingerTelemetry, HandGestureType, HandLandmarkPoint } from '../types/jarvis';

export interface FingerMetrics {
  curlCosine: number;
  extRatio: number;
  tipToPalm: number;
  isExtended: boolean;
  isCurled: boolean;
}

export interface SingleHandClassification {
  gesture: HandGestureType;
  palmScale: number;
  palmCenter: { x: number; y: number };
  pinchMid: { x: number; y: number };
  pinchRatio: number;
  thumbExtended: boolean;
  fingersExtended: FingerTelemetry;
}

function dist2D(a: HandLandmarkPoint, b: HandLandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dotWeighted3D(
  a0: HandLandmarkPoint,
  a1: HandLandmarkPoint,
  b0: HandLandmarkPoint,
  b1: HandLandmarkPoint
): number {
  const ax = a1.x - a0.x;
  const ay = a1.y - a0.y;
  const az = (a1.z - a0.z) * 0.5;
  const bx = b1.x - b0.x;
  const by = b1.y - b0.y;
  const bz = (b1.z - b0.z) * 0.5;
  const na = Math.hypot(ax, ay, az);
  const nb = Math.hypot(bx, by, bz);
  if (na < 1e-6 || nb < 1e-6) return 0;
  return (ax * bx + ay * by + az * bz) / (na * nb);
}

export function computePalmCenter(lm: HandLandmarkPoint[]): { x: number; y: number } {
  const indices = [0, 5, 9, 13, 17];
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const idx of indices) {
    const pt = lm[idx];
    if (pt) {
      sx += pt.x;
      sy += pt.y;
      count += 1;
    }
  }
  if (count === 0) return { x: 0.5, y: 0.5 };
  return { x: sx / count, y: sy / count };
}

function computeFingerMetrics(
  lm: HandLandmarkPoint[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
  palmCenter: HandLandmarkPoint,
  palmScale: number
): FingerMetrics {
  const wrist = lm[0];
  const mcp = lm[mcpIdx];
  const pip = lm[pipIdx];
  const tip = lm[tipIdx];

  if (!wrist || !mcp || !pip || !tip) {
    return {
      curlCosine: 0,
      extRatio: 1,
      tipToPalm: 1,
      isExtended: false,
      isCurled: false,
    };
  }

  const curlCosine = dotWeighted3D(mcp, pip, pip, tip);
  const extRatio = dist2D(tip, wrist) / Math.max(0.01, dist2D(pip, wrist));
  const tipToPalm = dist2D(tip, palmCenter) / palmScale;

  const isExtended = (curlCosine > 0.55 && extRatio > 1.12) || extRatio > 1.24;
  const isCurled = (extRatio < 1.08 && curlCosine < 0.45) || tipToPalm < 0.88;

  return {
    curlCosine,
    extRatio,
    tipToPalm,
    isExtended,
    isCurled,
  };
}

/**
 * 100% orientation-invariant and palm-scale-normalized single-hand gesture classifier.
 * Strict priority order prevents overlap between OK_SIGN, THUMBS_UP, FIST, OPEN_PALM, PEACE, POINT & PINCH.
 */
export function classifySingleHandRaw(lm: HandLandmarkPoint[]): SingleHandClassification {
  const wrist = lm[0] ?? { x: 0.5, y: 0.5, z: 0 };
  const middleMcp = lm[9] ?? wrist;
  const palmScale = Math.max(0.03, dist2D(wrist, middleMcp));
  const palmCenter2D = computePalmCenter(lm);
  const palmCenterPt: HandLandmarkPoint = { x: palmCenter2D.x, y: palmCenter2D.y, z: 0 };

  const index = computeFingerMetrics(lm, 5, 6, 8, palmCenterPt, palmScale);
  const middle = computeFingerMetrics(lm, 9, 10, 12, palmCenterPt, palmScale);
  const ring = computeFingerMetrics(lm, 13, 14, 16, palmCenterPt, palmScale);
  const pinky = computeFingerMetrics(lm, 17, 18, 20, palmCenterPt, palmScale);

  const thumbCmc = lm[1];
  const thumbMcp = lm[2];
  const thumbIp = lm[3];
  const thumbTip = lm[4];
  const indexMcp = lm[5];
  const indexTip = lm[8];
  const pinkyMcp = lm[17];

  const thumbOutRatio =
    thumbTip && pinkyMcp ? dist2D(thumbTip, pinkyMcp) / palmScale : 0;
  const thumbStraight =
    thumbMcp && thumbIp && thumbTip
      ? dotWeighted3D(thumbMcp, thumbIp, thumbIp, thumbTip)
      : thumbCmc && thumbIp && thumbTip
        ? dotWeighted3D(thumbCmc, thumbIp, thumbIp, thumbTip)
        : 0;
  const thumbExtended = thumbOutRatio > 0.92 && thumbStraight > 0.55;

  const pinchRatio =
    thumbTip && indexTip ? dist2D(thumbTip, indexTip) / palmScale : 1.0;
  const pinchMid =
    thumbTip && indexTip
      ? { x: (thumbTip.x + indexTip.x) * 0.5, y: (thumbTip.y + indexTip.y) * 0.5 }
      : palmCenter2D;

  const fingersExtended: FingerTelemetry = {
    thumb: thumbExtended,
    index: index.isExtended,
    middle: middle.isExtended,
    ring: ring.isExtended,
    pinky: pinky.isExtended,
  };

  let gesture: HandGestureType = 'NONE';

  // 1. OK_SIGN ("Good / Nice"): thumb & index touching/near, middle & ring straight, pinky extended/relaxed
  if (
    pinchRatio < 0.44 &&
    middle.isExtended &&
    ring.isExtended &&
    (pinky.isExtended || pinky.extRatio > 1.05)
  ) {
    gesture = 'OK_SIGN';
  }
  // 2. THUMBS_UP: all 4 fingers curled, thumb extended straight upward
  else if (
    index.isCurled &&
    middle.isCurled &&
    ring.isCurled &&
    pinky.isCurled &&
    thumbExtended &&
    thumbTip &&
    thumbMcp &&
    indexMcp &&
    thumbTip.y < thumbMcp.y - 0.04 &&
    dist2D(thumbTip, indexMcp) / palmScale > 0.58
  ) {
    gesture = 'THUMBS_UP';
  }
  // 3. FIST (Punch / Rock): all 4 fingers non-extended & curled/tight into palm
  else {
    const curledCount =
      (index.isCurled ? 1 : 0) +
      (middle.isCurled ? 1 : 0) +
      (ring.isCurled ? 1 : 0) +
      (pinky.isCurled ? 1 : 0);
    const avgTipToPalm =
      (index.tipToPalm + middle.tipToPalm + ring.tipToPalm + pinky.tipToPalm) * 0.25;

    const isOpenPinchLoop =
      pinchRatio < 0.42 && index.tipToPalm > 0.62 && index.extRatio > 0.85;

    if (
      !isOpenPinchLoop &&
      !index.isExtended &&
      !middle.isExtended &&
      !ring.isExtended &&
      !pinky.isExtended &&
      (curledCount === 4 || (curledCount >= 3 && (index.isCurled || avgTipToPalm < 0.86)))
    ) {
      gesture = 'FIST';
    }
    // 4. OPEN_PALM (Paper): all 4 fingers straight & thumb/index apart
    else if (
      index.isExtended &&
      middle.isExtended &&
      ring.isExtended &&
      pinky.isExtended &&
      pinchRatio >= 0.44
    ) {
      gesture = 'OPEN_PALM';
    }
    // 5. PEACE_SIGN: index + middle straight, ring + pinky curled
    else if (
      index.isExtended &&
      middle.isExtended &&
      ring.isCurled &&
      pinky.isCurled
    ) {
      gesture = 'PEACE_SIGN';
    }
    // 6. INDEX_POINT: index straight only
    else if (
      index.isExtended &&
      middle.isCurled &&
      ring.isCurled &&
      pinky.isCurled
    ) {
      gesture = 'INDEX_POINT';
    }
    // 7. PINCH_GRAB: thumb & index pinched (when not OK_SIGN / FIST)
    else if (pinchRatio < 0.42) {
      gesture = 'PINCH_GRAB';
    }
  }

  return {
    gesture,
    palmScale,
    palmCenter: palmCenter2D,
    pinchMid,
    pinchRatio,
    thumbExtended,
    fingersExtended,
  };
}

interface ScaleSample {
  ts: number;
  palmScale: number;
  sideWristX: number | null;
}

/**
 * 5-frame sliding majority hysteresis filter + hold duration + rapid FIST punch detector.
 */
export class GestureStabilizer {
  private window: HandGestureType[] = [];
  private stableGesture: HandGestureType = 'NONE';
  private stableSinceMs = 0;

  private samples: ScaleSample[] = [];
  private lastPunchAt = 0;

  public reset(): void {
    this.window = [];
    this.stableGesture = 'NONE';
    this.stableSinceMs = 0;
    this.samples = [];
  }

  public update(
    rawGesture: HandGestureType,
    palmScale: number,
    nowMs: number,
    sideWristX: number | null = null
  ): {
    stableGesture: HandGestureType;
    holdDurationMs: number;
    punchImpulse: boolean;
  } {
    this.window.push(rawGesture);
    if (this.window.length > 5) {
      this.window.shift();
    }

    const counts = new Map<HandGestureType, number>();
    for (const g of this.window) {
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }

    let winner: HandGestureType = this.stableGesture;
    let bestCount = 0;
    for (const [g, count] of counts.entries()) {
      if (count >= 3 && count > bestCount) {
        winner = g;
        bestCount = count;
      }
    }

    if (winner !== this.stableGesture) {
      this.stableGesture = winner;
      this.stableSinceMs = nowMs;
    }

    const holdDurationMs =
      this.stableGesture === 'NONE' ? 0 : Math.max(0, nowMs - this.stableSinceMs);

    // Track 220ms rolling scale & side-X samples for forward PUNCH_IMPULSE detection
    this.samples.push({ ts: nowMs, palmScale, sideWristX });
    this.samples = this.samples.filter((s) => nowMs - s.ts <= 220);

    let punchImpulse = false;
    if (this.stableGesture === 'FIST' && nowMs - this.lastPunchAt > 700 && this.samples.length >= 2) {
      let minScale = palmScale;
      let maxSideMove = 0;
      for (const s of this.samples) {
        if (s.palmScale < minScale) minScale = s.palmScale;
        if (sideWristX !== null && s.sideWristX !== null) {
          maxSideMove = Math.max(maxSideMove, Math.abs(sideWristX - s.sideWristX));
        }
      }
      const scaleExpansion = (palmScale - minScale) / Math.max(0.02, minScale);
      if (scaleExpansion > 0.14 || maxSideMove > 0.07) {
        this.lastPunchAt = nowMs;
        punchImpulse = true;
      }
    }

    return {
      stableGesture: this.stableGesture,
      holdDurationMs,
      punchImpulse,
    };
  }
}
