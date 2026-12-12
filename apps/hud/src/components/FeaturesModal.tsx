import { useMemo, useState } from 'react';
import {
  Activity,
  AppWindow,
  Atom,
  BookOpen,
  Box,
  Briefcase,
  Calculator,
  Camera,
  Clock,
  Cloud,
  Code2,
  Cpu,
  Disc3,
  Ear,
  EyeOff,
  FileText,
  Flame,
  GraduationCap,
  Hammer,
  Hand,
  ImagePlus,
  Layers,
  LineChart,
  Monitor,
  NotebookPen,
  PenTool,
  Play,
  Radio,
  Repeat,
  ScanEye,
  Scissors,
  Search,
  Shield,
  Sparkles,
  Target,
  Timer,
  Video,
  Watch,
  X,
  Zap,
} from 'lucide-react';
import type { PersonaMode, ThemeId, WidgetId } from '../types/jarvis';

export type FeatureCategory =
  | 'all'
  | 'mark4'
  | 'widgets'
  | 'spotify'
  | 'study'
  | 'laptop'
  | 'vision'
  | 'cloud';

export interface FeatureAction {
  type:
    | 'widget'
    | 'persona'
    | 'theme'
    | 'command'
    | 'camera_vision'
    | 'scan_screen'
    | 'upload_photo'
    | 'toggle_wake'
    | 'live'
    | 'close_widgets'
    | 'open_drawer'
    | 'hand_tracking'
    | 'air_draw'
    | 'diagnostics'
    | 'visor_hud';
  widgetId?: WidgetId;
  widgetPayload?: Record<string, unknown>;
  persona?: PersonaMode;
  theme?: ThemeId;
  command?: string;
}

interface FeatureCardSpec {
  id: string;
  category: Exclude<FeatureCategory, 'all'>;
  categoryLabel: string;
  title: string;
  description: string;
  examples: string[];
  icon: typeof Sparkles;
  action: FeatureAction;
}

