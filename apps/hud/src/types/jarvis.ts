export type ThemeId = 'gold' | 'emerald' | 'cyan' | 'violet' | 'crimson';

export type PersonaMode =
  | 'auto'
  | 'executive'
  | 'math'
  | 'exam_hack'
  | 'architect'
  | 'focus';

export type UiMode = 'speaking' | 'texting' | 'live';

export type CoreState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'alert';

export type DrawerTab = 'vault' | 'radar' | 'audit' | 'laptop';

export type TtsTier = 'elevenlabs-local' | 'n8n-tts' | 'browser-british' | 'none';

export type WidgetId =
  | 'calculator'
  | 'webcam'
  | 'timer'
  | 'stopwatch'
  | 'music'
  | 'vitals'
  | 'scratchpad'
  | 'converter'
  | 'periodic_table'
  | 'grapher'
  | 'whiteboard'
  | 'clock'
  | 'holo_lab'
  | 'forge'
  | 'ar_telemetry';

export type HoloModelId =
  | 'arc_reactor'
  | 'repulsor_turbine'
  | 'mark_helmet'
  | 'planetary_gear'
  | 'geometry_solids'
  | 'solar_orrery'
  | 'custom_cad';

export type HoloShaderMode = 'hologram' | 'wireframe' | 'xray' | 'thermal';

export type ForgePresetId =
  | 'projectile'
  | 'pendulum'
  | 'wave_interference'
  | 'gravity_orbits';

export type SemanticPoseId =
  | 'NONE'
  | 'OPEN_PALM'
  | 'STOP_PALM'
  | 'FLAT_PALM_UP'
  | 'FLAT_PALM_DOWN'
  | 'FIST'
  | 'CUPPED_GRAB'
  | 'PINCH'
  | 'OK_SIGN'
  | 'INDEX_POINT'
  | 'PEACE'
  | 'THREE_FINGERS'
  | 'FOUR_FINGERS'
  | 'THUMBS_UP'
  | 'THUMBS_DOWN'
  | 'THUMB_LEFT'
  | 'THUMB_RIGHT'
  | 'L_FRAME'
  | 'ROCK_HORNS';

export type HandGestureType =
  | SemanticPoseId
  | 'PUNCH_IMPULSE'
  | 'PINCH_GRAB'
  | 'PEACE_SIGN'
  | 'TWO_HAND_EXPLODE'
  | 'PALM_FLICK';

export type PalmFacing = 'TOWARD_CAMERA' | 'AWAY' | 'UP' | 'DOWN' | 'SIDEWAYS';

export type HandednessLabel = 'LEFT' | 'RIGHT' | 'BOTH';

export type CompassDirection8 = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'CENTER';

export type SingleTrajectoryPrimitive =
  | 'IDLE'
  | 'STATIC_HOLD'
  | 'LONG_HOLD'
  | 'MOVE_LEFT'
  | 'MOVE_RIGHT'
  | 'MOVE_UP'
  | 'MOVE_DOWN'
  | 'FLICK_LEFT'
  | 'FLICK_RIGHT'
  | 'FLICK_UP'
  | 'FLICK_DOWN'
  | 'PUSH_FORWARD'
  | 'PULL_BACK'
  | 'TWIST_CW'
  | 'TWIST_CCW'
  | 'CIRCLE_CW'
  | 'CIRCLE_CCW'
  | 'WAVE_SHAKE'
  | 'FINGER_SNAP';

export type DualTrajectoryPrimitive =
  | 'NONE'
  | 'TWO_HAND_SPREAD'
  | 'TWO_HAND_SQUEEZE'
  | 'TWO_HAND_STEER_CW'
  | 'TWO_HAND_STEER_CCW'
  | 'TWO_HAND_CLAP'
  | 'TWO_HAND_FRAME'
  | 'TWO_HAND_PUSH_BOTH'
  | 'TWO_HAND_PULL_BOTH'
  | 'TWO_HAND_LIFT'
  | 'TWO_HAND_LOWER'
  | 'TWO_HAND_TILT_LEFT'
  | 'TWO_HAND_TILT_RIGHT';

export type SpatialContext =
  | 'VOICE_SPEECH'
  | 'AIR_DRAW'
  | 'HOLO_LAB'
  | 'HOLOGRAM_FORGE'
  | 'WIDGET_LAYOUT'
  | 'MEDIA_MUSIC'
  | 'GLOBE_CORE'
  | 'DESKTOP_OPS';

export type CameraCaptureMode = 'both' | 'front' | 'side';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
  roleHint: 'front' | 'side' | 'unknown';
}

export interface CameraPrefs {
  mode: CameraCaptureMode;
  frontDeviceId: string;
  sideDeviceId: string;
}

export type Mark4UiAction =
  | 'open_widget_holo_lab'
  | 'explode_hologram'
  | 'reassemble_hologram'
  | 'slice_hologram'
  | 'set_holo_shader'
  | 'toggle_hand_tracking'
  | 'open_widget_forge'
  | 'start_diagnostics_sweep'
  | 'open_widget_ar_telemetry'
  | 'toggle_visor_hud'
  | 'set_camera_mode'
  | 'swap_cameras'
  | 'start_live_mode'
  | 'stop_live_mode';

export interface HandLandmarkPoint {
  x: number;
  y: number;
  z: number;
}

