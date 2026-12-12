import QRCode from 'qrcode';
import { DEFAULT_N8N_BASE, PUBLIC_PWA_URL, STORAGE_KEYS } from '../config/defaults';
import type { JarvisConfig, PairingPayload } from '../types/jarvis';

/**
 * Parses #token=... (or ?token=...) from the current URL on boot,
 * persists into localStorage, and IMMEDIATELY scrubs the URL bar
 * so tokens never remain in browser history or screenshots.
 */
export function consumeUrlPairing(): PairingPayload | null {
  try {
    const rawHash = window.location.hash.length > 1 ? window.location.hash.slice(1) : '';
    const rawQuery = window.location.search.length > 1 ? window.location.search.slice(1) : '';

    const source = rawHash.includes('token=')
      ? rawHash
      : rawQuery.includes('token=')
        ? rawQuery
        : rawHash || '';

    if (!source) return null;

    const params = new URLSearchParams(source);
    const token = params.get('token')?.trim();
    const n8n = params.get('n8n')?.trim();
    const local = params.get('local')?.trim();
    const vision = params.get('vision')?.trim();

    if (!token && !n8n && !local && !vision) {
      return null;
    }

    if (token) localStorage.setItem(STORAGE_KEYS.token, token);
    if (n8n) localStorage.setItem(STORAGE_KEYS.n8nBase, n8n.replace(/\/+$/, ''));
    if (local !== undefined && local !== null) {
      localStorage.setItem(STORAGE_KEYS.localAgent, local.replace(/\/+$/, ''));
    }
    if (vision !== undefined && vision !== null) {
      localStorage.setItem(STORAGE_KEYS.visionRelay, vision.replace(/\/+$/, ''));
    }

    // Scrub token from URL bar immediately
    window.history.replaceState(null, '', window.location.pathname);

    return { token, n8n, local, vision };
  } catch {
    return null;
  }
}

/**
 * Builds a 1-tap pairing link (using #fragment so token is never sent to GitHub Pages server logs).
 */
export function buildPairingUrl(
  cfg: Pick<JarvisConfig, 'token' | 'n8nBase' | 'localAgent' | 'visionRelay'>,
  baseOverride?: string
): string {
  const base = (baseOverride || PUBLIC_PWA_URL).replace(/#.*$/, '');
  const params = new URLSearchParams();
  if (cfg.token.trim()) params.set('token', cfg.token.trim());
  if (cfg.n8nBase.trim() && cfg.n8nBase.trim() !== DEFAULT_N8N_BASE) {
    params.set('n8n', cfg.n8nBase.trim());
  }
  if (cfg.localAgent.trim() && !cfg.localAgent.includes('127.0.0.1') && !cfg.localAgent.includes('localhost')) {
    params.set('local', cfg.localAgent.trim());
  }
  if (cfg.visionRelay.trim() && !cfg.visionRelay.includes('127.0.0.1') && !cfg.visionRelay.includes('localhost')) {
    params.set('vision', cfg.visionRelay.trim());
  }
  const hash = params.toString();
  return hash ? `${base}#${hash}` : base;
}

export async function generatePairingQrDataUrl(
  url: string,
  accentHex = '#f5b841'
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: accentHex,
      light: '#060a14',
    },
  });
}