const FEATURE_CATALOG: FeatureCardSpec[] = [
  // MARK IV — IRON MAN STARK LAB & MARK IV.2 LIVE SYSTEMS
  {
    id: 'm4_live',
    category: 'mark4',
    categoryLabel: 'Mark IV.2 LIVE',
    title: 'J.A.R.V.I.S. LIVE Continuous Voice',
    description: 'Hands-free Gemini-Live workshop conversation with 1-tap/Spacebar barge-in & 24-turn memory.',
    examples: ['Go live', 'Start live mode', 'Stop live'],
    icon: Radio,
    action: { type: 'live' },
  },
  {
    id: 'm4_spatial_6dof',
    category: 'mark4',
    categoryLabel: 'Mark IV.3 6-DOF Engine',
    title: 'Natural 6-DOF Spatial Gestures (1,500+ Compositional Engine)',
    description:
      'Common-sense Iron Man physics: Grab/Move, Twist Wrist Roll, Push/Pull Zoom, Lift/Lower Palm, Horizontal Flick, Spread/Squeeze, Clap Reset, L-Frame Stereo Shot, Stop Palm & Snap.',
    examples: ['Enable stealth hand rotation', 'Twisting wrist rolls 3D core', 'Clap or Stop Palm'],
    icon: Hand,
    action: { type: 'hand_tracking' },
  },
  {
    id: 'm4_gestures',
    category: 'mark4',
    categoryLabel: 'Mark IV.2 Gesture AI',
    title: '3D Hand Gestures (Punch / Paper / Good)',
    description: 'Tilt & scale-invariant Fist Punch Shockwave, Open-Palm Orbit, OK/Good Confirm & Thumbs-Up.',
    examples: ['Open-Palm Orbit', 'Fist Punch Shockwave', 'OK / Good Confirm'],
    icon: Sparkles,
    action: { type: 'hand_tracking' },
  },
  {
    id: 'm4_hands',
    category: 'mark4',
    categoryLabel: 'Mark IV.1 Stealth',
    title: 'Stealth Mid-Air 3D Globe Hand Control',
    description: 'Invisible dual-cam MediaPipe tracking (no hand on screen) with silky 3D inertia spin & Z-zoom.',
    examples: ['Enable stealth hand rotation', 'Turn on hand tracking', 'Stop hand tracking'],
    icon: Hand,
    action: { type: 'hand_tracking' },
  },
  {
    id: 'm4_dualcam',
    category: 'mark4',
    categoryLabel: 'Mark IV.1 Stereo',
    title: 'Dual-Camera Stereo Vision (Front + Logitech)',
    description: 'Stitches Built-in Front + Side Logitech feeds for 2-angle Gemini Vision analysis & hand handoff.',
    examples: ['Analyze from both cameras', 'Switch to Logitech camera', 'Swap front and side camera'],
    icon: Camera,
    action: { type: 'camera_vision' },
  },
  {
    id: 'm4_airdraw',
    category: 'mark4',
    categoryLabel: 'Mark IV Optics',
    title: 'Holographic Air-Draw & AI Solver',
    description: 'Point index finger to write equations in mid-air, Peace sign lifts pen, then Solve!',
    examples: ['Air draw mode', 'Start air draw', 'Solve this'],
    icon: PenTool,
    action: { type: 'air_draw' },
  },
  {
    id: 'm4_hololab',
    category: 'mark4',
    categoryLabel: 'Iron Man 2 CAD',
    title: 'Badassium 3D CAD Hologram Workbench',
    description: 'Explodable Arc Reactor, Turbine, Helmet, Gearbox, 3D Geometry + .STL/.OBJ/.GLB loader.',
    examples: ['Open hologram lab', 'Show arc reactor', 'Explode hologram'],
    icon: Box,
    action: { type: 'widget', widgetId: 'holo_lab', widgetPayload: { model: 'arc_reactor' } },
  },
  {
    id: 'm4_slice',
    category: 'mark4',
    categoryLabel: 'CAD Shaders',
    title: 'Laser Slicer & X-Ray / Thermal Shaders',
    description: 'Real WebGL laser cross-section slicing plus Hologram, Wireframe, X-Ray & Thermal shaders.',
    examples: ['Slice hologram', 'X-ray mode', 'Thermal shader'],
    icon: Scissors,
    action: {
      type: 'widget',
      widgetId: 'holo_lab',
      widgetPayload: { model: 'repulsor_turbine', shader: 'thermal', sliceEnabled: true },
    },
  },
  {
    id: 'm4_explode',
    category: 'mark4',
    categoryLabel: 'CAD Explode',
    title: 'Exploded View Stark Helmet / Gearbox',
    description: 'Separates every armor plate or extruded gear tooth with live 2D leader callouts.',
    examples: ['Show helmet explode', 'Open planetary gearbox', 'Reassemble hologram'],
    icon: Layers,
    action: {
      type: 'widget',
      widgetId: 'holo_lab',
      widgetPayload: { model: 'mark_helmet', explode: 0.78 },
    },
  },
  {
    id: 'm4_forge',
    category: 'mark4',
    categoryLabel: 'Iron Man 1 Lab',
    title: 'Hologram Forge (Physics & AI App Studio)',
    description: 'Projectile, RK4 Pendulum, Wave Tank, Gravity Orbits + live AI custom widget compiler!',
    examples: ['Open hologram forge', 'Simulate double pendulum', 'Build a French quiz widget'],
    icon: Hammer,
    action: { type: 'widget', widgetId: 'forge', widgetPayload: { preset: 'pendulum' } },
  },
  {
    id: 'm4_diag',
    category: 'mark4',
    categoryLabel: 'Iron Man 1 Sweep',
    title: 'Pre-Flight Full-System Diagnostics Sweep',
    description: 'Horizontal laser scan testing n8n latency, CPU/RAM/Power, Vision, Spotify, WebGL & Mic.',
    examples: ['Run diagnostics', 'Pre-flight check', 'Check power levels'],
    icon: Activity,
    action: { type: 'diagnostics' },
  },
  {
    id: 'm4_ar',
    category: 'mark4',
    categoryLabel: 'Iron Man 2 AR',
    title: 'AR Blueprint Telemetry & Pin Scanner',
    description: 'Live camera AR targeting reticle that scans objects and pins AI callout labels in 2D.',
    examples: ['Render telemetry', 'AR blueprint mode', 'Scan desk'],
    icon: ScanEye,
    action: { type: 'widget', widgetId: 'ar_telemetry' },
  },
  {
    id: 'm4_visor',
    category: 'mark4',
    categoryLabel: 'Iron Man 3 HUD',
    title: 'Mark 42 Helmet Visor & Proactive Co-Pilot',
    description: 'Translucent curved peripheral power/RAM arcs, compass bar & battery/deadline alerts.',
    examples: ['Engage Mark 42', 'Helmet HUD mode', 'Turn off visor'],
    icon: Shield,
    action: { type: 'visor_hud' },
  },

  // 12 HOLOGRAPHIC WIDGETS
  {
    id: 'w_calc',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Scientific Calculator Deck',
    description: 'Floating trig, log, root & exponent calculator with clickable tape history.',
    examples: ['Open calculator', 'Calculator 45 * 89', 'Calculate 15% of 4800'],
    icon: Calculator,
    action: { type: 'widget', widgetId: 'calculator' },
  },
  {
    id: 'w_webcam',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Live Optics Webcam Widget',
    description: 'Corner Stark viewfinder with instant Snap & Ask AI + hardware LED-off close.',
    examples: ['Open webcam widget', 'Show my camera', 'Look at what I am holding'],
    icon: Camera,
    action: { type: 'widget', widgetId: 'webcam' },
  },
  {
    id: 'w_timer',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Holographic Focus Timer',
    description: 'Circular progress sprint timer with 10/25/45/60m presets and Web Audio chime.',
    examples: ['Start a 25 minute timer', 'Set 45m math sprint', 'Open timer widget'],
    icon: Timer,
    action: { type: 'widget', widgetId: 'timer' },
  },
  {
    id: 'w_stopwatch',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Precision Stopwatch & Laps',
    description: 'Millisecond tabular stopwatch with scrollable lap splits for timed drills.',
    examples: ['Open stopwatch', 'Start stopwatch', 'Launch lap timer'],
    icon: Watch,
    action: { type: 'widget', widgetId: 'stopwatch' },
  },
  {
    id: 'w_music',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Spotify & Media Deck',
    description: 'Live Now-Playing song readout, transport controls, song search & 1-tap playlist.',
    examples: ['Open music deck', 'Show Spotify controller', 'Open media widget'],
    icon: Disc3,
    action: { type: 'widget', widgetId: 'music' },
  },
  {
    id: 'w_vitals',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Laptop Telemetry Vitals',
    description: 'Live circular gauges for CPU %, RAM %, Disk %, Battery & active window.',
    examples: ['Show laptop vitals', 'Open CPU monitor', 'Check battery & RAM'],
    icon: Activity,
    action: { type: 'widget', widgetId: 'vitals' },
  },
  {
    id: 'w_scratchpad',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Holographic Scratchpad',
    description: 'Persistent floating notes pad with 1-click Cloud Vault sync.',
    examples: ['Open scratchpad', 'Show sticky note', 'Open quick notes'],
    icon: NotebookPen,
    action: { type: 'widget', widgetId: 'scratchpad' },
  },
  {
    id: 'w_converter',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'STEM Unit & Base Converter',
    description: 'Instant Length, Mass, Temp, Speed, Data & DEC/BIN/HEX/OCT converter.',
    examples: ['Open unit converter', 'Open hex converter', 'Launch converter widget'],
    icon: Repeat,
    action: { type: 'widget', widgetId: 'converter' },
  },
  {
    id: 'w_periodic',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: '118-Element Periodic Table',
    description: 'Searchable IUPAC periodic table with mass, valency & electron configuration.',
    examples: ['Open periodic table', 'Show chemistry elements'],
    icon: Atom,
    action: { type: 'widget', widgetId: 'periodic_table' },
  },
  {
    id: 'w_grapher',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: '2D Math Function Grapher',
    description: 'Interactive multi-curve plotter with pan, zoom & voice equation injection.',
    examples: ['Graph x^2 - 4', 'Plot sin(x)', 'Open math grapher'],
    icon: LineChart,
    action: { type: 'widget', widgetId: 'grapher', widgetPayload: { equation: 'x^2 - 4' } },
  },
  {
    id: 'w_whiteboard',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Apple Pencil Holo Whiteboard',
    description: 'Neon sketch canvas supporting mouse/touch/Pencil + Ask J.A.R.V.I.S. Vision solve.',
    examples: ['Open whiteboard', 'Show drawing board', 'Launch sketchpad'],
    icon: PenTool,
    action: { type: 'widget', widgetId: 'whiteboard' },
  },
  {
    id: 'w_clock',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'IST Clock & Countdown Radar',
    description: 'Live India Standard Time clock, day progress bar & nearest exam countdown.',
    examples: ['Open clock widget', 'Show countdown radar widget'],
    icon: Clock,
    action: { type: 'widget', widgetId: 'clock' },
  },

  // SPOTIFY & MEDIA
  {
    id: 'sp_playlist',
    category: 'spotify',
    categoryLabel: 'Spotify',
    title: 'Play My Playlist',
    description: 'Launches Spotify on Windows 11 and autoplays Pending Work Completion @261213.8.',
    examples: ['Play my playlist', 'Start Pending Work Completion playlist', 'Put on my study music'],
    icon: Flame,
    action: { type: 'command', command: 'owner Aarav, play my playlist on Spotify' },
  },
  {
    id: 'sp_song',
    category: 'spotify',
    categoryLabel: 'Spotify',
    title: 'Play Any Song on Spotify',
    description: 'Searches Spotify Desktop automatically and begins playback hands-free.',
    examples: ['Play Believer on Spotify', 'Play Interstellar soundtrack', 'Search and play Night Changes'],
    icon: Disc3,
    action: { type: 'command', command: 'owner Aarav, play Interstellar soundtrack on Spotify' },
  },
  {
    id: 'sp_controls',
    category: 'spotify',
    categoryLabel: 'Media',
    title: 'Instant Media & Volume Controls',
    description: 'Zero-latency pause, resume, skip, previous track, shuffle, repeat & volume.',
    examples: ['Pause music', 'Next song', 'Volume up'],
    icon: Radio,
    action: { type: 'command', command: 'owner Aarav, resume Spotify playback' },
  },

  // STUDY, MATH & EXAM HACKS
  {
    id: 'st_math',
    category: 'study',
    categoryLabel: 'Persona',
    title: 'Math Olympiad Coach (Emerald Core)',
    description: 'Morphs sphere to Neon Emerald and renders rigorous KaTeX step-by-step proofs.',
    examples: ['Math mode', 'Solve this Olympiad inequality', 'Derive Euler totient'],
    icon: GraduationCap,
    action: { type: 'persona', persona: 'math' },
  },
  {
    id: 'st_exam',
    category: 'study',
    categoryLabel: 'Persona',
    title: 'Exam Hack Engine',
    description: 'High-speed revision cheat sheets, mnemonics, shortcuts & answer verification.',
    examples: ['Exam hack mode', '5-minute Science cheat sheet', 'Quick History revision table'],
    icon: Zap,
    action: { type: 'persona', persona: 'exam_hack' },
  },
  {
    id: 'st_focus',
    category: 'study',
    categoryLabel: 'Persona',
    title: 'Deep Focus Protocol (Crimson Core)',
    description: 'Minimizes distractions, morphs sphere to Tactical Crimson & enforces sprint flow.',
    examples: ['Deep focus mode', 'Activate focus protocol', 'Minimize distractions and study'],
    icon: Target,
    action: { type: 'persona', persona: 'focus' },
  },
  {
    id: 'st_arch',
    category: 'study',
    categoryLabel: 'Persona',
    title: 'AI Architect Mode (Arc Cyan)',
    description: 'System design, clean TypeScript/Python architecture & engineering debugging.',
    examples: ['Architect mode', 'Review my FastAPI design', 'Blue sphere'],
    icon: Code2,
    action: { type: 'persona', persona: 'architect' },
  },
  {
    id: 'st_exec',
    category: 'study',
    categoryLabel: 'Persona',
    title: 'Executive Briefing Mode',
    description: 'Daily overview of emails, Google Calendar schedule & priority Cloud Vault tasks.',
    examples: ['Give me an executive briefing', 'Executive mode', 'Brief my day'],
    icon: Briefcase,
    action: {
      type: 'command',
      command: 'owner Aarav, give me an executive briefing of my day, calendar, emails, and active tasks',
    },
  },

  // LAPTOP, PW & BROWSER OPS
  {
    id: 'lp_pw',
    category: 'laptop',
    categoryLabel: 'Physics Wallah',
    title: 'Physics Wallah (PW) Smart Control',
    description: 'Opens PW Study Portal, Batches, DPP, Test Series & searches lectures.',
    examples: ['Open Physics Wallah', 'Open PW Math lecture', 'Launch PW DPP batches'],
    icon: BookOpen,
    action: { type: 'command', command: 'owner Aarav, open Physics Wallah study portal on my laptop' },
  },
  {
    id: 'lp_yt',
    category: 'laptop',
    categoryLabel: 'YouTube',
    title: 'YouTube Real First-Video Autoplay',
    description: 'Fetches the exact top YouTube match and auto-plays it immediately in Chrome.',
    examples: ['Play Rotational Motion lecture on YouTube', 'Autoplay 3Blue1Brown Calculus'],
    icon: Video,
    action: { type: 'command', command: 'owner Aarav, play 3Blue1Brown essence of calculus on YouTube' },
  },
  {
    id: 'lp_win',
    category: 'laptop',
    categoryLabel: 'Win32',
    title: 'Desktop Window Snapping & Manager',
    description: 'Focus, snap left/right half-screen, maximize, minimize, type text & run hotkeys.',
    examples: ['Snap VS Code left', 'Maximize Chrome', 'List open windows'],
    icon: AppWindow,
    action: { type: 'command', command: 'owner Aarav, list open windows on my laptop' },
  },
  {
    id: 'lp_routines',
    category: 'laptop',
    categoryLabel: 'Automation',
    title: '1-Click Workspace Routines',
    description: 'Instant Study Mode (PW + NotebookLM), Coding Mode (VS Code + Terminal + GitHub), Exam Sprint.',
    examples: ['Activate study mode', 'Launch coding mode', 'Start exam sprint mode'],
    icon: Cpu,
    action: { type: 'command', command: 'owner Aarav, activate study mode on my laptop' },
  },

  // VISION CORTEX & VOICE
  {
    id: 'vi_wake',
    category: 'vision',
    categoryLabel: 'Voice Pipeline',
    title: "Self-Healing 'Jarvis' Wake Word",
    description: 'Hands-free fuzzy phonetic detection with watchdog auto-recovery & TTS handoff.',
    examples: ['Jarvis open calculator', 'Hey Jarvis play my playlist', 'Jarvis... what time is it?'],
    icon: Ear,
    action: { type: 'toggle_wake' },
  },
  {
    id: 'vi_cam',
    category: 'vision',
    categoryLabel: 'Vision Cortex',
    title: 'Camera Vision Problem Solver',
    description: 'Snaps via Vision Studio (8010), Laptop webcam, or iPad/Android camera & solves live.',
    examples: ['Look at my camera', 'Solve this math sheet on camera', 'Inspect what I am holding'],
    icon: Camera,
    action: { type: 'camera_vision' },
  },
  {
    id: 'vi_screen',
    category: 'vision',
    categoryLabel: 'Vision Cortex',
    title: 'Screen Scan & Explain',
    description: 'Captures your active Windows display or shared tab and analyzes errors or problems.',
    examples: ['Scan my screen', 'Look at my screen and explain', 'Debug what is on screen'],
    icon: Monitor,
    action: { type: 'scan_screen' },
  },
  {
    id: 'vi_upload',
    category: 'vision',
    categoryLabel: 'Vision Cortex',
    title: 'Upload Homework / Image',
    description: 'Compresses any photo or PDF screenshot and routes to Gemini/n8n Vision Cortex.',
    examples: ['Upload homework photo', 'Analyze screenshot'],
    icon: ImagePlus,
    action: { type: 'upload_photo' },
  },
  {
    id: 'vi_zen',
    category: 'vision',
    categoryLabel: 'HUD Control',
    title: 'Zen Mode / Clear All Widgets',
    description: 'Retracts every open widget cleanly so the 3D Holographic Sphere fills the screen.',
    examples: ['Close all widgets', 'Zen mode', 'Clear screen'],
    icon: EyeOff,
    action: { type: 'close_widgets' },
  },

  // CLOUD VAULT & 42+ APPS
  {
    id: 'cl_pdf',
    category: 'cloud',
    categoryLabel: 'Cloud Studio',
    title: 'Designed PDF & Study Sheet Generator',
    description: 'Generates clean formatted study guides, formulas & briefings as downloadable PDFs.',
    examples: ['Create a Quadratic Equations PDF', 'Export summary as PDF'],
    icon: FileText,
    action: {
      type: 'command',
      command: 'owner Aarav, generate a clean designed PDF study sheet on Quadratic Equations',
    },
  },
  {
    id: 'cl_vault',
    category: 'cloud',
    categoryLabel: 'Cloud Vault',
    title: 'Cloud Notes, Radar & Guardian Audit',
    description: 'Synced cross-device task vault, exam countdown radar & Guardian security audit log.',
    examples: ['Open vault', 'Save a reminder to finish DPP', 'Show my tasks'],
    icon: Cloud,
    action: { type: 'open_drawer' },
  },
  {
    id: 'cl_mcp',
    category: 'cloud',
    categoryLabel: '42+ Apps',
    title: 'Gmail, Calendar, Drive & MCP Tools',
    description: 'Secure owner-gated access to inbox triage, calendar events, 5TB Drive & web research.',
    examples: ['Check my latest emails', 'What is on my calendar today?', 'Search Drive for Physics notes'],
    icon: Sparkles,
    action: {
      type: 'command',
      command: 'owner Aarav, check my upcoming calendar events and priority emails',
    },
  },
];

