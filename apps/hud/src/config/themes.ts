import type { PersonaMode, ThemeId } from '../types/jarvis';

export interface ThemePalette {
  id: ThemeId;
  label: string;
  tagline: string;
  accent: string;
  accent2: string;
  accentRgb: string;
  accent2Rgb: string;
  shader: {
    deep: string;
    primary: string;
    bright: string;
    hot: string;
    rim: string;
    bloomStrength: number;
  };
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  gold: {
    id: 'gold',
    label: 'Molten Gold',
    tagline: 'Iron Man Mark II Tactical Core',
    accent: '#f5b841',
    accent2: '#ff7a18',
    accentRgb: '245, 184, 65',
    accent2Rgb: '255, 122, 24',
    shader: {
      deep: '#3b0700',
      primary: '#ff4d00',
      bright: '#ffaa15',
      hot: '#ffe599',
      rim: '#ff6a00',
      bloomStrength: 0.76,
    },
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald Matrix',
    tagline: 'Math Olympiad & Exam Optics',
    accent: '#10e898',
    accent2: '#06b6d4',
    accentRgb: '16, 232, 152',
    accent2Rgb: '6, 182, 212',
    shader: {
      deep: '#012419',
      primary: '#00a86b',
      bright: '#10e898',
      hot: '#b8ffe5',
      rim: '#06b6d4',
      bloomStrength: 0.74,
    },
  },
  cyan: {
    id: 'cyan',
    label: 'Arc Cyan',
    tagline: 'AI Architect & Telemetry',
    accent: '#38bdf8',
    accent2: '#6366f1',
    accentRgb: '56, 189, 248',
    accent2Rgb: '99, 102, 241',
    shader: {
      deep: '#041f38',
      primary: '#0284c7',
      bright: '#38bdf8',
      hot: '#bae6fd',
      rim: '#6366f1',
      bloomStrength: 0.75,
    },
  },
  violet: {
    id: 'violet',
    label: 'Plasma Violet',
    tagline: 'Vision Cortex Synthesis',
    accent: '#a855f7',
    accent2: '#ec4899',
    accentRgb: '168, 85, 247',
    accent2Rgb: '236, 72, 153',
    shader: {
      deep: '#1e0647',
      primary: '#8b2cf5',
      bright: '#c084fc',
      hot: '#ebd4ff',
      rim: '#ec4899',
      bloomStrength: 0.76,
    },
  },
  crimson: {
    id: 'crimson',
    label: 'Tactical Crimson',
    tagline: 'Deep Focus & Guardian Shield',
    accent: '#ef4444',
    accent2: '#f97316',
    accentRgb: '239, 68, 68',
    accent2Rgb: '249, 115, 22',
    shader: {
      deep: '#330407',
      primary: '#e11d48',
      bright: '#ff3b48',
      hot: '#ffccd2',
      rim: '#f97316',
      bloomStrength: 0.78,
    },
  },
};

export const THEME_IDS: ThemeId[] = ['gold', 'emerald', 'cyan', 'violet', 'crimson'];

export interface PersonaSpec {
  id: PersonaMode;
  shortLabel: string;
  fullLabel: string;
  hudTag: string;
  theme: ThemeId;
  subtitle: string;
}

export const PERSONAS: PersonaSpec[] = [
  {
    id: 'auto',
    shortLabel: 'Auto',
    fullLabel: 'Auto',
    hudTag: 'J.A.R.V.I.S. 2.0 MARK II',
    theme: 'gold',
    subtitle: 'Adaptive Molten Core • Multi-Domain Intelligence',
  },
  {
    id: 'executive',
    shortLabel: 'Executive',
    fullLabel: 'Executive',
    hudTag: 'EXECUTIVE BRIEFING',
    theme: 'gold',
    subtitle: 'Calendar, Inbox, Priorities & Strategic Summaries',
  },
  {
    id: 'math',
    shortLabel: 'Math',
    fullLabel: 'Math Olympiad',
    hudTag: 'MATH OLYMPIAD COACH',
    theme: 'emerald',
    subtitle: 'Rigorous KaTeX Proofs, Number Theory & Combinatorics',
  },
  {
    id: 'exam_hack',
    shortLabel: 'Exam Hack',
    fullLabel: 'Exam Hack',
    hudTag: 'EXAM HACK ENGINE',
    theme: 'emerald',
    subtitle: 'Rapid Problem Solving, Shortcuts & Verification',
  },
  {
    id: 'architect',
    shortLabel: 'Architect',
    fullLabel: 'Architect',
    hudTag: 'AI ARCHITECT',
    theme: 'cyan',
    subtitle: 'Systems Engineering, Code Reviews & Workflows',
  },
  {
    id: 'focus',
    shortLabel: 'Focus',
    fullLabel: 'Deep Focus',
    hudTag: 'DEEP FOCUS PROTOCOL',
    theme: 'crimson',
    subtitle: 'Distraction Shield, Sprint Timers & Study Discipline',
  },
];

export const PERSONA_MAP: Record<PersonaMode, PersonaSpec> = Object.fromEntries(
  PERSONAS.map((p) => [p.id, p])
) as Record<PersonaMode, PersonaSpec>;

export function applyDocumentTheme(themeId: ThemeId): ThemePalette {
  const palette = THEMES[themeId] ?? THEMES.gold;
  const root = document.documentElement;
  root.setAttribute('data-theme', palette.id);
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent2', palette.accent2);
  root.style.setProperty('--accent-rgb', palette.accentRgb);
  root.style.setProperty('--accent2-rgb', palette.accent2Rgb);
  return palette;
}
