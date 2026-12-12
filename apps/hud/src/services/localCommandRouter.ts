import type {
  LocalActionPayload,
  PersonaMode,
  ThemeId,
  UiMode,
  WidgetId,
} from '../types/jarvis';

export interface LocalFastPathResult {
  handled: boolean;
  uiModeSwitch?: UiMode;
  openWidget?: { id: WidgetId; payload?: Record<string, unknown> };
  closeAllWidgets?: boolean;
  openFeaturesModal?: boolean;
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

  // 1. UI Mode Switches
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