const CATEGORY_TABS: Array<{ id: FeatureCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mark4', label: '⚡ Iron Man Mark IV Lab (NEW)' },
  { id: 'widgets', label: '🧩 Widgets (15)' },
  { id: 'spotify', label: '🎵 Spotify & Media' },
  { id: 'study', label: '📚 Study & Exam Hacks' },
  { id: 'laptop', label: '💻 Laptop, PW & Browser' },
  { id: 'vision', label: '👁️ Vision & Voice' },
  { id: 'cloud', label: '☁️ Vault & 42+ Apps' },
];

interface FeaturesModalProps {
  open: boolean;
  onClose: () => void;
  onExecuteFeature: (action: FeatureAction) => void;
}

export function FeaturesModal({
  open,
  onClose,
  onExecuteFeature,
}: FeaturesModalProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FeatureCategory>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FEATURE_CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.examples.some((ex) => ex.toLowerCase().includes(q))
      );
    });
  }, [search, category]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="J.A.R.V.I.S. Mark III Features Matrix"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-warm features-modal-box">
        {/* Header */}
        <div className="features-modal-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={17} style={{ color: 'var(--accent)' }} />
              <h2 className="modal-title" style={{ fontSize: 16 }}>
                J.A.R.V.I.S. MARK IV — STARK LAB & NEURAL MATRIX
              </h2>
            </div>
            <p className="modal-sub" style={{ marginTop: 3 }}>
              Speak naturally—you don&apos;t need exact words. Say anything close to the phrases
              below, or tap <b>Activate</b>.
            </p>
          </div>
          <button
            type="button"
            className="btn-pill btn-icon"
            onClick={onClose}
            aria-label="Close Features Matrix"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search + Category Filter Bar */}
        <div className="features-controls">
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--muted)',
              }}
            />
            <input
              className="field"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search capabilities (e.g. spotify, exam, calculator, webcam, pw, pdf)..."
              style={{ paddingLeft: 32 }}
            />
          </div>

          <div className="features-tabs">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn-pill${category === tab.id ? ' on' : ''}`}
                style={{ fontSize: 11, padding: '5px 11px' }}
                onClick={() => setCategory(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Rich Cards Grid */}
        <div className="features-grid">
          {filtered.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.id} className="feature-card">
                <div className="feature-card-top">
                  <div className="feature-icon-box">
                    <Icon size={17} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="feature-title">{item.title}</div>
                    <span className="badge" style={{ fontSize: 9 }}>
                      {item.categoryLabel}
                    </span>
                  </div>
                </div>

                <p className="feature-desc">{item.description}</p>

                <div className="feature-examples-label">Say closely like:</div>
                <div className="feature-examples">
                  {item.examples.map((ex) => (
                    <span key={ex} className="feature-speech-chip">
                      &ldquo;{ex}&rdquo;
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn-pill on"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 'auto', fontSize: 11.5 }}
                  onClick={() => {
                    onClose();
                    onExecuteFeature(item.action);
                  }}
                >
                  <Play size={12} /> Activate
                </button>
              </article>
            );
          })}
          {filtered.length === 0 && (
            <div className="card" style={{ gridColumn: '1 / -1', textAlign: 'center', color: 'var(--muted)' }}>
              No matching capabilities for &ldquo;{search}&rdquo;. Try another keyword or switch category to All.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
