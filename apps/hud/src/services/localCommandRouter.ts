import type {
  LocalActionPayload,
  Mark5UiAction,
  PersonaMode,
  ThemeId,
  UiMode,
  WidgetId,
} from '../types/jarvis';

export interface LocalFastPathResult {
  handled: boolean;
  uiModeSwitch?: UiMode;
  openWidget?: { id: WidgetId; payload?: Record<string, unknown> };
  mark5Action?: { action: Mark5UiAction; payload?: Record<string, unknown> };
  closeAllWidgets?: boolean;
  openFeaturesModal?: boolean;
  openGuardianModal?: boolean;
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
 * Step 1 (< 5ms): Instant HUD-only fast-path for the 6 essential widgets,
 * timers, persona/theme switching, Zen Clear, and "End" voice shutdown.
 * Spotify, Physics Wallah, YouTube exam chapters & PC ops route to Python
 * /api/fast-command in Step 2; study doubts/quizzes go to n8n Cloud in Step 3.
 */
export function matchLocalFastPath(
  rawText: string,
  laptopOnline: boolean
): LocalFastPathResult {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  if (!text) return { handled: false };

  // 1. End Conversation / Standby Voice & Text Triggers
  if (
    /^(?:end(?:\s+(?:conversation|session|chat|voice))?|stop\s+(?:jarvis|listening|talking|live(?:\s+mode)?)|shut\s+up|go\s+to\s+(?:sleep|standby)|sleep(?:\s+jarvis)?|that(?:'s|\s+is)\s+all(?:\s+for\s+now)?|bye\s+jarvis|goodbye\s+jarvis|standby)$/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      mark5Action: { action: 'end_conversation' },
      reply: 'Catch you in a bit.',
    };
  }

  if (/^(?:switch to |go to |open )?(?:text(?:ing)?|chat) mode$/i.test(lower)) {
    return { handled: true, uiModeSwitch: 'texting', reply: 'Switched to Texting mode.' };
  }
  if (/^(?:switch to |go to |open )?(?:speak(?:ing)?|voice) mode$/i.test(lower)) {
    return {
      handled: true,
      uiModeSwitch: 'speaking',
      reply: 'Back in full-screen Speaking mode.',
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
      reply: 'Cleared all widgets.',
    };
  }

  // 3. Features Matrix & Focus Guardian Modal
  if (/^(?:open|show)\s+(?:the\s+)?(?:focus\s+)?guardian(?:\s+modal|\s+panel)?$/i.test(lower)) {
    return {
      handled: true,
      openGuardianModal: true,
      reply: 'Opening Focus Guardian telemetry.',
    };
  }
  if (
    /\b(open features|show features|features matrix|what can you do|show commands|command list|command matrix|capabilities)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      openFeaturesModal: true,
      reply: 'Opening J.A.R.V.I.S. capabilities & voice commands.',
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
    const label = (timerMatch[3] || 'STUDY SPRINT').trim().toUpperCase();
    return {
      handled: true,
      startTimer: { seconds: secs, label },
      openWidget: { id: 'timer' },
      reply: `Started a ${qty} ${unit} ${label} timer.`,
    };
  }

  // 5. Instant Triggers for the 6 Core Study & Utility Widgets
  // Calculator (leave "windows calculator" for Python fast-command!)
  if (
    /\bcalculator\b/i.test(lower) &&
    !/\b(?:windows|pc|desktop|system)\s+calculator\b/i.test(lower) &&
    (WIDGET_VERB.test(lower) || lower === 'calculator')
  ) {
    const afterCalc = text
      .replace(/^.*?\bcalculator\b(?:\s*(?:and\s*)?(?:calculate|compute|solve|eval(?:uate)?)?)?/i, '')
      .trim();
    const expr = cleanMathExpr(afterCalc);
    return {
      handled: true,
      openWidget: { id: 'calculator', payload: expr ? { expression: expr } : undefined },
      reply: expr ? `Calculator open for ${expr}.` : 'Calculator ready.',
    };
  }

  // 2D Math Grapher: "graph x^2 - 4" / "plot sin(x)" / "open grapher"
  const graphMatch = text.match(/^(?:open\s+|show\s+)?(?:math\s+)?(?:graph(?:er)?|plot)\s+(.+)$/i);
  if (graphMatch && !/\bgraph\s+theory\b/i.test(lower)) {
    const eq = (graphMatch[1] || '').trim();
    return {
      handled: true,
      openWidget: { id: 'grapher', payload: eq ? { equation: eq } : undefined },
      reply: `Plotting ${eq || 'function'} on the 2D Grapher.`,
    };
  }
  if (/\b(?:math\s+)?grapher\b/i.test(lower) && (WIDGET_VERB.test(lower) || lower.includes('grapher'))) {
    return {
      handled: true,
      openWidget: { id: 'grapher' },
      reply: '2D Math Grapher open.',
    };
  }

  // Single-Camera Webcam Widget (Logitech preferred)
  if (
    (/\bwebcam\b|\bcamera\s+widget\b/i.test(lower) && WIDGET_VERB.test(lower)) ||
    /^(?:open|show)\s+(?:my\s+)?camera$/i.test(lower)
  ) {
    return {
      handled: true,
      openWidget: { id: 'webcam' },
      reply: 'Camera viewfinder ready.',
    };
  }

  // Focus Timer widget (open without duration)
  if (/^(?:open|show)\s+(?:the\s+)?(?:focus\s+)?timer(?:\s+widget)?$/i.test(lower)) {
    return {
      handled: true,
      openWidget: { id: 'timer' },
      reply: 'Focus Timer ready.',
    };
  }

  // Spotify Music Deck widget
  if (
    /\b(?:music\s*(?:deck|widget|player)|media\s*deck|spotify\s*(?:widget|controller|deck))\b/i.test(
      lower
    ) &&
    !/\bplay\s+(?:my\s+playlist|song|track)\b/i.test(lower)
  ) {
    return {
      handled: true,
      openWidget: { id: 'music' },
      reply: 'Spotify Deck ready.',
    };
  }

  // Scratchpad widget
  if (
    /\b(?:scratchpad|sticky\s*note|quick\s*notes?)\b/i.test(lower) &&
    (WIDGET_VERB.test(lower) || lower.includes('scratchpad'))
  ) {
    return {
      handled: true,
      openWidget: { id: 'scratchpad' },
      reply: 'Scratchpad ready.',
    };
  }

  // 6. Instant Persona / Sphere Theme Triggers
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?exam\s*hack(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'exam_hack', reply: 'Exam Hack mode on.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?math(?:\s+olympiad)?(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'math', reply: 'Math Olympiad mode active.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?(?:ai\s+)?architect(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'architect', reply: 'AI Architect mode on.' };
  }
  if (
    /^(?:activate\s+|switch\s+to\s+|enable\s+)?(?:deep\s+)?focus(?:\s+mode)?$/i.test(lower) &&
    (!laptopOnline || /\bdeep\s+focus\b/i.test(lower))
  ) {
    return { handled: true, persona: 'focus', reply: 'Deep Focus protocol active.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?executive(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'executive', reply: 'Executive mode on.' };
  }
  if (/^(?:activate\s+|switch\s+to\s+|enable\s+)?auto(?:\s+mode)?$/i.test(lower)) {
    return { handled: true, persona: 'auto', reply: 'Auto mode restored.' };
  }

  if (/\b(?:gold|orange)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'gold', reply: 'Molten Orange-Gold core.' };
  }
  if (/\b(?:green|emerald)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'emerald', reply: 'Emerald Matrix core.' };
  }
  if (/\b(?:blue|cyan)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'cyan', reply: 'Arc Cyan core.' };
  }
  if (/\b(?:purple|violet)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'violet', reply: 'Plasma Violet core.' };
  }
  if (/\b(?:red|crimson)\s+(?:sphere|core|theme)\b/i.test(lower)) {
    return { handled: true, theme: 'crimson', reply: 'Tactical Crimson core.' };
  }

  return { handled: false };
}

/**
 * Hint for SpeechRecognition fast silence cutoff (550ms vs 1200ms).
 * Short command phrases finalize faster so Spotify/PW/Exam/Apps trigger near-instantly.
 */
export function isLikelyInstantCommand(rawText: string): boolean {
  const clean = rawText.trim().toLowerCase();
  if (!clean) return false;
  const words = clean.split(/\s+/);
  if (words.length > 8) return false;
  return /^(?:(?:hey|ok|okay|yo|hi|bro)\s+)?(?:jarvis\s+)?(?:open|launch|start|play|pause|resume|unpause|next|prev(?:ious)?|skip|volume|louder|quieter|mute|unmute|brightness|set|timer|close|end|stop|shut|google|youtube|spotify|pw|study|exam|syllabus|new\s+tab|close\s+tab|fullscreen|lock\s+screen|show\s+desktop|minimize|maximize|snap|switch|zen|clear)\b/i.test(
    clean
  );
}
