import { useState } from 'react';
import { CloudUpload, Copy, Trash2 } from 'lucide-react';

const SCRATCH_STORAGE_KEY = 'jarvis3_scratchpad_text';

interface ScratchpadWidgetProps {
  onSaveToVault: (content: string) => Promise<void>;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

export function ScratchpadWidget({ onSaveToVault, onToast }: ScratchpadWidgetProps) {
  const [text, setText] = useState(() => localStorage.getItem(SCRATCH_STORAGE_KEY) || '');
  const [saving, setSaving] = useState(false);

  const handleChange = (val: string) => {
    setText(val);
    localStorage.setItem(SCRATCH_STORAGE_KEY, val);
  };

  const handleCopy = () => {
    if (!text.trim()) return;
    void navigator.clipboard?.writeText(text).then(() => onToast('Copied scratchpad text!', 'ok'));
  };

  const handleSaveCloud = async () => {
    const clean = text.trim();
    if (!clean || saving) return;
    setSaving(true);
    try {
      await onSaveToVault(clean);
      onToast('Saved Scratchpad to Cloud Vault!', 'ok');
    } catch {
      onToast('Could not sync to Cloud Vault (check token)', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <textarea
        className="field"
        rows={6}
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        placeholder="Jot down quick formulas, thoughts, or reminders..."
        style={{ resize: 'vertical', minHeight: 118, fontSize: 12.5, lineHeight: 1.5 }}
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{text.length} chars</span>

        <div style={{ display: 'flex', gap: 5 }}>
          <button type="button" className="btn-pill" style={{ padding: '4px 8px', fontSize: 11 }} onClick={handleCopy} title="Copy All">
            <Copy size={12} />
          </button>
          <button
            type="button"
            className="btn-pill"
            style={{ padding: '4px 8px', fontSize: 11 }}
            onClick={() => handleChange('')}
            title="Clear"
          >
            <Trash2 size={12} />
          </button>
          <button
            type="button"
            className="btn-pill on"
            style={{ padding: '4px 10px', fontSize: 11 }}
            disabled={saving || !text.trim()}
            onClick={() => void handleSaveCloud()}
          >
            <CloudUpload size={12} /> {saving ? 'Saving...' : 'Save to Vault'}
          </button>
        </div>
      </div>
    </div>
  );
}
