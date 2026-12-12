import type {
  CompassDirection8,
  DualTrajectoryPrimitive,
  PalmFacing,
  SemanticPoseId,
  SingleTrajectoryPrimitive,
  SpatialContext,
} from '../types/jarvis';
import { formatBitmask } from './handGestureClassifier';

export type WidgetCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type SpatialDiscreteAction =
  | 'NONE'
  | 'BRAKE_GLOBE'
  | 'REASSEMBLE_RESET'
  | 'PUNCH_SHOCKWAVE'
  | 'CLAP_RESET'
  | 'SNAP_PULSE'
  | 'STOP_SPEAKING_OR_MEDIA'
  | 'VOLUME_UP'
  | 'VOLUME_DOWN'
  | 'SLICE_DELTA'
  | 'SLICE_POINTER'
  | 'TOGGLE_SLICER'
  | 'SPOTIFY_PLAY_PAUSE'
  | 'SPOTIFY_NEXT'
  | 'SPOTIFY_PREV'
  | 'HOLO_NEXT'
  | 'HOLO_PREV'
  | 'CYCLE_SHADER_OR_THEME'
  | 'CIRCLE_SPIN_BOOST'
  | 'THUMBS_CONFIRM'
  | 'OK_CONFIRM'
  | 'TOGGLE_VISOR'
  | 'WAVE_TOGGLE_LIVE'
  | 'CAPTURE_DUAL_FRAME'
  | 'ZEN_CLEAR_WIDGETS'
  | 'SUMMON_FEATURES'
  | 'MINIMIZE_TOPMOST'
  | 'THROW_WIDGET_CORNER'
  | 'AIR_DRAW_INK';

export interface SpatialEnvironmentState {
  isSpeaking: boolean;
  airDrawMode: boolean;
  holoLabOpen: boolean;
  holoSlicerOn?: boolean;
  forgeOpen: boolean;
  musicOpen: boolean;
  hasOpenWidget: boolean;
  laptopOnline: boolean;
}

export interface SpatialRouteInput {
  handsCount: number;
  handedness: 'LEFT' | 'RIGHT' | 'BOTH';
  pose: SemanticPoseId;
  fingerBitmask: number;
  palmFacing: PalmFacing;
  trajectory: SingleTrajectoryPrimitive;
  dualPrimitive: DualTrajectoryPrimitive;
  compassDir: CompassDirection8;
  holdDurationMs: number;
  punchImpulse: boolean;
  dx: number;
  dy: number;
  dzDepth: number;
  rollDelta: number;
  steerRollDelta: number;
  liftDelta: number;
  explodeValue: number | null;
  pointerY: number;
  circleDirection?: 'CW' | 'CCW';
}

export interface SpatialRouteResult {
  context: SpatialContext;
  signature: string;
  actionLabel: string;
  category: '6DOF' | 'HOLOLAB' | 'MEDIA' | 'VOICE' | 'SYSTEM' | 'VISION' | 'WIDGET';
  discreteAction: SpatialDiscreteAction;
  targetCorner?: WidgetCorner;
  analog: {
    dx: number;
    dy: number;
    dzDepth: number;
    dRoll: number;
    ringExpand: number;
    explodeValue: number | null;
    sliceDelta: number;
    pointerSliceY: number | null;
    circleBoostDir: -1 | 0 | 1;
  };
}

export interface CompositionalGrammarStats {
  fingerBitmasks: number;
  semanticPoses: number;
  singleTrajectories: number;
  dualPrimitives: number;
  hands: number;
  contexts: number;
  semanticPoseSignatures: number;
  fullBitmaskSignatures: number;
  totalSignatures: number;
}

export const SPATIAL_CONTEXTS: readonly SpatialContext[] = [
  'VOICE_SPEECH',
  'AIR_DRAW',
  'HOLO_LAB',
  'HOLOGRAM_FORGE',
  'WIDGET_LAYOUT',
  'MEDIA_MUSIC',
  'GLOBE_CORE',
  'DESKTOP_OPS',
];

