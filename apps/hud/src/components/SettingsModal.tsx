import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  QrCode,
  Wifi,
  XCircle,
} from 'lucide-react';
import { DEFAULT_ELEVENLABS_VOICE_ID, DEFAULT_N8N_BASE } from '../config/defaults';
import { THEME_IDS, THEMES } from '../config/themes';
import { cameraManager } from '../services/cameraManager';
import { checkLaptopHealth } from '../services/laptopAgentClient';
import { pingN8nCloud } from '../services/n8nClient';
import { buildPairingUrl, generatePairingQrDataUrl } from '../services/pairing';
import { checkVisionRelayHealth } from '../services/visionRelayClient';
import type {
  CameraCaptureMode,
  CameraDeviceOption,
  JarvisConfig,
  ThemeId,
} from '../types/jarvis';

interface SettingsModalProps {
  open: boolean;
  config: JarvisConfig;
  activeTheme: ThemeId;
  onPreviewTheme: (theme: ThemeId) => void;
  onClose: () => void;
  onSave: (next: JarvisConfig) => Promise<void>;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

interface ConnectionProbeResult {
  n8n: 'idle' | 'ok' | 'err';
  laptop: 'idle' | 'ok' | 'err';
  vision: 'idle' | 'ok' | 'err';
}

export function SettingsModal({
  open,
  config,
  activeTheme,
  onPreviewTheme,
  onClose,
  onSave,
  onToast,
}: SettingsModalProps) {
  const [n8nBase, setN8nBase] = useState(config.n8nBase);
  const [token, setToken] = useState(config.token);
  const [localAgent, setLocalAgent] = useState(config.localAgent);
  const [visionRelay, setVisionRelay] = useState(config.visionRelay);
  const [autoSpeak, setAutoSpeak] = useState(config.autoSpeak);
  const [proactiveCopilot, setProactiveCopilot] = useState(config.proactiveCopilot !== false);
  const [voiceId, setVoiceId] = useState(config.voiceId);
  const [showToken, setShowToken] = useState(false);

  const [camDevices, setCamDevices] = useState<CameraDeviceOption[]>(() =>
    cameraManager.getCachedDevices()
  );
  const [camPrefs, setCamPrefs] = useState(() => cameraManager.getPrefs());

  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<ConnectionProbeResult>({
    n8n: 'idle',
    laptop: 'idle',
    vision: 'idle',
  });
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setN8nBase(config.n8nBase);
    setToken(config.token);
    setLocalAgent(config.localAgent);
    setVisionRelay(config.visionRelay);
    setAutoSpeak(config.autoSpeak);
    setProactiveCopilot(config.proactiveCopilot !== false);
    setVoiceId(config.voiceId || DEFAULT_ELEVENLABS_VOICE_ID);
    setProbe({ n8n: 'idle', laptop: 'idle', vision: 'idle' });
    setQrOpen(false);
    setCamPrefs(cameraManager.getPrefs());
    void cameraManager.enumerateCameras(false).then((list) => {
      setCamDevices(list);
      setCamPrefs(cameraManager.getPrefs());
    });
  }, [open, config]);

  useEffect(() => {
    if (!open || !qrOpen) return;
    const url = buildPairingUrl({ n8nBase, token, localAgent, visionRelay });
    const accent = THEMES[activeTheme]?.accent || '#f5b841';
    void generatePairingQrDataUrl(url, accent)
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [open, qrOpen, n8nBase, token, localAgent, visionRelay, activeTheme]);

  if (!open) return null;

  const draftConfig: JarvisConfig = {
    n8nBase: (n8nBase || DEFAULT_N8N_BASE).trim().replace(/\/+$/, ''),
    token: token.trim(),
    localAgent: localAgent.trim().replace(/\/+$/, ''),
    visionRelay: visionRelay.trim().replace(/\/+$/, ''),
    autoSpeak,
    proactiveCopilot,
    voiceId: (voiceId || DEFAULT_ELEVENLABS_VOICE_ID).trim(),
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const [cloudRes, laptopRes, visionRes] = await Promise.all([
        pingN8nCloud(draftConfig).catch(() => ({ ok: false })),
        checkLaptopHealth(draftConfig).catch(() => ({ ok: false })),
        checkVisionRelayHealth(draftConfig).catch(() => ({ ok: false })),
      ]);
      setProbe({
        n8n: cloudRes.ok ? 'ok' : 'err',
        laptop: laptopRes.ok ? 'ok' : 'err',
        vision: visionRes.ok ? 'ok' : 'err',
      });
      onToast(
        cloudRes.ok ? 'Cloud Link Verified!' : 'Cloud check failed — verify token or URL',
        cloudRes.ok ? 'ok' : 'warn'
      );
    } finally {
      setTesting(false);
    }
  };

  const handleCopyPairingLink = () => {
    if (!token.trim()) {
      onToast('Enter your Access Token first to generate a pairing link', 'warn');
      return;
    }
    const pairUrl = buildPairingUrl(draftConfig);
    void navigator.clipboard
      ?.writeText(pairUrl)
      .then(() => onToast('Copied 1-Tap Pairing Link for iPad / Android!', 'ok'))
      .catch(() => onToast('Could not copy to clipboard', 'err'));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draftConfig);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Neural Link Settings">
      <div className="modal-box">
        <h2 className="modal-title">NEURAL LINK SETTINGS</h2>
        <p className="modal-sub">
          Configure your private n8n cloud brain, Access Token, and optional Windows Laptop Agent /
          Vision Studio endpoints. Stored locally on this device only.
        </p>

        <div>
          <label className="form-lbl" htmlFor="cfgN8n">
            n8n Webhook Base URL
          </label>
          <input
            id="cfgN8n"
            className="field"
            value={n8nBase}
            onChange={(e) => setN8nBase(e.target.value)}
            placeholder={DEFAULT_N8N_BASE}
          />
        </div>

        <div>
          <label className="form-lbl" htmlFor="cfgToken">
            X-Jarvis-Token (Access Key)
          </label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              id="cfgToken"
              className="field"
              type={showToken ? 'text' : 'password'}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Enter your private Jarvis Access Token"
            />
            <button
              type="button"
              className="btn-pill"
              onClick={() => setShowToken((s) => !s)}
              title={showToken ? 'Hide Token' : 'Show Token'}
            >
              {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </div>

        <div>
          <label className="form-lbl" htmlFor="cfgLocal">
            Windows Laptop Agent URL (Port 8000 / Cloudflare Tunnel)
          </label>
          <input
            id="cfgLocal"
            className="field"
            value={localAgent}
            onChange={(e) => setLocalAgent(e.target.value)}
            placeholder="http://127.0.0.1:8000 or https://...trycloudflare.com"
          />
        </div>

        <div>
          <label className="form-lbl" htmlFor="cfgVision">
            Vision Studio Relay URL (Optional Port 8010)
          </label>
          <input
            id="cfgVision"
            className="field"
            value={visionRelay}
            onChange={(e) => setVisionRelay(e.target.value)}
            placeholder="http://127.0.0.1:8010"
          />
        </div>

        <div>
          <label className="form-lbl" htmlFor="cfgVoice">
            ElevenLabs Voice ID (British George Default)
          </label>
          <input
            id="cfgVoice"
            className="field"
            value={voiceId}
            onChange={(e) => setVoiceId(e.target.value)}
            placeholder={DEFAULT_ELEVENLABS_VOICE_ID}
          />
        </div>

        <div>
          <span className="form-lbl">Holographic Core Theme</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {THEME_IDS.map((tid) => {
              const t = THEMES[tid];
              const isSelected = activeTheme === tid;
              return (
                <button
                  key={tid}
                  type="button"
                  className={`btn-pill${isSelected ? ' on' : ''}`}
                  style={{ fontSize: 11, padding: '4px 10px' }}
                  onClick={() => onPreviewTheme(tid)}
                >
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: t.accent,
                      boxShadow: `0 0 8px ${t.accent}`,
                    }}
                  />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dual-Camera Stereo Settings (Front Integrated + Side Logitech) */}
        <div className="dual-cam-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span className="form-lbl" style={{ marginBottom: 0 }}>
              <Camera size={11} style={{ display: 'inline', marginRight: 5 }} />
              Dual-Camera Stereo Vision ({camDevices.length} detected)
            </span>
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                type="button"
                className="btn-pill"
                style={{ fontSize: 10, padding: '2px 8px' }}
                onClick={() => {
                  void cameraManager.enumerateCameras(true).then((list) => {
                    setCamDevices(list);
                    setCamPrefs(cameraManager.getPrefs());
                  });
                }}
              >
                Detect
              </button>
              <button
                type="button"
                className="btn-pill"
                style={{ fontSize: 10, padding: '2px 8px' }}
                onClick={() => {
                  cameraManager.swapFrontAndSide();
                  setCamPrefs(cameraManager.getPrefs());
                }}
              >
                <ArrowLeftRight size={10} /> Swap Front / Side
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
            {(
              [
                { id: 'both', label: 'Dual Stereo (Both)' },
                { id: 'front', label: 'Front Only' },
                { id: 'side', label: 'Side Logitech Only' },
              ] as Array<{ id: CameraCaptureMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`btn-pill${camPrefs.mode === opt.id ? ' on' : ''}`}
                style={{ fontSize: 10.5, padding: '3px 9px' }}
                onClick={() => {
                  cameraManager.setCaptureMode(opt.id);
                  setCamPrefs(cameraManager.getPrefs());
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 7 }}>
            <div>
              <label className="form-lbl" htmlFor="cfgCamFront" style={{ fontSize: 9.5 }}>
                Front Camera
              </label>
              <select
                id="cfgCamFront"
                className="field"
                style={{ fontSize: 11, padding: '5px 7px' }}
                value={camPrefs.frontDeviceId}
                onChange={(e) => {
                  cameraManager.setFrontDevice(e.target.value);
                  setCamPrefs(cameraManager.getPrefs());
                }}
              >
                <option value="">Auto (Built-In)</option>
                {camDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-lbl" htmlFor="cfgCamSide" style={{ fontSize: 9.5 }}>
                Side (Logitech) Camera
              </label>
              <select
                id="cfgCamSide"
                className="field"
                style={{ fontSize: 11, padding: '5px 7px' }}
                value={camPrefs.sideDeviceId}
                onChange={(e) => {
                  cameraManager.setSideDevice(e.target.value);
                  setCamPrefs(cameraManager.getPrefs());
                }}
              >
                <option value="">Auto (External USB)</option>
                {camDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            paddingTop: 2,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label
              style={{
                fontSize: 12.5,
                color: '#cbd5e1',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => setAutoSpeak(e.target.checked)}
              />
              Speak replies in Speaking Mode
            </label>
            <label
              style={{
                fontSize: 12,
                color: '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={proactiveCopilot}
                onChange={(e) => setProactiveCopilot(e.target.checked)}
              />
              Proactive Mark 42 Co-Pilot alerts (Battery / CPU / Deadlines)
            </label>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 11 }}
              onClick={() => void handleTest()}
              disabled={testing}
            >
              <Wifi size={13} /> {testing ? 'Testing...' : 'Test Link'}
            </button>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 11 }}
              onClick={handleCopyPairingLink}
            >
              <Copy size={13} /> Copy Link
            </button>
            <button
              type="button"
              className={`btn-pill${qrOpen ? ' on' : ''}`}
              style={{ fontSize: 11 }}
              onClick={() => {
                if (!token.trim()) {
                  onToast('Enter your Access Token first to generate a QR code', 'warn');
                  return;
                }
                setQrOpen((v) => !v);
              }}
            >
              <QrCode size={13} /> QR
            </button>
          </div>
        </div>

        {(probe.n8n !== 'idle' || probe.laptop !== 'idle' || probe.vision !== 'idle') && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
            <span className={`tele-chip ${probe.n8n === 'ok' ? 'ok' : 'err'}`}>
              {probe.n8n === 'ok' ? <CheckCircle2 size={11} style={{ display: 'inline' }} /> : <XCircle size={11} style={{ display: 'inline' }} />}{' '}
              n8n Cloud
            </span>
            <span className={`tele-chip ${probe.laptop === 'ok' ? 'ok' : 'err'}`}>
              Laptop 8000: {probe.laptop === 'ok' ? 'Online' : 'Offline'}
            </span>
            <span className={`tele-chip ${probe.vision === 'ok' ? 'ok' : 'err'}`}>
              Vision 8010: {probe.vision === 'ok' ? 'Online' : 'Offline'}
            </span>
          </div>
        )}

        {qrOpen && qrDataUrl && (
          <div
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              textAlign: 'center',
            }}
          >
            <img
              src={qrDataUrl}
              alt="1-Tap Pairing QR Code"
              style={{
                width: 184,
                height: 184,
                borderRadius: 12,
                border: '1px solid rgba(var(--accent-rgb), 0.4)',
              }}
            />
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              Scan with iPad Air Camera or Android to auto-pair J.A.R.V.I.S. 2.0
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn-pill" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-pill on"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Connecting...' : 'Save & Connect'}
          </button>
        </div>
      </div>
    </div>
  );
}
