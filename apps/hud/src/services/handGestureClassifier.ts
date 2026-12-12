import type {
  FingerCurlRatios,
  FingerTelemetry,
  HandGestureType,
  HandLandmarkPoint,
  HandednessLabel,
  PalmFacing,
  SemanticPoseId,
} from '../types/jarvis';

export interface FingerMetrics {
  curlCosine: number;
  curlRatio: number; // 0.0 = straight .. 1.0 = tightly curled
  extRatio: number;
  tipToPalm: number;
  isExtended: boolean;
  isCurled: boolean;
  isHalfCurled: boolean;
}

export interface ClassifyHandOptions {
  isStationary?: boolean;
  mirrorChirality?: boolean;
  mpHandedness?: string;
}

export interface SingleHandClassification {
  pose: SemanticPoseId;
  gesture: HandGestureType;
  fingerBitmask: number; // 0..31: [thumb:16, index:8, middle:4, ring:2, pinky:1]
  fingerBitmaskLabel: string;
  fingerCurls: FingerCurlRatios;
  fingersExtended: FingerTelemetry;
  rollAngle: number;
  rollDeg: number;
  palmFacing: PalmFacing;
  palmNormal: { x: number; y: number; z: number };
  handedness: HandednessLabel;
  palmScale: number;
  depthEstimate: number;
  palmCenter: { x: number; y: number };
  pinchMid: { x: number; y: number };
  pinchRatio: number;
  thumbMiddleRatio: number;
  thumbExtended: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist2D(a: HandLandmarkPoint, b: HandLandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dist3DWeighted(a: HandLandmarkPoint, b: HandLandmarkPoint, zWeight = 0.85): number {
  return Math.hypot(a.x - b.x, a.y - b.y, ((a.z ?? 0) - (b.z ?? 0)) * zWeight);
}

function dotWeighted3D(
  a0: HandLandmarkPoint,
  a1: HandLandmarkPoint,
  b0: HandLandmarkPoint,
  b1: HandLandmarkPoint
): number {
  const ax = a1.x - a0.x;
  const ay = a1.y - a0.y;
  const az = ((a1.z ?? 0) - (a0.z ?? 0)) * 0.85;
  const bx = b1.x - b0.x;
  const by = b1.y - b0.y;
  const bz = ((b1.z ?? 0) - (b0.z ?? 0)) * 0.85;
  const na = Math.hypot(ax, ay, az);
  const nb = Math.hypot(bx, by, bz);
  if (na < 1e-6 || nb < 1e-6) return 0;
  return (ax * bx + ay * by + az * bz) / (na * nb);
}

export function formatBitmask(mask: number): string {
  return `0b${(mask & 31).toString(2).padStart(5, '0')}`;
}

export function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function computePalmCenter(lm: HandLandmarkPoint[]): { x: number; y: number; z: number } {
  const indices = [0, 5, 9, 13, 17];
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let count = 0;
  for (const idx of indices) {
    const pt = lm[idx];
    if (pt) {
      sx += pt.x;
      sy += pt.y;
      sz += pt.z ?? 0;
      count += 1;
    }
  }
  if (count === 0) return { x: 0.5, y: 0.5, z: 0 };
  return { x: sx / count, y: sy / count, z: sz / count };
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
      curlRatio: 0.5,
      extRatio: 1,
      tipToPalm: 1,
      isExtended: false,
      isCurled: false,
      isHalfCurled: false,
    };
  }

  const curlCosine = dotWeighted3D(mcp, pip, pip, tip);
  const extRatio = dist3DWeighted(tip, wrist) / Math.max(0.01, dist3DWeighted(pip, wrist));
  const tipToPalm = dist3DWeighted(tip, palmCenter) / palmScale;

