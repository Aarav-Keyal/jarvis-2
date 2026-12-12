import type {
  ForgePresetId,
  HoloModelId,
  HoloShaderMode,
  LocalActionPayload,
  Mark4UiAction,
  PersonaMode,
  ThemeId,
  UiMode,
  WidgetId,
} from '../types/jarvis';

export interface LocalFastPathResult {
  handled: boolean;
  uiModeSwitch?: UiMode;
  openWidget?: { id: WidgetId; payload?: Record<string, unknown> };
  mark4Action?: { action: Mark4UiAction; payload?: Record<string, unknown> };
  closeAllWidgets?: boolean;
  openFeaturesModal?: boolean;
  captureDualStereoPrompt?: string;
  startTimer?: { seconds: number; label: string };
  persona?: PersonaMode;
  theme?: ThemeId;
  localAction?: LocalActionPayload;
  reply?: string;
}

const WIDGET_VERB = /\b(open|show|launch|start|pull up|bring up|display|activate|enable)\b/i;

function cleanMathExpr(raw: string): string {
  return raw
    .replace(/\b(plus|add)\b/gi, '+')
    .replace(/\b(minus|subtract)\b/gi, '-')
    .replace(/\b(times|multiplied by|into|x)\b/gi, '*')
    .replace(/\b(divided by|over|by)\b/gi, '/')
    .replace(/\b(power|to the power of)\b/gi, '^')
    .replace(/[^0-9+\-*/().^%\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Instant zero-latency local fast-path router for HUD widgets, focus timers,
 * persona/theme switching, and quick media/volume hardware controls.
 * Everything else (Spotify playlist/song search, PW chapters, YouTube, AI chat,
 * Vision, Vault, Emails) flows cleanly to n8n Cloud /jarvis-app.
 */
export function matchLocalFastPath(
  rawText: string,
  laptopOnline: boolean
): LocalFastPathResult {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  if (!text) return { handled: false };

  // 1. UI Mode & J.A.R.V.I.S. LIVE Continuous Voice Triggers
  if (/^(?:go\s+live|start\s+live(?:\s+mode)?|live\s+mode|continuous\s+conversation|talk\s+live)$/i.test(lower)) {
    return {
      handled: true,
      mark4Action: { action: 'start_live_mode' },
      reply: 'J.A.R.V.I.S. Live active. Go ahead, Sir.',
    };
  }
  if (/^(?:stop\s+live(?:\s+mode)?|end\s+live(?:\s+mode)?|exit\s+live(?:\s+mode)?|go\s+to\s+standby|sleep\s+jarvis|that(?:'s|\s+is)\s+all(?:\s+for\s+now)?)$/i.test(lower)) {
    return {
      handled: true,
      mark4Action: { action: 'stop_live_mode' },
      reply: 'Standing by, Sir.',
    };
  }

  if (/^(?:switch to |go to |open )?(?:text(?:ing)?|chat) mode$/i.test(lower)) {
    return { handled: true, uiModeSwitch: 'texting', reply: 'Switched to Texting mode, Sir.' };
  }
  if (/^(?:switch to |go to |open )?(?:speak(?:ing)?|voice) mode$/i.test(lower)) {
    return {
      handled: true,
      uiModeSwitch: 'speaking',
      reply: 'Switched back to full-screen Speaking mode, Sir.',
    };
  }

  // 2. Close All Widgets / Zen Mode
  if (
    /\b(close all widgets|clear screen|hide all widgets|zen mode|clean screen|clear widgets)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      closeAllWidgets: true,
      reply: 'All holographic widgets retracted. Zen viewport active, Sir.',
    };
  }

  // 2.4 Dual-Camera Stereo Vision & Mode Commands
  if (
    /\b(?:analyze|inspect|look|describe|see|scan|check|capture|snap)\b.*?\b(?:both\s+cameras?|dual\s*cam(?:era)?|stereo|front\s+and\s+side)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      captureDualStereoPrompt: text,
      reply: 'Snapping synchronized Front + Side Logitech stereo vision, Sir.',
    };
  }
  if (
    /\b(?:use|switch\s+to|enable)\s+(?:both\s+cameras?|dual\s*(?:camera|stereo)(?:\s+mode)?)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark4Action: { action: 'set_camera_mode', payload: { mode: 'both' } },
      reply: 'Dual-camera stereo vision engaged (Front + Side Logitech), Sir.',
    };
  }
  if (
    /\b(?:use|switch\s+to|enable)\s+(?:the\s+)?(?:logitech|side|external)\s*cam(?:era)?(?:\s+mode)?\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark4Action: { action: 'set_camera_mode', payload: { mode: 'side' } },
      reply: 'Switched optics to Side Logitech camera, Sir.',
    };
  }
  if (
    /\b(?:use|switch\s+to|enable)\s+(?:the\s+)?(?:front|integrated|built-in)\s*cam(?:era)?(?:\s+mode)?\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark4Action: { action: 'set_camera_mode', payload: { mode: 'front' } },
      reply: 'Switched optics to built-in Front camera, Sir.',
    };
  }
  if (/\bswap\s+(?:front\s+and\s+side\s+)?cameras?\b/i.test(lower)) {
    return {
      handled: true,
      mark4Action: { action: 'swap_cameras' },
      reply: 'Swapped Front and Side camera channels, Sir.',
    };
  }

  // 2.5 Iron Man Mark IV Stark Lab Fast-Path Commands
  if (
    /\b(?:turn off|stop|disable|exit)\s+(?:hand\s*tracking|gestures?|air\s*draw)\b/i.test(lower)
  ) {
    return {
      handled: true,
      mark4Action: { action: 'toggle_hand_tracking', payload: { enabled: false } },
      reply: 'Hand tracking disengaged and optics camera released, Sir.',
    };
  }
  if (
    /\b(?:air\s*draw(?:\s+mode)?|draw\s+in\s+(?:the\s+)?air)\b/i.test(lower) &&
    !/\bsolve\b/i.test(lower)
  ) {
    return {
      handled: true,
      mark4Action: { action: 'toggle_hand_tracking', payload: { enabled: true, airDraw: true } },
      reply: 'Mid-Air Holographic Air-Draw mode active. Point with your index finger, Sir.',
    };
  }
  if (
    /\b(?:(?:stealth\s+)?hand\s*tracking|stealth\s+hands?|gesture\s*mode|control\s+with\s+(?:my\s+)?hands|stealth\s+hand\s+rotation)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark4Action: { action: 'toggle_hand_tracking', payload: { enabled: true } },
      reply: 'Stealth dual-camera hand rotation active (zero overlay on screen), Sir.',
    };
  }

  // Hologram Explode / Reassemble / Slice / Shader controls
  if (/\b(?:explode|pull apart|separate parts)\b.*?\b(?:hologram|model|assembly|reactor|turbine|helmet|parts)?\b/i.test(lower) && /\b(?:hologram|explode|pull apart|separate parts)\b/i.test(lower)) {
    return {
      handled: true,
      mark4Action: { action: 'explode_hologram', payload: { explode: 1.0 } },
      reply: 'Expanding 3D holographic assembly layers, Sir.',
    };
  }
  if (/\b(?:reassemble|put back together|snap back|collapse\s+hologram)\b/i.test(lower)) {
    return {
      handled: true,
      mark4Action: { action: 'reassemble_hologram', payload: { explode: 0.0 } },
      reply: 'Reassembling 3D hologram structure, Sir.',
    };
  }
  if (/\b(?:slice\s+hologram|cross\s*section|laser\s+cut|cut\s+hologram)\b/i.test(lower)) {
    const turnOff = /\b(?:off|disable|stop)\b/i.test(lower);
    return {
      handled: true,
      mark4Action: { action: 'slice_hologram', payload: { enabled: !turnOff, height: 0 } },
      reply: turnOff ? 'Laser cross-section slicer disengaged, Sir.' : 'Engaging holographic laser cross-section slicer, Sir.',
    };
  }
  if (/\b(?:x-?ray|thermal|wireframe|hologram)\s+(?:mode|shader|view)\b/i.test(lower)) {
    const shader: HoloShaderMode = /x-?ray/i.test(lower)
      ? 'xray'
      : /thermal/i.test(lower)
        ? 'thermal'
        : /wireframe/i.test(lower)
          ? 'wireframe'
          : 'hologram';
    return {
      handled: true,
      mark4Action: { action: 'set_holo_shader', payload: { shader } },
      reply: `Switching 3D inspection optics to ${shader.toUpperCase()} shader, Sir.`,
    };
  }

  // Badassium 3D CAD Hologram Lab models
  if (
    /\b(?:hologram\s*lab|holo\s*lab|3d\s*lab|badassium(?:\s+lab)?|arc\s*reactor|repulsor\s*turbine|jet\s*turbine|stark\s*helmet|iron\s*man\s*helmet|planetary\s*gear|gearbox|3d\s*geometry|platonic\s*solids|solar\s*(?:orrery|system\s*model))\b/i.test(
      lower
    ) &&
    (WIDGET_VERB.test(lower) || /\b(holo\s*lab|hologram\s*lab|badassium|arc\s*reactor|turbine|gearbox|orrery)\b/i.test(lower))
  ) {
    let model: HoloModelId = 'arc_reactor';
    if (/turbine/i.test(lower)) model = 'repulsor_turbine';
    else if (/helmet/i.test(lower)) model = 'mark_helmet';
    else if (/gear/i.test(lower)) model = 'planetary_gear';
    else if (/geometry|platonic/i.test(lower)) model = 'geometry_solids';
    else if (/orrery|solar/i.test(lower)) model = 'solar_orrery';
    return {
      handled: true,
      openWidget: { id: 'holo_lab', payload: { model } },
      reply: 'Projecting Badassium 3D CAD Hologram Workbench, Sir.',
    };
  }

  // Hologram Forge Built-in Physics Presets (Custom prompts fall through to n8n AI!)
  if (
    /\b(?:hologram\s*forge|forge\s*studio)\b/i.test(lower) ||
    /\bsimulate\s+(?:a\s+)?(?:projectile|pendulum|double\s*pendulum|waves?|interference|orbits?|gravity)\b/i.test(lower)
  ) {
    let preset: ForgePresetId = 'projectile';
    if (/pendulum/i.test(lower)) preset = 'pendulum';
    else if (/wave|interference/i.test(lower)) preset = 'wave_interference';
    else if (/orbit|gravity/i.test(lower)) preset = 'gravity_orbits';
    return {
      handled: true,
      openWidget: { id: 'forge', payload: { preset } },
      reply: `Booting J.A.R.V.I.S. Hologram Forge (${preset.replace('_', ' ')}), Sir.`,
    };
  }

  // Iron Man 1 Full-Screen Pre-Flight Diagnostics Sweep
  if (
    /\b(?:run\s+(?:system\s+)?diagnostics|pre-?flight\s*(?:check|sweep|diagnostics)|system\s+scan|check\s+power\s+levels|diagnostics\s+sweep)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark4Action: { action: 'start_diagnostics_sweep' },
      reply: 'Initiating full-spectrum Mark IV pre-flight diagnostics sweep, Sir.',
    };
  }

  // Iron Man 2 Live AR Blueprint Telemetry
  if (
    /\b(?:render\s+telemetry|ar\s*(?:mode|scanner|blueprint|telemetry)|scan\s+desk)\b/i.test(lower)
  ) {
    return {
      handled: true,
      openWidget: { id: 'ar_telemetry' },
      reply: 'Activating Iron Man 2 AR Blueprint Telemetry optics, Sir.',
    };
  }

  // Iron Man 3 Mark 42 Helmet Visor HUD
  if (
    /\b(?:turn\s+off|disable|disengage|hide)\s+(?:mark\s*42|helmet\s*hud|visor(?:\s+mode|\s+hud)?)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark4Action: { action: 'toggle_visor_hud', payload: { enabled: false } },
      reply: 'Mark 42 helmet visor HUD retracted, Sir.',
    };
  }
  if (
    /\b(?:engage\s+mark\s*42|mark\s*42|helmet\s*hud|visor\s*(?:mode|hud))\b/i.test(lower)
  ) {
    return {
      handled: true,
      mark4Action: { action: 'toggle_visor_hud', payload: { enabled: true } },
      reply: 'Mark 42 Helmet Visor telemetry engaged, Sir.',
    };
  }

  // 3. Features Matrix Modal
  if (
    /\b(open features|show features|features matrix|what can you do|show commands|command list|command matrix|capabilities)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      openFeaturesModal: true,
      reply: 'Opening J.A.R.V.I.S. Mark III Neural Capabilities & Command Matrix, Sir.',
    };
  }

  // 4. Instant Timer Trigger: "set/start a 25 minute timer [for math]"
  const timerMatch = lower.match(
    /\b(?:set|start|run|begin)\s+(?:a\s+)?(\d+(?:\.\d+)?)\s*(min(?:ute)?s?|sec(?:ond)?s?|hr|hour?s?)\s*(?:focus\s*)?(?:timer|sprint)?(?:\s+(?:for|called|named)\s+(.+))?$/i
  );
  if (timerMatch) {
    const qty = Number(timerMatch[1]);
    const unit = (timerMatch[2] || 'm').toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('s') ? 1 : 60;
    const secs = Math.max(10, Math.min(10800, Math.round(qty * mult)));
    const label = (timerMatch[3] || 'FOCUS SPRINT').trim().toUpperCase();
    return {
      handled: true,
      startTimer: { seconds: secs, label },
      openWidget: { id: 'timer' },
      reply: `Started a ${qty} ${unit} ${label} timer, Sir.`,
    };
  }

  // 5. Instant Widget Triggers (12 Holographic Widgets)
  // Calculator: "open calculator [and calculate 45 * 89]"
  if (/\bcalculator\b/i.test(lower) && (WIDGET_VERB.test(lower) || lower === 'calculator')) {
    const afterCalc = text.replace(/^.*?\bcalculator\b(?:\s*(?:and\s*)?(?:calculate|compute|solve|eval(?:uate)?)?)?/i, '').trim();
    const expr = cleanMathExpr(afterCalc);
    return {
      handled: true,
      openWidget: { id: 'calculator', payload: expr ? { expression: expr } : undefined },
      reply: expr
        ? `Calculator holographic deck active for ${expr}, Sir.`
        : 'Calculator holographic deck online, Sir.',
    };
  }

  // Math Grapher: "open grapher" / "graph x^2 - 4" / "plot sin(x)"
  const graphMatch = text.match(/^(?:open\s+|show\s+)?(?:math\s+)?(?:graph(?:er)?|plot)\s+(.+)$/i);
  if (graphMatch && !/\bgraph\s+theory\b/i.test(lower)) {
    const eq = (graphMatch[1] || '').trim();
    return {
      handled: true,
      openWidget: { id: 'grapher', payload: eq ? { equation: eq } : undefined },
      reply: `Plotting ${eq || 'function'} on the 2D Math Grapher deck, Sir.`,
    };
  }
  if (/\b(?:math\s+)?grapher\b/i.test(lower) && (WIDGET_VERB.test(lower) || lower.includes('grapher'))) {
    return {
      handled: true,
      openWidget: { id: 'grapher' },
      reply: '2D Math Grapher widget active, Sir.',
    };
  }

  // Webcam Widget (note: "what am I holding" or "look at camera" goes to Vision Cortex AI!)
  if (
    (/\bwebcam\b|\bcamera\s+widget\b/i.test(lower) && WIDGET_VERB.test(lower)) ||
    /^(?:open|show)\s+(?:my\s+)?camera$/i.test(lower)
  ) {
    return {
      handled: true,
      openWidget: { id: 'webcam' },
      reply: 'Webcam holographic viewfinder active, Sir.',
    };
  }

  // Stopwatch
  if (/\bstopwatch\b/i.test(lower)) {
    return {
      handled: true,
      openWidget: { id: 'stopwatch' },
      reply: 'Precision Stopwatch deck active, Sir.',
    };
  }

  // Timer widget open without explicit duration
  if (/^(?:open|show)\s+(?:the\s+)?(?:focus\s+)?timer(?:\s+widget)?$/i.test(lower)) {
    return {
      handled: true,
      openWidget: { id: 'timer' },
      reply: 'Focus Sprint Timer widget open, Sir.',
    };
  }

  // Music Deck widget (distinct from "play my playlist" / "play <song>" which go to n8n -> Spotify!)
  if (
    /\b(?:music\s*(?:deck|widget|player)|media\s*deck|spotify\s*(?:widget|controller|deck))\b/i.test(
      lower
    ) &&
    !/\bplay\s+(?:my\s+playlist|song|track)\b/i.test(lower)
  ) {
    return {
      handled: true,
      openWidget: { id: 'music' },
      reply: 'Spotify & Media Deck widget open, Sir.',
    };
  }

  // Vitals widget
  if (
    /\b(?:vitals?\s*widget|(?:open|show)\s+(?:laptop\s+)?(?:vitals|cpu|ram|battery|system\s+monitor))\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      openWidget: { id: 'vitals' },
      reply: 'Laptop Telemetry Vitals widget active, Sir.',
    };
  }

  // Scratchpad / Sticky Note widget
  if (/\b(?:scratchpad|sticky\s*note|quick\s*notes?)\b/i.test(lower) && (WIDGET_VERB.test(lower) || lower.includes('scratchpad'))) {
    return {
      handled: true,
      openWidget: { id: 'scratchpad' },
      reply: 'Floating Scratchpad ready, Sir.',
    };
  }

  // Unit Converter widget
  if (/\b(?:unit\s+converter|converter\s+widget|hex\s+converter)\b/i.test(lower) || (/^(?:open|show)\s+converter$/i.test(lower))) {
    return {
      handled: true,
      openWidget: { id: 'converter' },
      reply: 'STEM Unit & Number-Base Converter open, Sir.',
    };
  }

  // Periodic Table widget
  if (/\bperiodic\s+table\b/i.test(lower) && (WIDGET_VERB.test(lower) || lower === 'periodic table')) {
    return {
      handled: true,
      openWidget: { id: 'periodic_table' },
      reply: 'Interactive 118-Element Periodic Table online, Sir.',
    };
  }

  // Whiteboard widget
  if (/\b(?:whiteboard|drawing\s*board|sketch\s*pad)\b/i.test(lower)) {
    return {
      handled: true,
      openWidget: { id: 'whiteboard' },
      reply: 'Holographic Whiteboard ready for Apple Pencil or mouse, Sir.',
    };
  }

  // Clock & Countdown Radar widget
  if (/^(?:open|show)\s+(?:the\s+)?(?:clock|radar|clock\s+widget|time\s+widget)$/i.test(lower)) {
    return {
      handled: true,
      openWidget: { id: 'clock' },
      reply: 'IST Holographic Clock & Countdown Radar active, Sir.',
    };
  }

  // 6. Instant Persona / Sphere Theme Triggers
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?exam\s*hack(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'exam_hack', reply: 'Exam Hack Engine active, Sir.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?math(?:\s+olympiad)?(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'math', reply: 'Math Olympiad Coach active, Sir.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?(?:ai\s+)?architect(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'architect', reply: 'AI Architect mode active, Sir.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?(?:deep\s+)?focus(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'focus', reply: 'Deep Focus Protocol active, Sir.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?executive(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'executive', reply: 'Executive Briefing mode active, Sir.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?auto(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'auto', reply: 'Adaptive Auto mode restored, Sir.' };
  }

  if (/\b(?:gold|orange)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'gold', reply: 'Core morphed to Molten Orange-Gold, Sir.' };
  }
  if (/\b(?:green|emerald)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'emerald', reply: 'Core morphed to Neon Emerald Matrix, Sir.' };
  }
  if (/\b(?:blue|cyan)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'cyan', reply: 'Core morphed to Arc Cyan, Sir.' };
  }
  if (/\b(?:purple|violet)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'violet', reply: 'Core morphed to Plasma Violet, Sir.' };
  }
  if (/\b(?:red|crimson)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'crimson', reply: 'Core morphed to Tactical Crimson, Sir.' };
  }

  // 7. Instant Media & Volume Hardware Fast-Path (when Windows Laptop Agent is online)
  if (laptopOnline) {
    if (/^(?:pause|stop)\s+(?:the\s+)?(?:music|spotify|song|playback)$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_spotify_control', parameters: { action: 'pause' } },
      };
    }
    if (/^(?:resume|unpause|continue)\s+(?:the\s+)?(?:music|spotify|song|playback)$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_spotify_control', parameters: { action: 'play' } },
      };
    }
    if (/^(?:next\s+(?:song|track)|skip\s+(?:song|track|this))$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_spotify_control', parameters: { action: 'next' } },
      };
    }
    if (/^(?:prev(?:ious)?\s+(?:song|track)|last\s+track|go\s+back\s+a\s+song)$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_spotify_control', parameters: { action: 'previous' } },
      };
    }
    if (/^(?:volume\s+up|turn\s+(?:up\s+)?(?:the\s+)?volume(?:\s+up)?|louder)$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_system_control', parameters: { action: 'volume_up' } },
      };
    }
    if (/^(?:volume\s+down|turn\s+(?:down\s+)?(?:the\s+)?volume(?:\s+down)?|quieter|lower\s+volume)$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_system_control', parameters: { action: 'volume_down' } },
      };
    }
    if (/^(?:mute|mute\s+(?:laptop|audio|sound|volume))$/i.test(lower)) {
      return {
        handled: true,
        localAction: { tool_name: 'laptop_system_control', parameters: { action: 'mute' } },
      };
    }
  }

  return { handled: false };
}
