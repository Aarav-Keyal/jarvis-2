import { useMemo, useState } from 'react';
import {
  AppWindow,
  BookOpen,
  Brain,
  Calculator,
  Camera,
  Cloud,
  Code2,
  Disc3,
  Ear,
  EyeOff,
  FileText,
  Flame,
  GraduationCap,
  ImagePlus,
  LineChart,
  Mic,
  Monitor,
  NotebookPen,
  Play,
  Radio,
  Search,
  Shield,
  Sparkles,
  Target,
  Timer,
  Video,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { PersonaMode, ThemeId, WidgetId } from '../types/jarvis';

export type FeatureCategory =
  | 'all'
  | 'study'
  | 'fast'
  | 'widgets'
  | 'voice';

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
    | 'close_widgets'
    | 'open_drawer'
    | 'open_guardian';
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
  // 1. EXAM & STUDY SUPERPOWERS
  {
    id: 'st_exam_yt',
    category: 'study',
    categoryLabel: 'Exam Engine (<1s)',
    title: '1-Second Exam YouTube / PW Launcher',
    description:
      'Auto-detects your nearest Class 8 PT-II exam (Dec 22 Social Science first) and plays the exact PW / one-shot chapter lecture immediately.',
    examples: [
      'Open YouTube for my exam',
      'Play PW Class 8 exam chapter',
      'Play Science exam chapter',
    ],
    icon: Video,
    action: { type: 'command', command: 'open youtube for my exam' },
  },
  {
    id: 'st_recall',
    category: 'study',
    categoryLabel: 'Active Recall',
    title: 'Voice Active-Recall Viva Quiz',
    description:
      'Best-friend rapid-fire oral quizzing on Colonial Era in India, World Geography, Science, or Math with live hints and score tracking.',
    examples: [
      'Quiz me on Colonial Era in India',
      'Ask 5 rapid-fire Science viva questions',
      'What is coming in my next exam',
    ],
    icon: Brain,
    action: {
      type: 'command',
      command: 'owner Aarav, run a fun 3-question voice active-recall quiz on The Colonial Era in India one question at a time',
    },
  },
  {
    id: 'st_feynman',
    category: 'study',
    categoryLabel: 'Feynman Mode',
    title: 'Feynman Teach-Back Checker',
    description:
      'Explain a topic back to J.A.R.V.I.S. in your own words — he catches missing key points and tightens your exam answers.',
    examples: [
      'Check my explanation of atmospheric pressure',
      'Let me teach back Colonial Era',
    ],
    icon: Sparkles,
    action: {
      type: 'command',
      command: 'owner Aarav, start a Feynman teach-back session for my upcoming Social Science chapters',
    },
  },
  {
    id: 'st_cheatsheet',
    category: 'study',
    categoryLabel: 'Exam Hack',
    title: '5-Min Audio Cheat Sheets & Mistake Bank',
    description:
      'Ultra-dense high-yield revision summaries, mnemonics, dates & spaced-repetition weak-spot drills.',
    examples: [
      'Exam hack mode',
      '5-minute History cheat sheet',
      'Drill my weak topics',
    ],
    icon: Zap,
    action: { type: 'persona', persona: 'exam_hack' },
  },
  {
    id: 'st_sprint',
    category: 'study',
    categoryLabel: 'Pomodoro + YT',
    title: '25-Min Study Sprint Launcher',
    description:
      'Starts a floating 25-minute Focus Sprint Timer AND opens your upcoming exam chapter lecture on YouTube in one command.',
    examples: ['Start study sprint', 'Start exam sprint', 'Start Social Science sprint'],
    icon: Timer,
    action: { type: 'command', command: 'start study sprint' },
  },
  {
    id: 'st_math',
    category: 'study',
    categoryLabel: 'Emerald Core',
    title: 'Math Olympiad & Step-by-Step Coach',
    description:
      'Morphs core to Neon Emerald with rigorous KaTeX proofs for Variation, Percentage, Mensuration & Olympiad problems.',
    examples: ['Math mode', 'Solve this equation step by step', 'Graph x^2 - 4'],
    icon: GraduationCap,
    action: { type: 'persona', persona: 'math' },
  },
  {
    id: 'st_arch',
    category: 'study',
    categoryLabel: 'Cyan Core',
    title: 'AI Architect & Deep Focus Modes',
    description:
      'Clean TypeScript/Python system design (Arc Cyan) or zero-distraction Deep Focus protocol (Tactical Crimson).',
    examples: ['Architect mode', 'Deep focus mode', 'Auto mode'],
    icon: Code2,
    action: { type: 'persona', persona: 'architect' },
  },
  {
    id: 'st_guardian',
    category: 'study',
    categoryLabel: 'Focus Guardian',
    title: '🛡️ Focus Guardian & Android Master Kill-Switch',
    description:
      'Always-on YouTube/Shorts blocker (allows PW & study lectures), 3-day 120m+ merit reward expander, mentor advice & Android APK remote lock.',
    examples: ['Guardian status', 'What should I do?', 'I finished Social Science'],
    icon: Shield,
    action: { type: 'open_guardian' },
  },

  // 2. INSTANT LAPTOP & SPOTIFY TRIGGERS
  {
    id: 'fs_spotify',
    category: 'fast',
    categoryLabel: 'Spotify (<30ms)',
    title: 'Spotify App, Playlist & Any Song',
    description:
      'Opens Spotify Desktop directly, launches your Pending Work Completion playlist, or searches & plays any song.',
    examples: ['Open Spotify', 'Play my playlist', 'Play Believer on Spotify'],
    icon: Flame,
    action: { type: 'command', command: 'play my playlist' },
  },
  {
    id: 'fs_pw',
    category: 'fast',
    categoryLabel: 'Physics Wallah',
    title: 'Physics Wallah (PW) Portal & Lectures',
    description:
      'Instant shortcuts for PW Study Portal, Batches, DPP, Test Series, Library & chapter searches.',
    examples: ['Open PW', 'Open PW batches', 'Play PW Class 8 Percentage'],
    icon: BookOpen,
    action: { type: 'command', command: 'open pw' },
  },
  {
    id: 'fs_yt_web',
    category: 'fast',
    categoryLabel: 'YouTube & Web',
    title: 'YouTube Direct Autoplay & Search',
    description:
      'Resolves the exact top video and auto-plays it straight in Chrome — plus Google, WolframAlpha & Wikipedia shortcuts.',
    examples: ['Play 3Blue1Brown Calculus on YouTube', 'Google solar storms', 'Wolfram x^2 - 5x + 6'],
    icon: Radio,
    action: { type: 'command', command: 'open youtube' },
  },
  {
    id: 'fs_media_pc',
    category: 'fast',
    categoryLabel: 'Windows 11 OS',
    title: 'Volume, Media Transport & 30+ Apps',
    description:
      'Instant pause, next/prev track, volume, brightness, tabs, window snapping, VS Code, Chrome, Windows Calculator & more.',
    examples: ['Pause', 'Next song', 'Volume up', 'Open VS Code', 'Open Windows Calculator'],
    icon: AppWindow,
    action: { type: 'command', command: 'volume up' },
  },

  // 3. 6 ESSENTIAL WIDGETS
  {
    id: 'w_timer',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Focus Sprint Timer',
    description: 'Circular progress Pomodoro & custom sprint countdown with completion chime.',
    examples: ['Start a 25 minute timer', 'Set 45m math sprint', 'Open timer'],
    icon: Timer,
    action: { type: 'widget', widgetId: 'timer' },
  },
  {
    id: 'w_calc',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Scientific Calculator',
    description: 'Floating trig, log, root & exponent calculator with clickable expression tape.',
    examples: ['Open calculator', 'Calculator 45 * 89', 'Calculate 15% of 4800'],
    icon: Calculator,
    action: { type: 'widget', widgetId: 'calculator' },
  },
  {
    id: 'w_grapher',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: '2D Math Grapher',
    description: 'Interactive multi-curve function plotter with pan, zoom & voice equation injection.',
    examples: ['Graph x^2 - 4', 'Plot sin(x)', 'Open math grapher'],
    icon: LineChart,
    action: { type: 'widget', widgetId: 'grapher', widgetPayload: { equation: 'x^2 - 4' } },
  },
  {
    id: 'w_music',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Spotify Music Deck',
    description: 'Live Now-Playing song readout, transport controls, search & 1-tap playlist.',
    examples: ['Open music deck', 'Show Spotify controller'],
    icon: Disc3,
    action: { type: 'widget', widgetId: 'music' },
  },
  {
    id: 'w_scratchpad',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Study Scratchpad',
    description: 'Quick persistent formula/revision notepad with 1-click Cloud Vault backup.',
    examples: ['Open scratchpad', 'Show sticky note', 'Open quick notes'],
    icon: NotebookPen,
    action: { type: 'widget', widgetId: 'scratchpad' },
  },
  {
    id: 'w_webcam',
    category: 'widgets',
    categoryLabel: 'Widget',
    title: 'Single-Cam Optics Viewfinder',
    description: 'Logitech-first live camera snap for notebook math doubts with LED-off close.',
    examples: ['Open webcam widget', 'Open my camera'],
    icon: Camera,
    action: { type: 'widget', widgetId: 'webcam' },
  },

  // 4. BEST-FRIEND VOICE LOOP & CLOUD APPS
  {
    id: 'vc_loop',
    category: 'voice',
    categoryLabel: 'Voice Pipeline',
    title: 'Simple "Jarvis" → "End" Voice Loop',
    description:
      'Say "Jarvis" once to talk continuously turn-after-turn with zero button taps. Say "End" anytime (or press Esc) to go silent.',
    examples: ['Jarvis', 'Jarvis open Spotify', 'End'],
    icon: Ear,
    action: { type: 'toggle_wake' },
  },
  {
    id: 'vc_vision',
    category: 'voice',
    categoryLabel: 'Vision Cortex',
    title: 'Homework Camera Snap & Screen Scan',
    description:
      'Captures Logitech camera or Windows screen and solves textbook/notebook doubts cleanly.',
    examples: ['Look at my camera', 'Scan my screen', 'Upload homework photo'],
    icon: Monitor,
    action: { type: 'camera_vision' },
  },
  {
    id: 'vc_upload',
    category: 'voice',
    categoryLabel: 'Vision Cortex',
    title: 'Upload Worksheet / Screenshot',
    description: 'Compresses any photo or worksheet screenshot for step-by-step explanations.',
    examples: ['Upload homework photo', 'Analyze this worksheet'],
    icon: ImagePlus,
    action: { type: 'upload_photo' },
  },
  {
    id: 'vc_pdf',
    category: 'voice',
    categoryLabel: 'Cloud Studio',
    title: 'Designed PDF Notes & Study Sheets',
    description: 'Generates clean formatted revision PDFs and formula sheets from Cloud Brain.',
    examples: ['Create a Colonial Era revision PDF', 'Export summary as PDF'],
    icon: FileText,
    action: {
      type: 'command',
      command: 'owner Aarav, generate a clean designed PDF revision sheet on Colonial Era in India',
    },
  },
  {
    id: 'vc_cloud',
    category: 'voice',
    categoryLabel: 'Vault & MCP',
    title: 'Cloud Vault, Gmail, Calendar & Drive',
    description: 'Notes Vault, exam countdown radar, Gmail triage, Calendar & Google Drive search.',
    examples: ['Open vault', 'Check my latest emails', 'What is on my calendar today?'],
    icon: Cloud,
    action: { type: 'open_drawer' },
  },
  {
    id: 'vc_zen',
    category: 'voice',
    categoryLabel: 'HUD Control',
    title: 'Zen Clear Screen',
    description: 'Retracts all open widgets immediately so the 3D Holographic Core owns the screen.',
    examples: ['Close all widgets', 'Zen mode', 'Clear screen'],
    icon: EyeOff,
    action: { type: 'close_widgets' },
  },
  {
    id: 'vc_barge',
    category: 'voice',
    categoryLabel: 'Voice Control',
    title: 'Instant Barge-In & Fast Confirmations',
    description: 'Tap the 3D sphere or press Spacebar anytime to interrupt speech mid-sentence.',
    examples: ['Spacebar interrupts TTS', 'Tap sphere to speak'],
    icon: Volume2,
    action: { type: 'toggle_wake' },
  },
  {
    id: 'vc_target',
    category: 'voice',
    categoryLabel: 'Focus',
    title: 'Mistake Bank & Weak-Topic Drill',
    description: 'Tracks recurring exam errors and generates targeted revision prompts.',
    examples: ['Show my weak topics', 'Drill my mistake bank'],
    icon: Target,
    action: {
      type: 'command',
      command: 'owner Aarav, review my mistake bank and quiz me on weak spots',
    },
  },
  {
    id: 'vc_mic',
    category: 'voice',
    categoryLabel: 'Continuous',
    title: 'Auto-Resume Continuous Mic',
    description: 'Self-healing Chrome Speech watchdog re-arms seamlessly after every spoken answer.',
    examples: ['Hey Jarvis...', 'What about Geography?'],
    icon: Mic,
    action: { type: 'toggle_wake' },
  },
];

const CATEGORY_TABS: Array<{ id: FeatureCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'study', label: '📚 Exam & Study Superpowers' },
  { id: 'fast', label: '⚡ Instant Laptop & Spotify' },
  { id: 'widgets', label: '🧩 6 Essential Widgets' },
  { id: 'voice', label: '🎙️ Best-Friend Voice & Cloud' },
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
      aria-label="J.A.R.V.I.S. Mark V Features Matrix"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="liquid-glass-warm features-modal-box">
        <div className="features-modal-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={17} style={{ color: 'var(--accent)' }} />
              <h2 className="modal-title" style={{ fontSize: 16 }}>
                J.A.R.V.I.S. MARK V — STUDY CO-PILOT &amp; FAST TRIGGERS
              </h2>
            </div>
            <p className="modal-sub" style={{ marginTop: 3 }}>
              Speak naturally—say &ldquo;Jarvis&rdquo; once to start talking, and &ldquo;End&rdquo;
              when you&apos;re done. Or tap <b>Activate</b> on anything below.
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
              placeholder="Search (e.g. exam, youtube, spotify, pw, calculator, quiz)..."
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

                <div className="feature-examples-label">Try saying:</div>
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