  let curlRatio = clamp((0.92 - curlCosine) / 1.12, 0, 1);
  if (tipToPalm < 0.72) {
    curlRatio = Math.max(curlRatio, 0.78);
  } else if (extRatio > 1.24 && curlCosine > 0.72) {
    curlRatio = Math.min(curlRatio, 0.2);
  }

  const isExtended = (curlCosine > 0.55 && extRatio > 1.12) || extRatio > 1.24;
  const isCurled = (extRatio < 1.08 && curlCosine < 0.45) || tipToPalm < 0.88;
  const isHalfCurled = curlRatio >= 0.32 && curlRatio <= 0.72 && tipToPalm >= 0.72;

  return {
    curlCosine,
    curlRatio,
    extRatio,
    tipToPalm,
    isExtended,
    isCurled,
    isHalfCurled,
  };
}

function inferHandedness(mpHandedness?: string, mirrorChirality = false): HandednessLabel {
  const lower = (mpHandedness || '').toLowerCase();
  if (!lower) return 'RIGHT';
  if (lower.includes('left')) return mirrorChirality ? 'RIGHT' : 'LEFT';
  if (lower.includes('right')) return mirrorChirality ? 'LEFT' : 'RIGHT';
  return 'RIGHT';
}

function computePalmOrientation(
  lm: HandLandmarkPoint[],
  palmScale: number,
  handedness: HandednessLabel,
  mirrorChirality: boolean
): {
  rollAngle: number;
  rollDeg: number;
  palmFacing: PalmFacing;
  palmNormal: { x: number; y: number; z: number };
} {
  const wrist = lm[0] ?? { x: 0.5, y: 0.5, z: 0 };
  const indexMcp = lm[5] ?? { x: 0.46, y: 0.4, z: 0 };
  const middleMcp = lm[9] ?? { x: 0.5, y: 0.4, z: 0 };
  const pinkyMcp = lm[17] ?? { x: 0.56, y: 0.42, z: 0 };
  const middleTip = lm[12] ?? middleMcp;

  const rollAngle = Math.atan2(pinkyMcp.y - indexMcp.y, pinkyMcp.x - indexMcp.x);
  let rollDeg = Math.round((rollAngle * 180) / Math.PI);
  if (rollDeg > 180) rollDeg -= 360;
  if (rollDeg < -180) rollDeg += 360;

  // Palm triangle u = wrist->indexMcp, v = wrist->pinkyMcp
  const ux = indexMcp.x - wrist.x;
  const uy = indexMcp.y - wrist.y;
  const uz = (indexMcp.z ?? 0) - (wrist.z ?? 0);
  const vx = pinkyMcp.x - wrist.x;
  const vy = pinkyMcp.y - wrist.y;
  const vz = (pinkyMcp.z ?? 0) - (wrist.z ?? 0);

  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;

  // Adjust chirality so +nz points out from palm interior consistently
  let chiralitySign = handedness === 'LEFT' ? -1 : 1;
  if (mirrorChirality) chiralitySign *= -1;
  nx *= chiralitySign;
  ny *= chiralitySign;
  nz *= chiralitySign;

  const nLen = Math.hypot(nx, ny, nz);
  if (nLen > 1e-5) {
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
  } else {
    nx = 0;
    ny = 0;
    nz = 1;
  }

  let palmFacing: PalmFacing = 'TOWARD_CAMERA';
  const ySpan = Math.abs(middleMcp.y - wrist.y) / palmScale;
  const xSpan = Math.abs(indexMcp.x - pinkyMcp.x) / palmScale;

  if (ny < -0.46 || (ySpan < 0.36 && middleTip.y < middleMcp.y - 0.14 * palmScale && nz >= -0.4)) {
    palmFacing = 'UP';
  } else if (
    ny > 0.46 ||
    (ySpan < 0.36 && middleTip.y > middleMcp.y + 0.14 * palmScale && nz >= -0.4)
  ) {
    palmFacing = 'DOWN';
  } else if (Math.abs(nx) > 0.56 && xSpan < 0.42) {
    palmFacing = 'SIDEWAYS';
  } else if (nz < -0.35) {
    palmFacing = 'AWAY';
  } else {
    palmFacing = 'TOWARD_CAMERA';
  }

  return {
    rollAngle,
    rollDeg,
    palmFacing,
    palmNormal: { x: nx, y: ny, z: nz },
  };
}

