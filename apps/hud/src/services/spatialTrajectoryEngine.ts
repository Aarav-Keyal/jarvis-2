import type {
  CompassDirection8,
  DualTrajectoryPrimitive,
  HandednessLabel,
  SemanticPoseId,
  SingleTrajectoryPrimitive,
} from '../types/jarvis';
import { normalizeAngleDelta, type SingleHandClassification } from './handGestureClassifier';

export interface SpatialHandSample {
  ts: number;
  x: number;
  y: number;
  depth: number;
  roll: number;
  palmScale: number;
  sideWristX: number | null;
  pose: SemanticPoseId;
  bitmask: number;
  thumbMiddleRatio: number;
}

export interface SingleTrajectoryOutput {
  handedness: HandednessLabel;
  pose: SemanticPoseId;
  bitmask: number;
  trajectory: SingleTrajectoryPrimitive;
  dx: number;
  dy: number;
  dzDepth: number;
  rollDelta: number;
  vx: number;
  vy: number;
  velocityMag: number;
  compassDir: CompassDirection8;
  holdDurationMs: number;
  isStationary: boolean;
}

export interface DualTrajectoryOutput {
  dualPrimitive: DualTrajectoryPrimitive;
  explodeValue: number | null;
  steerRollDelta: number;
  liftDelta: number;
  tiltAngleDiff: number;
  interHandDist: number;
  frameHoldMs: number;
}

interface HandTrackBuffer {
  samples: SpatialHandSample[];
  anchorX: number;
  anchorY: number;
  anchorSinceTs: number;
  anchorPose: SemanticPoseId;
  lastFlickAt: number;
  lastPushPullAt: number;
  lastCircleAt: number;
  lastWaveAt: number;
  lastSnapAt: number;
  lastRollAngle: number | null;
}

function createEmptyTrack(): HandTrackBuffer {
  return {
    samples: [],
    anchorX: 0.5,
    anchorY: 0.5,
    anchorSinceTs: 0,
    anchorPose: 'NONE',
    lastFlickAt: -10000,
    lastPushPullAt: -10000,
    lastCircleAt: -10000,
    lastWaveAt: -10000,
    lastSnapAt: -10000,
    lastRollAngle: null,
  };
}