export function getGrammarStats(): CompositionalGrammarStats {
  const fingerBitmasks = 32;
  const semanticPoses = 18;
  const singleTrajectories = 14;
  const dualPrimitives = 12;
  const hands = 2;
  const contexts = SPATIAL_CONTEXTS.length; // 8

  const semanticPoseSignatures = semanticPoses * singleTrajectories * hands + dualPrimitives; // 516 per context
  const fullBitmaskSignatures = (fingerBitmasks * singleTrajectories * hands + dualPrimitives) * contexts;
  const totalSignatures = semanticPoseSignatures * contexts; // 4,128 named signatures (> 1,500!)

  return {
    fingerBitmasks,
    semanticPoses,
    singleTrajectories,
    dualPrimitives,
    hands,
    contexts,
    semanticPoseSignatures,
    fullBitmaskSignatures,
    totalSignatures,
  };
}

/**
 * Resolves the highest-priority active spatial interaction context:
 * VOICE_SPEECH -> AIR_DRAW -> HOLO_LAB -> HOLOGRAM_FORGE -> WIDGET_LAYOUT -> MEDIA_MUSIC -> GLOBE_CORE -> DESKTOP_OPS
 */
export function resolveActiveSpatialContext(env: SpatialEnvironmentState): SpatialContext {
  if (env.isSpeaking) return 'VOICE_SPEECH';
  if (env.airDrawMode) return 'AIR_DRAW';
  if (env.holoLabOpen) return 'HOLO_LAB';
  if (env.forgeOpen) return 'HOLOGRAM_FORGE';
  if (env.musicOpen) return 'MEDIA_MUSIC';
  if (env.hasOpenWidget) return 'WIDGET_LAYOUT';
  if (env.laptopOnline) return 'GLOBE_CORE';
  return 'GLOBE_CORE';
}

function compassToWidgetCorner(dir: CompassDirection8): WidgetCorner | null {
  switch (dir) {
    case 'NW':
    case 'N':
    case 'W':
      return 'top-left';
    case 'NE':
    case 'E':
      return 'top-right';
    case 'SW':
    case 'S':
      return 'bottom-left';
    case 'SE':
      return 'bottom-right';
    default:
      return null;
  }
}

export function buildGestureSignature(
  handedness: 'LEFT' | 'RIGHT' | 'BOTH',
  pose: SemanticPoseId,
  bitmask: number,
  trajectoryOrDual: string,
  context: SpatialContext
): string {
  const token = pose !== 'NONE' ? pose : formatBitmask(bitmask);
  return `${handedness}:${token}:${trajectoryOrDual}@${context}`;
}

/**
 * Compositional 6-DOF Spatial Gesture Grammar Router (Mark IV.3):
 * Translates any natural hand pose + 3D trajectory + dual-hand spatial primitive
 * into intuitive everyday Iron Man actions cleanly without rigid command memorization.
 */
