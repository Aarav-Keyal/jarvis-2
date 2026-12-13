import type {
  FastCommandResponse,
  GuardianOverrideAction,
  GuardianStatusResponse,
  JarvisConfig,
  LaptopHealthResponse,
  LaptopVitalsResponse,
  LocalActionPayload,
  NowPlayingResponse,
} from '../types/jarvis';

function cleanBase(url: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

function buildHeaders(token: string, json = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (token.trim()) headers['X-Jarvis-PC-Token'] = token.trim();
  return headers;
}

export async function checkLaptopHealth(cfg: JarvisConfig): Promise<LaptopHealthResponse> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return { ok: false };
  try {
    const resp = await fetch(`${base}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(2200),
    });
    if (!resp.ok) return { ok: false };
    return (await resp.json()) as LaptopHealthResponse;
  } catch {
    return { ok: false };
  }
}

export async function fetchLaptopVitals(cfg: JarvisConfig): Promise<LaptopVitalsResponse | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return null;
  try {
    const resp = await fetch(`${base}/api/vitals`, {
      method: 'GET',
      signal: AbortSignal.timeout(3200),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as LaptopVitalsResponse;
    return data.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchSpotifyNowPlaying(
  cfg: JarvisConfig
): Promise<NowPlayingResponse | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return null;
  try {
    const resp = await fetch(`${base}/api/now-playing`, {
      method: 'GET',
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as NowPlayingResponse;
  } catch {
    return null;
  }
}

export async function runFastLaptopCommand(
  cfg: JarvisConfig,
  text: string,
  dryRun = false
): Promise<FastCommandResponse | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base || !text.trim()) return null;
  try {
    const resp = await fetch(`${base}/api/fast-command`, {
      method: 'POST',
      headers: buildHeaders(cfg.token),
      body: JSON.stringify({ text, dry_run: dryRun }),
      signal: AbortSignal.timeout(1600),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as FastCommandResponse;
  } catch {
    return null;
  }
}

export async function executeLaptopAction(
  cfg: JarvisConfig,
  action: LocalActionPayload
): Promise<{ ok: boolean; output?: string; image_base64?: string; image_mime?: string }> {
  const base = cleanBase(cfg.localAgent);
  if (!base) {
    throw new Error('Windows Laptop Agent URL is not configured.');
  }
  const resp = await fetch(`${base}/api/execute`, {
    method: 'POST',
    headers: buildHeaders(cfg.token),
    body: JSON.stringify(action),
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Laptop Agent HTTP ${resp.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`);
  }
  return (await resp.json()) as {
    ok: boolean;
    output?: string;
    image_base64?: string;
    image_mime?: string;
  };
}

export async function captureLaptopScreen(
  cfg: JarvisConfig
): Promise<{ base64: string; mime: string } | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return null;
  const resp = await fetch(`${base}/api/screen`, {
    method: 'POST',
    headers: buildHeaders(cfg.token, false),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    ok?: boolean;
    image_base64?: string;
    image_mime?: string;
  };
  if (data.ok && data.image_base64) {
    return { base64: data.image_base64, mime: data.image_mime || 'image/jpeg' };
  }
  return null;
}

export async function fetchLaptopCameras(
  cfg: JarvisConfig
): Promise<Array<{ index: number; label: string; role: string; preferred?: boolean; resolution?: string }>> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return [];
  try {
    const resp = await fetch(`${base}/api/cameras`, {
      method: 'GET',
      headers: buildHeaders(cfg.token, false),
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      ok?: boolean;
      cameras?: Array<{
        index: number;
        label: string;
        role: string;
        preferred?: boolean;
        resolution?: string;
      }>;
    };
    return data.ok && Array.isArray(data.cameras) ? data.cameras : [];
  } catch {
    return [];
  }
}

export async function captureLaptopCamera(
  cfg: JarvisConfig,
  cameraIndex?: number
): Promise<{ base64: string; mime: string; imageSource: 'camera' } | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return null;
  const qs = typeof cameraIndex === 'number' ? `?camera_index=${cameraIndex}` : '';
  const resp = await fetch(`${base}/api/camera${qs}`, {
    method: 'GET',
    headers: buildHeaders(cfg.token, false),
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    ok?: boolean;
    image_base64?: string;
    image_mime?: string;
  };
  if (data.ok && data.image_base64) {
    return {
      base64: data.image_base64,
      mime: data.image_mime || 'image/jpeg',
      imageSource: 'camera',
    };
  }
  return null;
}

export async function fetchLaptopTtsAudio(
  cfg: JarvisConfig,
  text: string
): Promise<Blob | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base || !text.trim()) return null;
  try {
    const resp = await fetch(`${base}/api/tts`, {
      method: 'POST',
      headers: buildHeaders(cfg.token),
      body: JSON.stringify({ text, voice_id: cfg.voiceId || undefined }),
      signal: AbortSignal.timeout(18000),
    });
    if (resp.ok && (resp.headers.get('content-type') || '').includes('audio')) {
      return await resp.blob();
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchWakeAudio(cfg: JarvisConfig): Promise<Blob | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return null;
  try {
    const resp = await fetch(`${base}/api/wake-audio`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    if (resp.ok && (resp.headers.get('content-type') || '').includes('audio')) {
      return await resp.blob();
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchGuardianStatus(
  cfg: JarvisConfig
): Promise<GuardianStatusResponse | null> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return null;
  try {
    const resp = await fetch(`${base}/api/guardian/status`, {
      method: 'GET',
      headers: buildHeaders(cfg.token, false),
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as GuardianStatusResponse;
  } catch {
    return null;
  }
}

export async function configureGuardianCloud(cfg: JarvisConfig): Promise<boolean> {
  const base = cleanBase(cfg.localAgent);
  const n8n = cleanBase(cfg.n8nBase);
  if (!base || !n8n || !cfg.token.trim()) return false;
  try {
    const resp = await fetch(`${base}/api/guardian/configure-cloud`, {
      method: 'POST',
      headers: buildHeaders(cfg.token),
      body: JSON.stringify({
        dashboard_url: `${n8n}/jarvis-dashboard`,
        app_token: cfg.token.trim(),
      }),
      signal: AbortSignal.timeout(4000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function pingGuardianExec(cfg: JarvisConfig): Promise<void> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return;
  try {
    await fetch(`${base}/api/guardian/ping-exec`, {
      method: 'POST',
      headers: buildHeaders(cfg.token, false),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Non-fatal silent hook
  }
}

export async function sendGuardianOverrideLan(
  cfg: JarvisConfig,
  action: GuardianOverrideAction
): Promise<{ ok: boolean; error?: string; status?: GuardianStatusResponse }> {
  const base = cleanBase(cfg.localAgent);
  if (!base) return { ok: false, error: 'Laptop Agent URL not configured' };
  try {
    const resp = await fetch(`${base}/api/guardian/override`, {
      method: 'POST',
      headers: {
        ...buildHeaders(cfg.token),
        'X-Jarvis-Remote-Source': 'android_apk',
      },
      body: JSON.stringify({ action, dry_run: false }),
      signal: AbortSignal.timeout(5000),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      status?: GuardianStatusResponse;
    };
    return {
      ok: resp.ok && Boolean(data.ok),
      error: data.error,
      status: data.status,
    };
  } catch {
    return { ok: false, error: 'Laptop LAN unreachable' };
  }
}
