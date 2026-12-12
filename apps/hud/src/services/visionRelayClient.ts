import type { JarvisConfig, VisionRelayHealth } from '../types/jarvis';

function cleanBase(url: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

export async function checkVisionRelayHealth(cfg: JarvisConfig): Promise<VisionRelayHealth> {
  const base = cleanBase(cfg.visionRelay);
  if (!base) return { ok: false };
  try {
    const resp = await fetch(`${base}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(1800),
    });
    if (!resp.ok) return { ok: false };
    return (await resp.json()) as VisionRelayHealth;
  } catch {
    return { ok: false };
  }
}

export async function fetchVisionRelayLatestFrame(
  cfg: JarvisConfig
): Promise<{
  base64: string;
  mime: string;
  source: 'camera' | 'screen';
  ageMs?: number;
} | null> {
  const base = cleanBase(cfg.visionRelay);
  if (!base) return null;
  try {
    const headers: Record<string, string> = {};
    if (cfg.token.trim()) {
      headers['X-Jarvis-PC-Token'] = cfg.token.trim();
    }
    const resp = await fetch(`${base}/api/latest-frame`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ok?: boolean;
      image_base64?: string;
      image_mime?: string;
      image_source?: 'camera' | 'screen';
      age_ms?: number;
    };
    if (data.ok && data.image_base64) {
      return {
        base64: data.image_base64,
        mime: data.image_mime || 'image/jpeg',
        source: data.image_source === 'screen' ? 'screen' : 'camera',
        ageMs: data.age_ms,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function triggerVisionStudioRemote(
  cfg: JarvisConfig,
  action: 'open_hud' | 'snap_and_show' | 'show_reply' | 'cut_camera',
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; deliveredClients: number }> {
  const base = cleanBase(cfg.visionRelay);
  if (!base) return { ok: false, deliveredClients: 0 };
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cfg.token.trim()) {
      headers['X-Jarvis-PC-Token'] = cfg.token.trim();
    }
    const resp = await fetch(`${base}/api/remote-trigger`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, payload }),
      signal: AbortSignal.timeout(2200),
    });
    if (!resp.ok) return { ok: false, deliveredClients: 0 };
    const data = (await resp.json()) as { ok?: boolean; delivered_clients?: number };
    return {
      ok: Boolean(data.ok),
      deliveredClients: data.delivered_clients ?? 0,
    };
  } catch {
    return { ok: false, deliveredClients: 0 };
  }
}
