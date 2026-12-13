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

export type CameraDeviceOption = {
  deviceId: string;
  label: string;
  preferred: boolean;
};

export interface CameraPrefs {
  selectedDeviceId: string;
}

export type Mark4UiAction =
  | 'open_widget_holo_lab'
  | 'explode_hologram'
  | 'reassemble_hologram'
  | 'slice_hologram'
  | 'set_holo_shader'
  | 'open_widget_forge'
  | 'start_diagnostics_sweep'
  | 'open_widget_ar_telemetry'
  | 'toggle_visor_hud'
  | 'end_conversation';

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
  source: 'camera' | 'screen';
  width?: number;
  height?: number;
  capturedVia?: string;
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

export interface FastCommandResponse {
  ok: boolean;
  matched: boolean;
  dry_run?: boolean;
  action_id?: string;
  tool_name?: string;
  parameters?: Record<string, unknown>;
  reply?: string;
  spoken_text?: string;
  dispatch_ms?: number;
}

export interface JarvisAppRequest {
  text: string;
  source: 'jarvis_app';
  ui_mode: UiMode;
  persona_mode: PersonaMode;
  device_id: string;
  image_base64?: string;
  image_mime?: string;
  image_source?: 'camera' | 'screen';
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