export interface FingerTelemetry {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

export interface FingerCurlRatios {
  thumb: number;
  index: number;
  middle: number;
  ring: number;
  pinky: number;
}

export interface HandTelemetryFrame {
  handsCount: number;
  dualActive: boolean;
  activeCameraRole: 'front' | 'side' | 'both' | 'none';
  gesture: HandGestureType;
  rawGesture: HandGestureType;
  pose: SemanticPoseId;
  fingerBitmask: number;
  fingerBitmaskLabel: string;
  fingerCurls: FingerCurlRatios;
  rollAngle: number;
  rollDeg: number;
  rollDelta: number;
  palmFacing: PalmFacing;
  handedness: HandednessLabel;
  depthEstimate: number;
  trajectory: SingleTrajectoryPrimitive;
  dualPrimitive: DualTrajectoryPrimitive;
  compassDir: CompassDirection8;
  velocityMag: number;
  signature: string;
  actionLabel: string;
  punchImpulse: boolean;
  holdDurationMs: number;
  palmScale: number;
  pinchRatio: number;
  fingersExtended: FingerTelemetry;
  handDelta: { dx: number; dy: number };
  pinchDelta: { dx: number; dy: number };
  depthDelta: number;
  pointer: { x: number; y: number };
  explodeValue: number | null;
  airDrawPoint: { x: number; y: number } | null;
  palmSwipeDir: -1 | 0 | 1;
  hands: HandLandmarkPoint[][];
}

export interface SavedForgeApp {
  id: string;
  title: string;
  prompt: string;
  htmlCode: string;
  createdAt: number;
}

export interface WidgetState {
  id: WidgetId;
  open: boolean;
  minimized: boolean;
  x?: number;
  y?: number;
  zIndex: number;
  payload?: Record<string, unknown>;
}

export interface JarvisConfig {
  n8nBase: string;
  token: string;
  localAgent: string;
  visionRelay: string;
  autoSpeak: boolean;
  voiceId: string;
  proactiveCopilot?: boolean;
}

export interface VisualCapture {
  base64: string;
  mime: string;
  source: 'camera' | 'screen' | 'dual_camera';
  width?: number;
  height?: number;
  capturedVia?: string;
  camerasUsed?: Array<'front' | 'side'>;
}

export interface AppUsageItem {
  name: string;
  status?: string;
  detail?: string;
}

export interface GuardianAuditDecision {
  decision?: string;
  reason?: string;
  risk_level?: string;
}

export interface LocalActionPayload {
  tool_name: string;
  parameters?: Record<string, unknown>;
  owner_command?: string;
}

export interface JarvisAppRequest {
  text: string;
  source: 'jarvis_app';
  ui_mode: UiMode;
  persona_mode: PersonaMode;
  device_id: string;
  image_base64?: string;
  image_mime?: string;
  image_source?: 'camera' | 'screen' | 'dual_camera';
}

export interface JarvisAppResponse {
  ok?: boolean;
  reply?: string;
  output?: string;
  spoken_text?: string;
  mood_theme?: ThemeId;
  hud_mode_tag?: string;
  mode?: string;
  status?: string;
  ui_switch?: UiMode;
  ui_action?: Mark4UiAction | (string & {});
  widget_payload?: Record<string, unknown>;
  timer_seconds?: number;
  timer_label?: string;
  local_action?: LocalActionPayload;
  file_url?: string;
  apps_used?: AppUsageItem[];
  guardian?: GuardianAuditDecision;
  execution_ms?: number;
  suggested_followups?: string[];
}

export interface JarvisPingResponse {
  ok: boolean;
  mode?: string;
  lockdown?: boolean;
  version?: string;
  session_mins_left?: number;
}

export interface CloudNote {
  id?: string;
  title: string;
  category: string;
  content: string;
  due_date?: string;
  status: 'active' | 'done';
  updated_at?: string;
}

export interface MilestoneItem {
  label: string;
  date: string;
  tag: string;
  days_left: number;
}

export interface AuditEntry {
  tool_name?: string;
  target_system: string;
  command: string;
  decision: string;
  timestamp: string;
}

export interface DashboardResponse {
  ok: boolean;
  mode?: string;
  session_mins_left?: number;
  notes?: CloudNote[];
  milestones?: MilestoneItem[];
  audit?: AuditEntry[];
}

export interface LaptopHealthResponse {
  ok: boolean;
  version?: string;
  service?: string;
  active_elevenlabs_keys?: number;
  exhausted_elevenlabs_keys?: number;
  vision_studio_online?: boolean;
}

export interface LaptopVitalsResponse {
  ok: boolean;
  version?: string;
  cpu: number;
  ram: number;
  disk: number;
  battery: number | null;
  plugged: boolean;
  active_window: string;
  uptime_mins: number;
  active_elevenlabs_keys?: number;
  vision_studio_live?: boolean;
}

export interface NowPlayingResponse {
  ok: boolean;
  spotify_running: boolean;
  playing: boolean;
  artist: string;
  title: string;
  raw_title?: string;
}

export interface VisionRelayHealth {
  ok: boolean;
  camera_live?: boolean;
  last_frame_age_ms?: number | null;
  has_cached_frame?: boolean;
  connected_clients?: number;
  version?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'jarvis';
  text: string;
  createdAt: number;
  persona?: PersonaMode;
  previewDataUrl?: string;
  fileUrl?: string;
  apps?: AppUsageItem[];
  guardian?: GuardianAuditDecision;
  execMs?: number;
  hudTag?: string;
  queuedOffline?: boolean;
}

export interface FocusTimerState {
  total: number;
  remaining: number;
  running: boolean;
  label: string;
  open: boolean;
}

export interface AudioTelemetryFrame {
  bass: number;
  mid: number;
  high: number;
  level: number;
  active: boolean;
  source: 'none' | 'mic' | 'tts';
}

export interface PairingPayload {
  token?: string;
  n8n?: string;
  local?: string;
  vision?: string;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'info' | 'ok' | 'warn' | 'err';
}