export function poseToCompatGesture(pose: SemanticPoseId): HandGestureType {
  if (pose === 'PINCH') return 'PINCH_GRAB';
  if (pose === 'PEACE') return 'PEACE_SIGN';
  return pose;
}

/**
 * 100% orientation-invariant and palm-scale-normalized single-hand classifier
 * outputting 5-bit finger bitmask (0..31), continuous curl ratios (0..1),
 * 3D orientation (rollAngle + palmFacing), and 18 semantic hand poses.
 */
export function classifySingleHandRaw(
  lm: HandLandmarkPoint[],
  options?: ClassifyHandOptions
): SingleHandClassification {
  const wrist = lm[0] ?? { x: 0.5, y: 0.5, z: 0 };
  const middleMcp = lm[9] ?? wrist;
  const palmScale = Math.max(0.03, dist3DWeighted(wrist, middleMcp));
  const palmCenter3D = computePalmCenter(lm);
  const palmCenter2D = { x: palmCenter3D.x, y: palmCenter3D.y };
  const palmCenterPt: HandLandmarkPoint = palmCenter3D;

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
  const middleTip = lm[12];
  const pinkyMcp = lm[17];

  const thumbOutRatio = thumbTip && pinkyMcp ? dist3DWeighted(thumbTip, pinkyMcp) / palmScale : 0;
  const thumbStraight =
    thumbMcp && thumbIp && thumbTip
      ? dotWeighted3D(thumbMcp, thumbIp, thumbIp, thumbTip)
      : thumbCmc && thumbIp && thumbTip
        ? dotWeighted3D(thumbCmc, thumbIp, thumbIp, thumbTip)
        : 0;
  const thumbExtended = thumbOutRatio > 0.92 && thumbStraight > 0.55;
  const thumbCurl = clamp((0.9 - thumbStraight) / 0.85, 0, 1);
  const thumbHalfCurled = thumbCurl >= 0.28 && thumbCurl <= 0.74 && thumbOutRatio >= 0.65;

  const pinchRatio = thumbTip && indexTip ? dist3DWeighted(thumbTip, indexTip) / palmScale : 1.0;
  const thumbMiddleRatio = thumbTip && middleTip ? dist3DWeighted(thumbTip, middleTip) / palmScale : 1.0;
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

  const fingerCurls: FingerCurlRatios = {
    thumb: thumbCurl,
    index: index.curlRatio,
    middle: middle.curlRatio,
    ring: ring.curlRatio,
    pinky: pinky.curlRatio,
  };

  const fingerBitmask =
    (fingersExtended.thumb ? 16 : 0) |
    (fingersExtended.index ? 8 : 0) |
    (fingersExtended.middle ? 4 : 0) |
    (fingersExtended.ring ? 2 : 0) |
    (fingersExtended.pinky ? 1 : 0);

  const mirrorChirality = Boolean(options?.mirrorChirality);
  const handedness = inferHandedness(options?.mpHandedness, mirrorChirality);
  const orient = computePalmOrientation(lm, palmScale, handedness, mirrorChirality);

  const thumbIndexOrthoDot =
    thumbMcp && thumbTip && indexMcp && indexTip
      ? dotWeighted3D(thumbMcp, thumbTip, indexMcp, indexTip)
      : 1;

  let pose: SemanticPoseId = 'NONE';

  // 1. OK_SIGN: thumb & index touching/near, middle & ring straight, pinky extended/relaxed
  if (
    pinchRatio < 0.44 &&
    middle.isExtended &&
    ring.isExtended &&
    (pinky.isExtended || pinky.extRatio > 1.05)
  ) {
    pose = 'OK_SIGN';
  }
  // 2. Directional Thumb Poses (0b10000): THUMBS_UP, THUMBS_DOWN, THUMB_LEFT, THUMB_RIGHT
  else if (
    index.isCurled &&
    middle.isCurled &&
    ring.isCurled &&
    pinky.isCurled &&
    thumbExtended &&
    thumbTip &&
    thumbMcp &&
    indexMcp &&
    dist2D(thumbTip, indexMcp) / palmScale > 0.58
  ) {
    const tx = thumbTip.x - thumbMcp.x;
    const ty = thumbTip.y - thumbMcp.y;
    if (Math.abs(ty) >= Math.abs(tx) * 1.05 && Math.abs(ty) > 0.03) {
      pose = ty < 0 ? 'THUMBS_UP' : 'THUMBS_DOWN';
    } else if (Math.abs(tx) > 0.03) {
      pose = tx < 0 ? 'THUMB_LEFT' : 'THUMB_RIGHT';
    } else {
      pose = 'THUMBS_UP';
    }
  }
  // 3. CUPPED_GRAB (all 5 fingers half-curled ~0.32..0.72 gripping an invisible sphere)
  else if (
    !index.isExtended &&
    !middle.isExtended &&
    !ring.isExtended &&
    !pinky.isExtended &&
    pinchRatio >= 0.42 &&
    [index.isHalfCurled, middle.isHalfCurled, ring.isHalfCurled, pinky.isHalfCurled, thumbHalfCurled].filter(Boolean)
      .length >= 4 &&
    (index.tipToPalm + middle.tipToPalm + ring.tipToPalm + pinky.tipToPalm) * 0.25 >= 0.78
  ) {
    pose = 'CUPPED_GRAB';
  }
  // 4. FIST (0b00000): all 4 fingers non-extended & curled/tight into palm (and NOT open pinch loop)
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
      pose = 'FIST';
    }
    // 5. All 4 main fingers extended (0b11111 or 0b01111)
    else if (index.isExtended && middle.isExtended && ring.isExtended && pinky.isExtended) {
      if (orient.palmFacing === 'UP') {
        pose = 'FLAT_PALM_UP';
      } else if (orient.palmFacing === 'DOWN') {
        pose = 'FLAT_PALM_DOWN';
      } else if (!thumbExtended || pinchRatio < 0.44) {
        pose = 'FOUR_FINGERS';
      } else if (options?.isStationary && orient.palmFacing === 'TOWARD_CAMERA') {
        pose = 'STOP_PALM';
      } else {
        pose = 'OPEN_PALM';
      }
    }
    // 6. ROCK_HORNS (0b01001 or 0b11001): index + pinky extended, middle + ring curled
    else if (index.isExtended && !middle.isExtended && !ring.isExtended && pinky.isExtended) {
      pose = 'ROCK_HORNS';
    }
    // 7. THREE_FINGERS: 0b01110 OR wide 0b11100
    else if (
      (index.isExtended && middle.isExtended && ring.isExtended && pinky.isCurled && !thumbExtended) ||
      (thumbExtended &&
        index.isExtended &&
        middle.isExtended &&
        ring.isCurled &&
        pinky.isCurled &&
        thumbOutRatio > 1.32 &&
        pinchRatio > 1.05) ||
      (index.isExtended && middle.isExtended && ring.isExtended && pinky.isCurled)
    ) {
      pose = 'THREE_FINGERS';
    }
    // 8. PEACE (0b01100): index + middle straight, ring + pinky curled
    else if (index.isExtended && middle.isExtended && ring.isCurled && pinky.isCurled) {
      pose = 'PEACE';
    }
    // 9. L_FRAME (0b11000) vs INDEX_POINT (0b01000)
    else if (index.isExtended && middle.isCurled && ring.isCurled && pinky.isCurled) {
      if (
        thumbExtended &&
        thumbOutRatio > 1.22 &&
        pinchRatio > 0.85 &&
        Math.abs(thumbIndexOrthoDot) < 0.48
      ) {
        pose = 'L_FRAME';
      } else {
        pose = 'INDEX_POINT';
      }
    }
    // 10. PINCH: thumb & index pinched (when not OK_SIGN / FIST)
    else if (pinchRatio < 0.42) {
      pose = 'PINCH';
    }
  }

  return {
    pose,
    gesture: poseToCompatGesture(pose),
    fingerBitmask,
    fingerBitmaskLabel: formatBitmask(fingerBitmask),
    fingerCurls,
    fingersExtended,
    rollAngle: orient.rollAngle,
    rollDeg: orient.rollDeg,
    palmFacing: orient.palmFacing,
    palmNormal: orient.palmNormal,
    handedness,
    palmScale,
    depthEstimate: clamp((palmScale - 0.08) / 0.22, 0, 1),
    palmCenter: palmCenter2D,
    pinchMid,
    pinchRatio,
    thumbMiddleRatio,
    thumbExtended,
  };
}

