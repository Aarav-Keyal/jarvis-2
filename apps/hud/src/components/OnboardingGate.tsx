import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react';
import { DEFAULT_N8N_BASE } from '../config/defaults';
import type { JarvisConfig } from '../types/jarvis';

interface OnboardingGateProps {
  config: JarvisConfig;
  onComplete: (nextConfig: JarvisConfig) => Promise<void>;
}

/**
 * First-launch "Initialize Neural Link" overlay floating cleanly over the
 * full-screen 3D Holographic Sphere background whenever X-Jarvis-Token is empty.
 */
export function OnboardingGate({ config, onComplete }: OnboardingGateProps) {
  const [token, setToken] = useState('');
  const [n8nBase, setN8nBase] = useState(config.n8nBase || DEFAULT_N8N_BASE);
  const [localAgent, setLocalAgent] = useState(config.localAgent);
  const [showToken, setShowToken] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTok = token.trim();
    if (!cleanTok) {
      setError('Please enter your private X-Jarvis-Token to initialize the Neural Link.');
      return;
    }

    let resolvedToken = cleanTok;
    let resolvedN8n = n8nBase.trim().replace(/\/+$/, '') || DEFAULT_N8N_BASE;
    let resolvedLocal = localAgent.trim().replace(/\/+$/, '');

    if (cleanTok.includes('token=')) {
      try {
        const idx = cleanTok.indexOf('#') >= 0 ? cleanTok.indexOf('#') : cleanTok.indexOf('?');
        const params = new URLSearchParams(idx >= 0 ? cleanTok.slice(idx + 1) : cleanTok);
        resolvedToken = params.get('token')?.trim() || cleanTok;
        if (params.get('n8n')) resolvedN8n = params.get('n8n')!.trim().replace(/\/+$/, '');
        if (params.get('local')) resolvedLocal = params.get('local')!.trim().replace(/\/+$/, '');
      } catch {
        // Treat raw string as token
      }
    }

    setError('');
    setSubmitting(true);
    try {
      await onComplete({
        ...config,
        token: resolvedToken,
        n8nBase: resolvedN8n,
        localAgent: resolvedLocal,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 75,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-end',
        padding: '24px 16px 32px',
        background: 'linear-gradient(180deg, rgba(2,3,6,0.12) 0%, rgba(2,3,6,0.68) 65%, rgba(2,3,6,0.92) 100%)',
        pointerEvents: 'auto',
      }}
    >
      <form
        className="liquid-glass-warm modal-box"
        style={{ maxWidth: 460, background: 'rgba(8, 12, 22, 0.78)' }}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={18} style={{ color: 'var(--accent)' }} />
          <h1 className="modal-title">INITIALIZE NEURAL LINK</h1>
        </div>

        <p className="modal-sub">
          Pair this device with your private <b>J.A.R.V.I.S. 2.0</b> cloud brain. Enter your{' '}
          <code>X-Jarvis-Token</code> once (or paste a 1-Tap Pairing Link / scan QR from your
          laptop).
        </p>

        <div>
          <label className="form-lbl" htmlFor="onboardToken">
            X-Jarvis-Token or Pairing URL
          </label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              id="onboardToken"
              className="field"
              type={showToken ? 'text' : 'password'}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste Access Token or #token=... link"
              autoFocus
            />
            <button
              type="button"
              className="btn-pill"
              onClick={() => setShowToken((v) => !v)}
              title={showToken ? 'Hide' : 'Reveal'}
            >
              {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </div>

        <div>
          <button
            type="button"
            className="btn-pill"
            style={{ fontSize: 11, padding: '4px 10px' }}
            onClick={() => setShowAdvanced((s) => !s)}
          >
            {showAdvanced ? 'Hide Endpoints' : 'Configure Cloud / Laptop Endpoints'}
          </button>
        </div>

        {showAdvanced && (
          <>
            <div>
              <label className="form-lbl" htmlFor="onboardN8n">
                n8n Webhook Base URL
              </label>
              <input
                id="onboardN8n"
                className="field"
                value={n8nBase}
                onChange={(e) => setN8nBase(e.target.value)}
              />
            </div>
            <div>
              <label className="form-lbl" htmlFor="onboardLocal">
                Laptop Agent URL (Optional)
              </label>
              <input
                id="onboardLocal"
                className="field"
                value={localAgent}
                onChange={(e) => setLocalAgent(e.target.value)}
                placeholder="http://127.0.0.1:8000 or https://...trycloudflare.com"
              />
            </div>
          </>
        )}

        {error && (
          <div style={{ fontSize: 12, color: '#fca5a5', lineHeight: 1.4 }}>{error}</div>
        )}

        <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
          <span
            style={{
              fontSize: 11,
              color: 'var(--muted)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <ShieldCheck size={13} style={{ color: 'var(--ok)' }} /> Stored locally only
          </span>
          <button type="submit" className="btn-pill on" disabled={submitting}>
            {submitting ? 'Linking...' : 'Initialize Core'}
          </button>
        </div>
      </form>
    </div>
  );
}
