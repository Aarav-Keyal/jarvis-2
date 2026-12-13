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
  | 'music'
  | 'scratchpad'
  | 'grapher';

export type CameraDeviceOption = {
  deviceId: string;
  label: string;
  preferred: boolean;
};

export interface CameraPrefs {
  selectedDeviceId: string;
}

export type Mark5UiAction =
  | 'open_widget_calculator'
  | 'open_widget_timer'
  | 'start_focus_timer'
  | 'open_widget_grapher'
  | 'open_widget_music'
  | 'open_widget_scratchpad'
  | 'open_widget_webcam'
  | 'open_widget_features'
  | 'close_all_widgets'
  | 'end_conversation'
  | 'guardian_status'
  | 'guardian_pause'
  | 'guardian_resume'
  | 'guardian_emergency_stop';

export type GuardianOverrideAction =
  | 'EMERGENCY_STOP'
  | 'PAUSE_30M'
  | 'BONUS_30M'
  | 'RESUME';

export interface GuardianStatusResponse {
  ok: boolean;
  enabled: boolean;
  always_on_lock: boolean;
  override_mode: 'ACTIVE' | 'PAUSED' | 'STOPPED' | string;
  paused_until_ts: number;
  bonus_yt_minutes_today: number;
  study_minutes: number;
  work_minutes: number;
  yt_study_minutes: number;
  yt_entertainment_minutes: number;
  yt_shorts_minutes: number;
  continuous_focus_minutes: number;
  break_minutes: number;
  blocked_attempts: number;
  subjects_completed: string[];
  last_block_reason: string;
  yt_limit_minutes: number;
  shorts_limit_minutes: number;
  reward_unlocked: boolean;
  streak_days: number;
  in_study_sprint: boolean;
  yt_locked: boolean;
  shorts_locked: boolean;
  should_rest: boolean;
  rest_reason: string;
  execution_counter: number;
  watchdog_alive: boolean;
  cloud_relay_configured: boolean;
  watchdog_stop_requested?: boolean;
  shutdown_all_requested?: boolean;
  recommended_action?: string;
  mentor_advice?: string;
  next_exam_subject?: string;
  next_exam_date?: string;
  next_exam_chapter?: string;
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
  guardianNtfyTopic?: string;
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
  blocked_by_guardian?: boolean;
  action_id?: string;
  tool_name?: string;
  parameters?: Record<string, unknown>;
  reply?: string;
  spoken_text?: string;
  dispatch_ms?: number;
  mood_theme?: ThemeId;
  hud_mode_tag?: string;
  guardian?: GuardianStatusResponse;
  ui_action?: string;
  timer_seconds?: number;
  timer_label?: string;
}

export interface JarvisAppRequest {
  text: string;
  source: 'jarvis_app';
  ui_mode: UiMode;
  persona_mode: PersonaMode;
  device_id: string;
  guardian_context?: string;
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
  ui_action?: Mark5UiAction | (string & {});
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
