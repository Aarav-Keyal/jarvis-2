import type { JarvisConfig } from '../types/jarvis';

export const STORAGE_KEYS = {
  n8nBase: 'j2_n8nBase',
  token: 'j2_token',
  localAgent: 'j2_localAgent',
  visionRelay: 'j2_visionRelay',
  autoSpeak: 'j2_autoSpeak',
  voiceId: 'j2_voiceId',
  guardianNtfyTopic: 'j2_guardianNtfyTopic',
  uiMode: 'j2_uiMode',
  persona: 'j2_persona',
  theme: 'j2_theme',
} as const;

export const PUBLIC_PWA_URL = 'https://aarav-keyal.github.io/jarvis-2/';
export const DEFAULT_N8N_BASE =
  import.meta.env.VITE_N8N_BASE_URL || 'https://jarvis261213.app.n8n.cloud/webhook';
export const DEFAULT_ELEVENLABS_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb'; // George (British)

export function isNativeCapacitor(): boolean {
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  };
  return Boolean(w.Capacitor?.isNativePlatform?.());
}

export function isLocalDesktopHost(): boolean {
  if (isNativeCapacitor()) return false;
  const host = window.location.hostname;
  return host === '127.0.0.1' || host === 'localhost';
}

/**
 * Safe defaults with ZERO hardcoded access tokens or API secrets in cloud/APK bundles.
 * Users pair via OnboardingGate, SettingsModal, or 1-Tap #token= URL / QR pairing.
 */
export function getSafeDefaultConfig(): JarvisConfig {
  const localHost = isLocalDesktopHost();
  return {
    n8nBase: DEFAULT_N8N_BASE.replace(/\/+$/, ''),
    token: '',
    localAgent: localHost ? 'http://127.0.0.1:8000' : '',
    visionRelay: localHost ? 'http://127.0.0.1:8010' : '',
    autoSpeak: true,
    voiceId: DEFAULT_ELEVENLABS_VOICE_ID,
    guardianNtfyTopic: '',
  };
}

export function loadStoredConfig(): JarvisConfig {
  const defaults = getSafeDefaultConfig();
  const storedN8n = localStorage.getItem(STORAGE_KEYS.n8nBase);
  const storedToken = localStorage.getItem(STORAGE_KEYS.token);
  const storedLocal = localStorage.getItem(STORAGE_KEYS.localAgent);
  const storedVision = localStorage.getItem(STORAGE_KEYS.visionRelay);
  const storedSpeak = localStorage.getItem(STORAGE_KEYS.autoSpeak);
  const storedVoice = localStorage.getItem(STORAGE_KEYS.voiceId);
  const storedNtfy = localStorage.getItem(STORAGE_KEYS.guardianNtfyTopic);

  return {
    n8nBase: (storedN8n || defaults.n8nBase).trim().replace(/\/+$/, ''),
    token: (storedToken ?? defaults.token).trim(),
    localAgent: (storedLocal !== null ? storedLocal : defaults.localAgent).trim().replace(/\/+$/, ''),
    visionRelay: (storedVision !== null ? storedVision : defaults.visionRelay).trim().replace(/\/+$/, ''),
    autoSpeak: storedSpeak !== null ? storedSpeak !== 'false' : defaults.autoSpeak,
    voiceId: (storedVoice || defaults.voiceId).trim(),
    guardianNtfyTopic: (storedNtfy || defaults.guardianNtfyTopic || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, ''),
  };
}

export function saveStoredConfig(cfg: JarvisConfig): JarvisConfig {
  const normalized: JarvisConfig = {
    n8nBase: (cfg.n8nBase || DEFAULT_N8N_BASE).trim().replace(/\/+$/, ''),
    token: (cfg.token || '').trim(),
    localAgent: (cfg.localAgent || '').trim().replace(/\/+$/, ''),
    visionRelay: (cfg.visionRelay || '').trim().replace(/\/+$/, ''),
    autoSpeak: Boolean(cfg.autoSpeak),
    voiceId: (cfg.voiceId || DEFAULT_ELEVENLABS_VOICE_ID).trim(),
    guardianNtfyTopic: (cfg.guardianNtfyTopic || '').trim().replace(/[^a-zA-Z0-9_-]/g, ''),
  };
  localStorage.setItem(STORAGE_KEYS.n8nBase, normalized.n8nBase);
  localStorage.setItem(STORAGE_KEYS.token, normalized.token);
  localStorage.setItem(STORAGE_KEYS.localAgent, normalized.localAgent);
  localStorage.setItem(STORAGE_KEYS.visionRelay, normalized.visionRelay);
  localStorage.setItem(STORAGE_KEYS.autoSpeak, String(normalized.autoSpeak));
  localStorage.setItem(STORAGE_KEYS.voiceId, normalized.voiceId);
  localStorage.setItem(STORAGE_KEYS.guardianNtfyTopic, normalized.guardianNtfyTopic || '');
  return normalized;
}
