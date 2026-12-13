import type {
  DashboardResponse,
  GuardianOverrideAction,
  JarvisAppRequest,
  JarvisAppResponse,
  JarvisConfig,
  JarvisPingResponse,
} from '../types/jarvis';

export const GUARDIAN_CONTROL_NOTE_TITLE = '__JARVIS_GUARDIAN_CONTROL__';

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  retries = 1
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetchWithTimeout(url, init, timeoutMs);
      if (resp.status >= 502 && resp.status <= 504 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      return resp;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

function cleanBase(base: string): string {
  return (base || '').trim().replace(/\/+$/, '');
}

export async function sendJarvisCommand(
  cfg: JarvisConfig,
  payload: JarvisAppRequest
): Promise<JarvisAppResponse> {
  const base = cleanBase(cfg.n8nBase);
  if (!base || !cfg.token) {
    throw new Error('Neural Link configuration incomplete.');
  }
  const resp = await fetchWithRetry(
    `${base}/jarvis-app`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Jarvis-Token': cfg.token.trim(),
      },
      body: JSON.stringify(payload),
    },
    45000,
    1
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      resp.status === 401 || resp.status === 403
        ? 'Access Token rejected by n8n Cloud.'
        : `Cloud error HTTP ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`
    );
  }
  return (await resp.json()) as JarvisAppResponse;
}

export async function pingN8nCloud(cfg: JarvisConfig): Promise<JarvisPingResponse> {
  const base = cleanBase(cfg.n8nBase);
  if (!base || !cfg.token) {
    return { ok: false };
  }
  const resp = await fetchWithRetry(
    `${base}/jarvis-ping`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Jarvis-Token': cfg.token.trim(),
      },
      body: JSON.stringify({}),
    },
    8000,
    1
  );
  if (!resp.ok) {
    return { ok: false };
  }
  return (await resp.json()) as JarvisPingResponse;
}

export async function fetchN8nDashboard(
  cfg: JarvisConfig,
  body: Record<string, unknown> = { action: 'get' }
): Promise<DashboardResponse> {
  const base = cleanBase(cfg.n8nBase);
  if (!base || !cfg.token) {
    throw new Error('Token required for Cloud Dashboard.');
  }
  const resp = await fetchWithRetry(
    `${base}/jarvis-dashboard`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Jarvis-Token': cfg.token.trim(),
      },
      body: JSON.stringify(body),
    },
    12000,
    1
  );
  if (!resp.ok) {
    throw new Error(`Dashboard HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as DashboardResponse;
  if (Array.isArray(data.notes)) {
    data.notes = data.notes.filter((n) => n?.title !== GUARDIAN_CONTROL_NOTE_TITLE);
  }
  return data;
}

export async function sendGuardianOverrideCloud(
  cfg: JarvisConfig,
  action: GuardianOverrideAction
): Promise<boolean> {
  const base = cleanBase(cfg.n8nBase);
  if (!base || !cfg.token) return false;
  try {
    const resp = await fetchWithTimeout(
      `${base}/jarvis-dashboard`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Jarvis-Token': cfg.token.trim(),
        },
        body: JSON.stringify({
          action: 'save_note',
          title: GUARDIAN_CONTROL_NOTE_TITLE,
          category: 'guardian',
          content: JSON.stringify({
            action,
            ts: Date.now(),
            source: 'android_apk',
          }),
          due_date: '',
          status: 'active',
        }),
      },
      10000
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function fetchN8nTtsAudio(
  cfg: JarvisConfig,
  text: string
): Promise<Blob | null> {
  const base = cleanBase(cfg.n8nBase);
  if (!base || !cfg.token || !text.trim()) return null;

  try {
    const resp = await fetchWithTimeout(
      `${base}/jarvis-tts`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Jarvis-Token': cfg.token.trim(),
        },
        body: JSON.stringify({ text }),
      },
      18000
    );
    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('audio')) {
      return await resp.blob();
    }
    const data = (await resp.json()) as {
      ok?: boolean;
      audio_base64?: string;
      mime?: string;
    };
    if (data.ok && data.audio_base64) {
      const bin = atob(data.audio_base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new Blob([bytes], { type: data.mime || 'audio/mpeg' });
    }
    return null;
  } catch {
    return null;
  }
}