export function computeCompass8(dx: number, dy: number): CompassDirection8 {
  const mag = Math.hypot(dx, dy);
  if (mag < 0.015) return 'CENTER';
  // Screen coords: +x East, -y North
  const angleDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const normalized = (angleDeg + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  const dirs: CompassDirection8[] = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
  return dirs[idx] ?? 'CENTER';
}

/**
 * Spatial Trajectory Engine (Mark IV.3):
 * Tracks 450ms (velocity/twist/wave/snap) and 900ms (270° circular winding) windows
 * to emit 14+ Single-Hand Motion Primitives and 12 Dual-Hand Spatial Primitives.
 */
export class SpatialTrajectoryEngine {
  private tracks: Record<'primary' | 'secondary', HandTrackBuffer> = {
    primary: createEmptyTrack(),
    secondary: createEmptyTrack(),
  };

  private externalExplodeValue = 0;
  private prevInterDist: number | null = null;
  private prevSteerAngle: number | null = null;
  private frameStartTs: number | null = null;
  private lastClapAt = -10000;
  private lastFrameTriggerAt = -10000;
  private lastDualPushPullAt = -10000;

  public reset(): void {
    this.tracks.primary = createEmptyTrack();
    this.tracks.secondary = createEmptyTrack();
    this.prevInterDist = null;
    this.prevSteerAngle = null;
    this.frameStartTs = null;
  }

  public syncExternalExplode(val: number): void {
    this.externalExplodeValue = Math.max(0, Math.min(1, val));
  }

  private pushSample(
    buf: HandTrackBuffer,
    cls: SingleHandClassification,
    trackPt: { x: number; y: number },
    nowMs: number,
    sideWristX: number | null
  ): SingleTrajectoryOutput {
    const prev = buf.samples[buf.samples.length - 1] ?? null;

    buf.samples.push({
      ts: nowMs,
      x: trackPt.x,
      y: trackPt.y,
      depth: cls.depthEstimate,
      roll: cls.rollAngle,
      palmScale: cls.palmScale,
      sideWristX,
      pose: cls.pose,
      bitmask: cls.fingerBitmask,
      thumbMiddleRatio: cls.thumbMiddleRatio,
    });
    // Retain up to 950ms for 270° circle winding, slicing 450ms sub-window for short primitives
    buf.samples = buf.samples.filter((s) => nowMs - s.ts <= 950);

    // Per-frame smooth analog 6-DOF deltas
    let dx = 0;
    let dy = 0;
    let dzDepth = 0;
    let rollDelta = 0;
    if (prev && nowMs - prev.ts < 250) {
      const rawDx = trackPt.x - prev.x;
      const rawDy = trackPt.y - prev.y;
      dx = Math.abs(rawDx) > 0.0028 ? rawDx : 0;
      dy = Math.abs(rawDy) > 0.0028 ? rawDy : 0;

      const scaleDz = (cls.palmScale - prev.palmScale) * 2.2;
      const sideDz =
        sideWristX !== null && prev.sideWristX !== null ? (sideWristX - prev.sideWristX) * 1.1 : 0;
      const rawDz = sideWristX !== null && prev.sideWristX !== null ? sideDz : scaleDz;
      dzDepth = Math.abs(rawDz) > 0.003 ? Math.max(-0.18, Math.min(0.18, rawDz)) : 0;

      const rawRoll =
        buf.lastRollAngle !== null ? normalizeAngleDelta(cls.rollAngle - buf.lastRollAngle) : 0;
      rollDelta = Math.abs(rawRoll) > 0.014 ? Math.max(-0.32, Math.min(0.32, rawRoll)) : 0;
    }
    buf.lastRollAngle = cls.rollAngle;

    // Anchor stability for STATIC_HOLD / LONG_HOLD
    if (
      buf.anchorSinceTs === 0 ||
      cls.pose !== buf.anchorPose ||
      Math.hypot(trackPt.x - buf.anchorX, trackPt.y - buf.anchorY) > 0.036
    ) {
      buf.anchorX = trackPt.x;
      buf.anchorY = trackPt.y;
      buf.anchorSinceTs = nowMs;
      buf.anchorPose = cls.pose;
    }
    const holdDurationMs = Math.max(0, nowMs - buf.anchorSinceTs);

    const w450 = buf.samples.filter((s) => nowMs - s.ts <= 450);
    const w150 = buf.samples.filter((s) => nowMs - s.ts <= 150);
    const w250 = buf.samples.filter((s) => nowMs - s.ts <= 250);
    const w170 = buf.samples.filter((s) => nowMs - s.ts <= 170);
    const w650 = buf.samples.filter((s) => nowMs - s.ts <= 650);

    // Instant velocity over ~100..150ms
    let vx = 0;
    let vy = 0;
    if (w150.length >= 2) {
      const first = w150[0]!;
      const dtSec = Math.max(0.02, (nowMs - first.ts) / 1000);
      vx = (trackPt.x - first.x) / dtSec;
      vy = (trackPt.y - first.y) / dtSec;
    }
    const velocityMag = Math.hypot(vx, vy);
    const isStationary = velocityMag < 0.16 && Math.abs(rollDelta) < 0.04;

    const dispSample = w250[0] ?? w450[0] ?? buf.samples[0]!;
    const compassDir = computeCompass8(trackPt.x - dispSample.x, trackPt.y - dispSample.y);

    let trajectory: SingleTrajectoryPrimitive = 'IDLE';

    // 1. FINGER_SNAP (thumb + middle tip distance jumps from <0.35 to >0.78 within 160ms)
    if (nowMs - buf.lastSnapAt > 750 && w170.length >= 2) {
      let minRatio = cls.thumbMiddleRatio;
      for (const s of w170) {
        if (s.thumbMiddleRatio < minRatio) minRatio = s.thumbMiddleRatio;
      }
      if (minRatio < 0.35 && cls.thumbMiddleRatio > 0.78) {
        buf.lastSnapAt = nowMs;
        trajectory = 'FINGER_SNAP';
      }
    }

    // 2. High-velocity FLICK (left/right/up/down)
    if (trajectory === 'IDLE' && nowMs - buf.lastFlickAt > 650 && velocityMag > 1.15) {
      buf.lastFlickAt = nowMs;
      if (Math.abs(vx) >= Math.abs(vy)) {
        trajectory = vx < 0 ? 'FLICK_LEFT' : 'FLICK_RIGHT';
      } else {
        trajectory = vy < 0 ? 'FLICK_UP' : 'FLICK_DOWN';
      }
    }

    // 3. WAVE_SHAKE (2+ rapid horizontal reversals within 650ms)
    if (trajectory === 'IDLE' && nowMs - buf.lastWaveAt > 1100 && w650.length >= 6) {
      let minX = trackPt.x;
      let maxX = trackPt.x;
      let reversals = 0;
      let lastDir = 0;
      let refX = w650[0]!.x;
      for (let i = 1; i < w650.length; i++) {
        const sx = w650[i]!.x;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx);
        const step = sx - refX;
        if (Math.abs(step) > 0.022) {
          const dir = step > 0 ? 1 : -1;
          if (lastDir !== 0 && dir !== lastDir) {
            reversals += 1;
          }
          lastDir = dir;
          refX = sx;
        }
      }
      if (reversals >= 2 && maxX - minX > 0.09) {
        buf.lastWaveAt = nowMs;
        trajectory = 'WAVE_SHAKE';
      }
    }

    // 4. CIRCLE_CW / CIRCLE_CCW (270° angular winding around centroid within 900ms)
    if (trajectory === 'IDLE' && nowMs - buf.lastCircleAt > 950 && buf.samples.length >= 8) {
      const spanMs = nowMs - buf.samples[0]!.ts;
      if (spanMs >= 260) {
        let cx = 0;
        let cy = 0;
        for (const s of buf.samples) {
          cx += s.x;
          cy += s.y;
        }
        cx /= buf.samples.length;
        cy /= buf.samples.length;

        let radiusSum = 0;
        for (const s of buf.samples) {
          radiusSum += Math.hypot(s.x - cx, s.y - cy);
        }
        const avgR = radiusSum / buf.samples.length;

        if (avgR > 0.032) {
          let winding = 0;
          let prevAng = Math.atan2(buf.samples[0]!.y - cy, buf.samples[0]!.x - cx);
          for (let i = 1; i < buf.samples.length; i++) {
            const ang = Math.atan2(buf.samples[i]!.y - cy, buf.samples[i]!.x - cx);
            winding += normalizeAngleDelta(ang - prevAng);
            prevAng = ang;
          }
          if (Math.abs(winding) >= 4.71) {
            buf.lastCircleAt = nowMs;
            trajectory = winding > 0 ? 'CIRCLE_CW' : 'CIRCLE_CCW';
          }
        }
      }
    }

    // 5. PUSH_FORWARD / PULL_BACK (depth scale growth/shrink > 12-13% or Side wrist surge)
    if (trajectory === 'IDLE' && nowMs - buf.lastPushPullAt > 550 && w250.length >= 2) {
      let minS = cls.palmScale;
      let maxS = cls.palmScale;
      let maxSideDelta = 0;
      for (const s of w250) {
        if (s.palmScale < minS) minS = s.palmScale;
        if (s.palmScale > maxS) maxS = s.palmScale;
        if (sideWristX !== null && s.sideWristX !== null) {
          const sd = sideWristX - s.sideWristX;
          if (Math.abs(sd) > Math.abs(maxSideDelta)) maxSideDelta = sd;
        }
      }
      const grow = (cls.palmScale - minS) / Math.max(0.02, minS);
      const shrink = (cls.palmScale - maxS) / Math.max(0.02, maxS);
      if (grow > 0.13 || maxSideDelta > 0.065) {
        buf.lastPushPullAt = nowMs;
        trajectory = 'PUSH_FORWARD';
      } else if (shrink < -0.12 || maxSideDelta < -0.065) {
        buf.lastPushPullAt = nowMs;
        trajectory = 'PULL_BACK';
      }
    }

    // 6. TWIST_CW / TWIST_CCW (accumulated wrist roll > 0.18 rad in 250ms or fast per-frame twist)
    if (trajectory === 'IDLE' && w250.length >= 2) {
      let totalRoll = 0;
      for (let i = 1; i < w250.length; i++) {
        totalRoll += normalizeAngleDelta(w250[i]!.roll - w250[i - 1]!.roll);
      }
      if (Math.abs(totalRoll) > 0.18 || Math.abs(rollDelta) > 0.06) {
        const sign = Math.abs(totalRoll) > 0.18 ? totalRoll : rollDelta;
        trajectory = sign > 0 ? 'TWIST_CW' : 'TWIST_CCW';
      }
    }

    // 7. Continuous MOVE_LEFT / MOVE_RIGHT / MOVE_UP / MOVE_DOWN
    if (trajectory === 'IDLE' && velocityMag >= 0.18) {
      if (Math.abs(vx) >= Math.abs(vy)) {
        trajectory = vx < 0 ? 'MOVE_LEFT' : 'MOVE_RIGHT';
      } else {
        trajectory = vy < 0 ? 'MOVE_UP' : 'MOVE_DOWN';
      }
    }

    // 8. STATIC_HOLD / LONG_HOLD
    if (trajectory === 'IDLE') {
      if (holdDurationMs >= 1100) trajectory = 'LONG_HOLD';
      else if (holdDurationMs >= 450) trajectory = 'STATIC_HOLD';
    }

    return {
      handedness: cls.handedness,
      pose: cls.pose,
      bitmask: cls.fingerBitmask,
      trajectory,
      dx,
      dy,
      dzDepth,
      rollDelta,
      vx,
      vy,
      velocityMag,
      compassDir,
      holdDurationMs,
      isStationary,
    };
  }

  public updateSingle(
    cls: SingleHandClassification,
    trackPt: { x: number; y: number },
    nowMs: number,
    sideWristX: number | null = null
  ): SingleTrajectoryOutput {
    this.prevInterDist = null;
    this.prevSteerAngle = null;
    this.frameStartTs = null;
    return this.pushSample(this.tracks.primary, cls, trackPt, nowMs, sideWristX);
  }

  public updateDual(
    c0: SingleHandClassification,
    pt0: { x: number; y: number },
    c1: SingleHandClassification,
    pt1: { x: number; y: number },
    nowMs: number,
    sideWristX: number | null = null
  ): {
    primary: SingleTrajectoryOutput;
    secondary: SingleTrajectoryOutput;
    dual: DualTrajectoryOutput;
  } {
    const primary = this.pushSample(this.tracks.primary, c0, pt0, nowMs, sideWristX);
    const secondary = this.pushSample(this.tracks.secondary, c1, pt1, nowMs, null);

    // Order left-most vs right-most hand spatially for steering & tilt calculations
    const leftFirst = pt0.x <= pt1.x;
    const leftPt = leftFirst ? pt0 : pt1;
    const rightPt = leftFirst ? pt1 : pt0;

    const interHandDist = Math.hypot(rightPt.x - leftPt.x, rightPt.y - leftPt.y);
    const steerAngle = Math.atan2(rightPt.y - leftPt.y, rightPt.x - leftPt.x);
    const tiltAngleDiff = leftPt.y - rightPt.y; // > 0 means left is lower (tilted CCW/left)

    let dualPrimitive: DualTrajectoryPrimitive = 'NONE';
    let explodeValue: number | null = null;
    let steerRollDelta = 0;
    let frameHoldMs = 0;

    // 1. TWO_HAND_CLAP: open hands rapidly converging inside < 0.14
    const clapPoses = new Set<SemanticPoseId>([
      'OPEN_PALM',
      'STOP_PALM',
      'FOUR_FINGERS',
      'CUPPED_GRAB',
      'FLAT_PALM_UP',
      'FLAT_PALM_DOWN',
    ]);
    if (
      nowMs - this.lastClapAt > 900 &&
      clapPoses.has(c0.pose) &&
      clapPoses.has(c1.pose) &&
      interHandDist < 0.14 &&
      this.prevInterDist !== null &&
      this.prevInterDist >= 0.16
    ) {
      this.lastClapAt = nowMs;
      dualPrimitive = 'TWO_HAND_CLAP';
      this.externalExplodeValue = 0;
      explodeValue = 0;
    }

    // 2. TWO_HAND_FRAME: both hands in L_FRAME / PINCH / INDEX_POINT held separated > 450ms
    const framePoses = new Set<SemanticPoseId>(['L_FRAME', 'PINCH', 'INDEX_POINT']);
    if (
      dualPrimitive === 'NONE' &&
      framePoses.has(c0.pose) &&
      framePoses.has(c1.pose) &&
      Math.abs(rightPt.x - leftPt.x) >= 0.16 &&
      Math.abs(c0.palmCenter.y - c1.palmCenter.y) < 0.35
    ) {
      if (this.frameStartTs === null) this.frameStartTs = nowMs;
      frameHoldMs = nowMs - this.frameStartTs;
      if (frameHoldMs >= 450 && nowMs - this.lastFrameTriggerAt > 2000) {
        this.lastFrameTriggerAt = nowMs;
        dualPrimitive = 'TWO_HAND_FRAME';
      }
    } else {
      this.frameStartTs = null;
    }

    // 3. TWO_HAND_PUSH_BOTH / TWO_HAND_PULL_BOTH
    if (dualPrimitive === 'NONE' && nowMs - this.lastDualPushPullAt > 1100) {
      if (primary.trajectory === 'PUSH_FORWARD' && secondary.trajectory === 'PUSH_FORWARD') {
        this.lastDualPushPullAt = nowMs;
        dualPrimitive = 'TWO_HAND_PUSH_BOTH';
      } else if (primary.trajectory === 'PULL_BACK' && secondary.trajectory === 'PULL_BACK') {
        this.lastDualPushPullAt = nowMs;
        dualPrimitive = 'TWO_HAND_PULL_BOTH';
      }
    }

    // 4. TWO_HAND_STEER_CW / TWO_HAND_STEER_CCW
    if (this.prevSteerAngle !== null && interHandDist > 0.16) {
      const rawSteer = normalizeAngleDelta(steerAngle - this.prevSteerAngle);
      if (Math.abs(rawSteer) > 0.015) {
        steerRollDelta = Math.max(-0.3, Math.min(0.3, rawSteer));
        if (dualPrimitive === 'NONE' && Math.abs(rawSteer) > 0.032) {
          dualPrimitive = rawSteer > 0 ? 'TWO_HAND_STEER_CW' : 'TWO_HAND_STEER_CCW';
        }
      }
    }

    // 5. TWO_HAND_SPREAD / TWO_HAND_SQUEEZE (continuous explode / ring expand)
    if (this.prevInterDist !== null) {
      const dDelta = interHandDist - this.prevInterDist;
      const dualActivePoses = new Set<SemanticPoseId>([
        'PINCH',
        'OK_SIGN',
        'OPEN_PALM',
        'CUPPED_GRAB',
        'FOUR_FINGERS',
      ]);
      if (dualActivePoses.has(c0.pose) && dualActivePoses.has(c1.pose)) {
        if (Math.abs(dDelta) > 0.004) {
          this.externalExplodeValue = Math.max(
            0,
            Math.min(1, this.externalExplodeValue + dDelta * 2.6)
          );
          explodeValue = this.externalExplodeValue;
        }
        if (dualPrimitive === 'NONE' && Math.abs(dDelta) > 0.008) {
          dualPrimitive = dDelta > 0 ? 'TWO_HAND_SPREAD' : 'TWO_HAND_SQUEEZE';
        }
      }
    }

    // 6. TWO_HAND_LIFT / TWO_HAND_LOWER
    const avgVy = (primary.vy + secondary.vy) * 0.5;
    const avgDy = (primary.dy + secondary.dy) * 0.5;
    const liftDelta = -avgDy;
    if (
      dualPrimitive === 'NONE' &&
      primary.vy * secondary.vy > 0 &&
      Math.abs(avgVy) > 0.2
    ) {
      dualPrimitive = avgVy < 0 ? 'TWO_HAND_LIFT' : 'TWO_HAND_LOWER';
    }

    // 7. TWO_HAND_TILT_LEFT / TWO_HAND_TILT_RIGHT
    if (dualPrimitive === 'NONE' && interHandDist > 0.16 && Math.abs(tiltAngleDiff) > 0.14) {
      dualPrimitive = tiltAngleDiff > 0 ? 'TWO_HAND_TILT_LEFT' : 'TWO_HAND_TILT_RIGHT';
    }

    this.prevInterDist = interHandDist;
    this.prevSteerAngle = steerAngle;

    return {
      primary,
      secondary,
      dual: {
        dualPrimitive,
        explodeValue,
        steerRollDelta,
        liftDelta,
        tiltAngleDiff,
        interHandDist,
        frameHoldMs,
      },
    };
  }
}