interface ScaleSample {
  ts: number;
  palmScale: number;
  sideWristX: number | null;
}

/**
 * 5-frame sliding majority hysteresis filter + hold duration + rapid FIST punch detector
 * (kept backwards-compatible for existing tests while also supporting all 18 SemanticPoseIds).
 */
export class GestureStabilizer {
  private window: SemanticPoseId[] = [];
  private stablePose: SemanticPoseId = 'NONE';
  private stableSinceMs = 0;

  private samples: ScaleSample[] = [];
  private lastPunchAt = -10000;

  public reset(): void {
    this.window = [];
    this.stablePose = 'NONE';
    this.stableSinceMs = 0;
    this.samples = [];
  }

  public update(
    rawPoseOrGesture: SemanticPoseId | HandGestureType,
    palmScale: number,
    nowMs: number,
    sideWristX: number | null = null
  ): {
    stablePose: SemanticPoseId;
    stableGesture: HandGestureType;
    holdDurationMs: number;
    punchImpulse: boolean;
  } {
    const normalizedPose: SemanticPoseId =
      rawPoseOrGesture === 'PINCH_GRAB'
        ? 'PINCH'
        : rawPoseOrGesture === 'PEACE_SIGN'
          ? 'PEACE'
          : rawPoseOrGesture === 'PUNCH_IMPULSE' ||
              rawPoseOrGesture === 'TWO_HAND_EXPLODE' ||
              rawPoseOrGesture === 'PALM_FLICK'
            ? 'NONE'
            : rawPoseOrGesture;

    this.window.push(normalizedPose);
    if (this.window.length > 5) {
      this.window.shift();
    }

    const counts = new Map<SemanticPoseId, number>();
    for (const p of this.window) {
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }

    let winner: SemanticPoseId = this.stablePose;
    let bestCount = 0;
    for (const [p, count] of counts.entries()) {
      if (count >= 3 && count > bestCount) {
        winner = p;
        bestCount = count;
      }
    }

    if (winner !== this.stablePose) {
      this.stablePose = winner;
      this.stableSinceMs = nowMs;
    }

    const holdDurationMs =
      this.stablePose === 'NONE' ? 0 : Math.max(0, nowMs - this.stableSinceMs);

    this.samples.push({ ts: nowMs, palmScale, sideWristX });
    this.samples = this.samples.filter((s) => nowMs - s.ts <= 220);

    let punchImpulse = false;
    if (this.stablePose === 'FIST' && nowMs - this.lastPunchAt > 700 && this.samples.length >= 2) {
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
      stablePose: this.stablePose,
      stableGesture: poseToCompatGesture(this.stablePose),
      holdDurationMs,
      punchImpulse,
    };
  }
}