export function routeSpatialGesture(
  input: SpatialRouteInput,
  env: SpatialEnvironmentState
): SpatialRouteResult {
  const context = resolveActiveSpatialContext(env);
  const {
    handsCount,
    handedness,
    pose,
    fingerBitmask,
    trajectory,
    dualPrimitive,
    compassDir,
    holdDurationMs,
    punchImpulse,
    dx,
    dy,
    dzDepth,
    rollDelta,
    steerRollDelta,
    liftDelta,
    explodeValue,
    pointerY,
  } = input;

  const baseAnalog = {
    dx: 0,
    dy: 0,
    dzDepth: 0,
    dRoll: 0,
    ringExpand: 0,
    explodeValue,
    sliceDelta: 0,
    pointerSliceY: null as number | null,
    circleBoostDir: 0 as -1 | 0 | 1,
  };

  if (handsCount === 0) {
    return {
      context,
      signature: `${handedness}:NONE:IDLE@${context}`,
      actionLabel: 'Show Hand',
      category: '6DOF',
      discreteAction: 'NONE',
      analog: baseAnalog,
    };
  }

  // =====================================================================
  // A. DUAL-HAND COMPOSITIONAL SPATIAL PRIMITIVES (BOTH HANDS VISIBLE)
  // =====================================================================
  if (handsCount >= 2 && dualPrimitive !== 'NONE') {
    const dualSig = buildGestureSignature(
      'BOTH',
      pose,
      fingerBitmask,
      dualPrimitive,
      context
    );

    if (dualPrimitive === 'TWO_HAND_CLAP') {
      return {
        context,
        signature: dualSig,
        actionLabel: '👏 CLAP RESET',
        category: 'SYSTEM',
        discreteAction: 'CLAP_RESET',
        analog: { ...baseAnalog, explodeValue: 0 },
      };
    }

    if (dualPrimitive === 'TWO_HAND_FRAME') {
      return {
        context,
        signature: dualSig,
        actionLabel: '📷 FRAME CAPTURE',
        category: 'VISION',
        discreteAction: 'CAPTURE_DUAL_FRAME',
        analog: baseAnalog,
      };
    }

    if (dualPrimitive === 'TWO_HAND_PUSH_BOTH') {
      return {
        context,
        signature: dualSig,
        actionLabel: '👐 ZEN CLEAR WIDGETS',
        category: 'WIDGET',
        discreteAction: 'ZEN_CLEAR_WIDGETS',
        analog: baseAnalog,
      };
    }

    if (dualPrimitive === 'TWO_HAND_PULL_BOTH') {
      return {
        context,
        signature: dualSig,
        actionLabel: '🤲 SUMMON FEATURES MATRIX',
        category: 'SYSTEM',
        discreteAction: 'SUMMON_FEATURES',
        analog: baseAnalog,
      };
    }

    if (dualPrimitive === 'TWO_HAND_STEER_CW' || dualPrimitive === 'TWO_HAND_STEER_CCW') {
      return {
        context,
        signature: dualSig,
        actionLabel: dualPrimitive === 'TWO_HAND_STEER_CW' ? '🎡 STEER ROLL CW' : '🎡 STEER ROLL CCW',
        category: '6DOF',
        discreteAction: 'NONE',
        analog: {
          ...baseAnalog,
          dRoll: steerRollDelta * 1.45,
          dx,
          dy,
        },
      };
    }

    if (dualPrimitive === 'TWO_HAND_SPREAD' || dualPrimitive === 'TWO_HAND_SQUEEZE') {
      const pct = Math.round((explodeValue ?? 0) * 100);
      return {
        context,
        signature: dualSig,
        actionLabel:
          dualPrimitive === 'TWO_HAND_SPREAD'
            ? `👐 TWO-HAND SPREAD ${pct}%`
            : `🤏 TWO-HAND SQUEEZE ${pct}%`,
        category: env.holoLabOpen ? 'HOLOLAB' : '6DOF',
        discreteAction: 'NONE',
        analog: {
          ...baseAnalog,
          ringExpand: explodeValue ?? 0,
          explodeValue,
          dRoll: steerRollDelta,
        },
      };
    }

    if (dualPrimitive === 'TWO_HAND_LIFT' || dualPrimitive === 'TWO_HAND_LOWER') {
      if (env.holoLabOpen) {
        return {
          context,
          signature: dualSig,
          actionLabel: dualPrimitive === 'TWO_HAND_LIFT' ? '🙌 LASER SLICE UP' : '🙌 LASER SLICE DOWN',
          category: 'HOLOLAB',
          discreteAction: 'SLICE_DELTA',
          analog: { ...baseAnalog, sliceDelta: liftDelta * 2.2 },
        };
      }
      return {
        context,
        signature: dualSig,
        actionLabel: dualPrimitive === 'TWO_HAND_LIFT' ? '🙌 PALM LIFT VOL+' : '🙌 PALM LOWER VOL-',
        category: 'MEDIA',
        discreteAction: dualPrimitive === 'TWO_HAND_LIFT' ? 'VOLUME_UP' : 'VOLUME_DOWN',
        analog: { ...baseAnalog, dy: -liftDelta },
      };
    }

    if (dualPrimitive === 'TWO_HAND_TILT_LEFT' || dualPrimitive === 'TWO_HAND_TILT_RIGHT') {
      return {
        context,
        signature: dualSig,
        actionLabel: dualPrimitive === 'TWO_HAND_TILT_LEFT' ? '⚖️ HORIZON TILT L' : '⚖️ HORIZON TILT R',
        category: '6DOF',
        discreteAction: 'NONE',
        analog: {
          ...baseAnalog,
          dRoll: dualPrimitive === 'TWO_HAND_TILT_LEFT' ? -0.045 : 0.045,
        },
      };
    }
  }

  // =====================================================================
  // B. SINGLE-HAND COMPOSITIONAL SPATIAL ROUTING
  // =====================================================================
  const singleSig = buildGestureSignature(
    handedness,
    pose,
    fingerBitmask,
    punchImpulse ? 'PUSH_FORWARD' : trajectory,
    context
  );

  // 1. Punch Impulse (Kinetic FIST Shockwave)
  if (punchImpulse) {
    return {
      context,
      signature: buildGestureSignature(handedness, 'FIST', fingerBitmask, 'PUSH_FORWARD', context),
      actionLabel: '💥 PUNCH SHOCKWAVE',
      category: '6DOF',
      discreteAction: 'PUNCH_SHOCKWAVE',
      analog: baseAnalog,
    };
  }

  // 2. STOP_PALM held steady > 350ms -> Universal STOP (Voice Barge-in or Media Pause)
  if (pose === 'STOP_PALM' && holdDurationMs > 350) {
    return {
      context,
      signature: singleSig,
      actionLabel: env.isSpeaking ? '✋ STOP SPEAKING' : '✋ STOP / PAUSE',
      category: env.isSpeaking ? 'VOICE' : 'MEDIA',
      discreteAction: 'STOP_SPEAKING_OR_MEDIA',
      analog: baseAnalog,
    };
  }

  // 3. FINGER_SNAP -> Instant Snap Play/Pause or Confirm Pulse
  if (trajectory === 'FINGER_SNAP') {
    return {
      context,
      signature: singleSig,
      actionLabel: '🫰 FINGER SNAP',
      category: 'MEDIA',
      discreteAction: 'SNAP_PULSE',
      analog: baseAnalog,
    };
  }

  // 4. WAVE_SHAKE -> Toggle J.A.R.V.I.S. LIVE
  if (trajectory === 'WAVE_SHAKE') {
    return {
      context,
      signature: singleSig,
      actionLabel: '👋 WAVE · TOGGLE LIVE',
      category: 'VOICE',
      discreteAction: 'WAVE_TOGGLE_LIVE',
      analog: baseAnalog,
    };
  }

  // 5. FIST (Rock / Grip Brake -> Hold > 400ms Reassemble)
  if (pose === 'FIST') {
    return {
      context,
      signature: singleSig,
      actionLabel: holdDurationMs > 400 ? '✊ FIST REASSEMBLE' : '✊ KINETIC BRAKE',
      category: env.holoLabOpen ? 'HOLOLAB' : '6DOF',
      discreteAction: holdDurationMs > 400 ? 'REASSEMBLE_RESET' : 'BRAKE_GLOBE',
      analog: { ...baseAnalog, explodeValue: holdDurationMs > 400 ? 0 : null },
    };
  }

  // 6. FLAT_PALM_UP / FLAT_PALM_DOWN moving vertically -> Common-Sense RAISE / LOWER (Slicer or Volume)
  if (
    (pose === 'FLAT_PALM_UP' && (trajectory === 'MOVE_UP' || trajectory === 'FLICK_UP' || dy < -0.008)) ||
    (pose === 'FLAT_PALM_DOWN' &&
      (trajectory === 'MOVE_DOWN' || trajectory === 'FLICK_DOWN' || dy > 0.008))
  ) {
    const goingUp = pose === 'FLAT_PALM_UP';
    if (env.holoLabOpen) {
      return {
        context,
        signature: singleSig,
        actionLabel: goingUp ? '🔼 RAISE LASER SLICER' : '🔽 LOWER LASER SLICER',
        category: 'HOLOLAB',
        discreteAction: 'SLICE_DELTA',
        analog: { ...baseAnalog, sliceDelta: -dy * 3.0 },
      };
    }
    return {
      context,
      signature: singleSig,
      actionLabel: goingUp ? '🔊 RAISE VOLUME +' : '🔉 LOWER VOLUME -',
      category: 'MEDIA',
      discreteAction: goingUp ? 'VOLUME_UP' : 'VOLUME_DOWN',
      analog: baseAnalog,
    };
  }

  // 7. CIRCLE_CW / CIRCLE_CCW -> Gyroscopic Orbital Spin Boost (or Holo Model Cycle)
  if (trajectory === 'CIRCLE_CW' || trajectory === 'CIRCLE_CCW') {
    const dir = trajectory === 'CIRCLE_CW' ? 1 : -1;
    return {
      context,
      signature: singleSig,
      actionLabel: trajectory === 'CIRCLE_CW' ? '🌀 GYRO SPIN CW' : '🌀 GYRO SPIN CCW',
      category: '6DOF',
      discreteAction: 'CIRCLE_SPIN_BOOST',
      analog: { ...baseAnalog, circleBoostDir: dir },
    };
  }

  // 7.5 8-Way Compass Widget Throw while gripping with CUPPED_GRAB & fast directional flick
  if (
    pose === 'CUPPED_GRAB' &&
    env.hasOpenWidget &&
    (trajectory === 'FLICK_UP' ||
      trajectory === 'FLICK_DOWN' ||
      trajectory === 'FLICK_LEFT' ||
      trajectory === 'FLICK_RIGHT')
  ) {
    const corner = compassToWidgetCorner(compassDir);
    if (corner) {
      return {
        context,
        signature: singleSig,
        actionLabel: `🧭 THROW WIDGET ${compassDir}`,
        category: 'WIDGET',
        discreteAction: 'THROW_WIDGET_CORNER',
        targetCorner: corner,
        analog: baseAnalog,
      };
    }
  }

  // 8. Quick Horizontal & Downward Flicks
  if (trajectory === 'FLICK_LEFT' || trajectory === 'FLICK_RIGHT') {
    const right = trajectory === 'FLICK_RIGHT';
    if (env.musicOpen) {
      return {
        context,
        signature: singleSig,
        actionLabel: right ? '⏭ FLICK NEXT SONG' : '⏮ FLICK PREV SONG',
        category: 'MEDIA',
        discreteAction: right ? 'SPOTIFY_NEXT' : 'SPOTIFY_PREV',
        analog: baseAnalog,
      };
    }
    if (env.holoLabOpen) {
      return {
        context,
        signature: singleSig,
        actionLabel: right ? '📦 NEXT HOLO MODEL' : '📦 PREV HOLO MODEL',
        category: 'HOLOLAB',
        discreteAction: right ? 'HOLO_NEXT' : 'HOLO_PREV',
        analog: baseAnalog,
      };
    }
    if (env.hasOpenWidget) {
      const corner = compassToWidgetCorner(compassDir) || (right ? 'top-right' : 'top-left');
      return {
        context,
        signature: singleSig,
        actionLabel: `↗ DOCK WIDGET (${corner.toUpperCase()})`,
        category: 'WIDGET',
        discreteAction: 'THROW_WIDGET_CORNER',
        targetCorner: corner,
        analog: baseAnalog,
      };
    }
    return {
      context,
      signature: singleSig,
      actionLabel: right ? '💨 FLICK SPIN RIGHT' : '💨 FLICK SPIN LEFT',
      category: '6DOF',
      discreteAction: 'CIRCLE_SPIN_BOOST',
      analog: { ...baseAnalog, circleBoostDir: right ? 1 : -1 },
    };
  }

  if (trajectory === 'FLICK_DOWN' && env.hasOpenWidget) {
    return {
      context,
      signature: singleSig,
      actionLabel: '👇 FLICK MINIMIZE WIDGET',
      category: 'WIDGET',
      discreteAction: 'MINIMIZE_TOPMOST',
      analog: baseAnalog,
    };
  }

  // 9. Air-Draw or Holo Lab Laser Slice Pointer with INDEX_POINT
  if (pose === 'INDEX_POINT') {
    if (env.airDrawMode) {
      return {
        context,
        signature: singleSig,
        actionLabel: '☝️ AIR-DRAW INK',
        category: 'SYSTEM',
        discreteAction: 'AIR_DRAW_INK',
        analog: baseAnalog,
      };
    }
    if (env.holoLabOpen) {
      return {
        context,
        signature: singleSig,
        actionLabel: '☝️ LASER SLICER POINTER',
        category: 'HOLOLAB',
        discreteAction: 'SLICE_POINTER',
        analog: {
          ...baseAnalog,
          pointerSliceY: Number(((0.5 - pointerY) * 2.4).toFixed(2)),
        },
      };
    }
  }

  // 10. Hold-Triggered Semantic Shortcuts (Thumbs Up/Down/L/R, OK Good, Peace, Three, Rock Horns)
  if (pose === 'THUMBS_UP' && holdDurationMs > 450) {
    return {
      context,
      signature: singleSig,
      actionLabel: '👍 THUMBS UP · PLAY / CONFIRM',
      category: 'MEDIA',
      discreteAction: 'SPOTIFY_PLAY_PAUSE',
      analog: baseAnalog,
    };
  }
  if (pose === 'THUMBS_DOWN' && holdDurationMs > 450) {
    return {
      context,
      signature: singleSig,
      actionLabel: '👎 THUMBS DOWN · VOL-',
      category: 'MEDIA',
      discreteAction: 'VOLUME_DOWN',
      analog: baseAnalog,
    };
  }
  if (pose === 'THUMB_LEFT' && holdDurationMs > 420) {
    return {
      context,
      signature: singleSig,
      actionLabel: '👈 PREV TRACK',
      category: 'MEDIA',
      discreteAction: 'SPOTIFY_PREV',
      analog: baseAnalog,
    };
  }
  if (pose === 'THUMB_RIGHT' && holdDurationMs > 420) {
    return {
      context,
      signature: singleSig,
      actionLabel: '👉 NEXT TRACK',
      category: 'MEDIA',
      discreteAction: 'SPOTIFY_NEXT',
      analog: baseAnalog,
    };
  }
  if (pose === 'PEACE' && holdDurationMs > 500) {
    return {
      context,
      signature: singleSig,
      actionLabel: env.holoLabOpen ? '✌ CYCLE SHADER' : '✌ CYCLE THEME',
      category: env.holoLabOpen ? 'HOLOLAB' : 'SYSTEM',
      discreteAction: 'CYCLE_SHADER_OR_THEME',
      analog: baseAnalog,
    };
  }
  if (pose === 'THREE_FINGERS' && holdDurationMs > 650) {
    return {
      context,
      signature: singleSig,
      actionLabel: '🤟 TOGGLE HOLO SLICER',
      category: 'HOLOLAB',
      discreteAction: 'TOGGLE_SLICER',
      analog: baseAnalog,
    };
  }
  if (pose === 'ROCK_HORNS' && holdDurationMs > 650) {
    return {
      context,
      signature: singleSig,
      actionLabel: '🤘 MARK 42 VISOR HUD',
      category: 'SYSTEM',
      discreteAction: 'TOGGLE_VISOR',
      analog: baseAnalog,
    };
  }

  // 11. Continuous 6-DOF Spatial Orbit, Wrist Roll & Depth Zoom (OPEN_PALM / CUPPED_GRAB / PINCH / OK_SIGN / FOUR_FINGERS / L_FRAME)
  const orbitPoses = new Set<SemanticPoseId>([
    'OPEN_PALM',
    'STOP_PALM',
    'FLAT_PALM_UP',
    'FLAT_PALM_DOWN',
    'CUPPED_GRAB',
    'PINCH',
    'OK_SIGN',
    'FOUR_FINGERS',
    'L_FRAME',
  ]);
  if (orbitPoses.has(pose)) {
    const sens = pose === 'OK_SIGN' ? 2.2 : pose === 'PINCH' ? 1.8 : 1.05;
    const isOkConfirm = pose === 'OK_SIGN' && holdDurationMs > 550;
    const isTwist = trajectory === 'TWIST_CW' || trajectory === 'TWIST_CCW';
    const isPushPull = trajectory === 'PUSH_FORWARD' || trajectory === 'PULL_BACK';

    let label = '🖐️ 6-DOF ORBIT';
    if (isOkConfirm) label = '👌 GOOD · CONFIRMED';
    else if (isTwist) label = '🌀 WRIST TWIST ROLL';
    else if (trajectory === 'PUSH_FORWARD') label = '🫸 PUSH · ZOOM OUT';
    else if (trajectory === 'PULL_BACK') label = '🫷 PULL · ZOOM IN';
    else if (pose === 'CUPPED_GRAB') label = '🤏 SPHERE GRIP ORBIT';
    else if (pose === 'PINCH') label = '🤏 PINCH 1.8× ORBIT';
    else if (pose === 'OK_SIGN') label = '👌 TURBO 2.2× ORBIT';

    return {
      context,
      signature: singleSig,
      actionLabel: label,
      category: isOkConfirm ? 'SYSTEM' : '6DOF',
      discreteAction: isOkConfirm ? 'OK_CONFIRM' : 'NONE',
      analog: {
        ...baseAnalog,
        dx: dx * sens,
        dy: dy * sens,
        dzDepth: isPushPull ? (trajectory === 'PUSH_FORWARD' ? 0.14 : -0.14) : dzDepth,
        dRoll: rollDelta * (pose === 'PINCH' || pose === 'OK_SIGN' ? 1.5 : 1.15),
      },
    };
  }

  return {
    context,
    signature: singleSig,
    actionLabel: pose !== 'NONE' ? pose.replace(/_/g, ' ') : `MASK ${formatBitmask(fingerBitmask)}`,
    category: '6DOF',
    discreteAction: 'NONE',
    analog: baseAnalog,
  };
}
