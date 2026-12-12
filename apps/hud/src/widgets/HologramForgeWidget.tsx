import { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Code2,
  Copy,
  Expand,
  FolderOpen,
  Minimize2,
  Pencil,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  buildSandboxedDocument,
  deleteForgeAppFromLibrary,
  FORGE_PRESETS,
  loadSavedForgeApps,
  renameForgeAppInLibrary,
  saveForgeAppToLibrary,
} from '../services/forgePresets';
import type { ForgePresetId, SavedForgeApp } from '../types/jarvis';

interface HologramForgeWidgetProps {
  initialPreset?: ForgePresetId;
  customHtmlCode?: string;
  customTitle?: string;
  customPrompt?: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onPromptForge: (prompt: string) => void;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

type ForgeTab = ForgePresetId | 'custom' | 'library';

export function HologramForgeWidget({
  initialPreset,
  customHtmlCode,
  customTitle,
  customPrompt,
  expanded,
  onToggleExpand,
  onPromptForge,
  onToast,
}: HologramForgeWidgetProps) {
  const [tab, setTab] = useState<ForgeTab>(
    customHtmlCode ? 'custom' : initialPreset || 'projectile'
  );
  const [activeHtml, setActiveHtml] = useState<string>(customHtmlCode || '');
  const [activeTitle, setActiveTitle] = useState<string>(customTitle || 'Custom AI Widget');
  const [activePrompt, setActivePrompt] = useState<string>(customPrompt || '');
  const [showCode, setShowCode] = useState(false);
  const [forgeInput, setForgeInput] = useState('');
  const [library, setLibrary] = useState<SavedForgeApp[]>(() => loadSavedForgeApps());

  useEffect(() => {
    if (customHtmlCode) {
      setActiveHtml(customHtmlCode);
      setActiveTitle(customTitle || 'Forged Hologram App');
      setActivePrompt(customPrompt || '');
      setTab('custom');
    } else if (initialPreset) {
      setTab(initialPreset);
    }
  }, [customHtmlCode, customTitle, customPrompt, initialPreset]);

  const currentSrcDoc =
    tab === 'custom'
      ? buildSandboxedDocument(
          activeHtml ||
            `<div style="display:grid;place-items:center;height:100%;text-align:center;padding:24px;color:#94a3b8;"><div><h3 style="color:#ffae34;margin:0 0 8px;">J.A.R.V.I.S. HOLOGRAM FORGE</h3><p style="font-size:12.5px;margin:0;">Type any simulation or micro-app prompt below—e.g. <i>"Build a French verb quiz widget"</i> or <i>"Simulate Ohm's law circuit"</i>—and J.A.R.V.I.S. will compile it live here.</p></div></div>`
        )
      : tab !== 'library'
        ? FORGE_PRESETS[tab].html
        : '';

  const currentSourceText =
    tab === 'custom'
      ? activeHtml
      : tab !== 'library'
        ? FORGE_PRESETS[tab].html
        : '';

  const handleSaveToLibrary = () => {
    if (!activeHtml.trim() && tab === 'custom') {
      onToast('Forge an AI widget first before saving!', 'warn');
      return;
    }
    const codeToSave = tab === 'custom' ? activeHtml : FORGE_PRESETS[tab as ForgePresetId].html;
    const titleToSave =
      tab === 'custom' ? activeTitle : FORGE_PRESETS[tab as ForgePresetId].title;
    const updated = saveForgeAppToLibrary(titleToSave, activePrompt, codeToSave);
    setLibrary(updated);
    onToast(`Saved "${titleToSave}" to Forge Library`, 'ok');
  };

  const handleForgeSubmit = () => {
    const q = forgeInput.trim();
    if (!q) return;
    setForgeInput('');
    onPromptForge(
      `owner Aarav, use open_widget_forge to generate a self-contained interactive HTML/CSS/JS simulation or widget for: ${q}`
    );
  };

  return (
    <div className="forge-wrap">
      {/* Preset + Custom + Library Tabs */}
      <div className="hololab-strip">
        {(Object.keys(FORGE_PRESETS) as ForgePresetId[]).map((pid) => (
          <button
            key={pid}
            type="button"
            className={`btn-pill${tab === pid ? ' on' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 9px' }}
            onClick={() => {
              setTab(pid);
              setShowCode(false);
            }}
          >
            {FORGE_PRESETS[pid].shortLabel}
          </button>
        ))}

        <button
          type="button"
          className={`btn-pill${tab === 'custom' ? ' on' : ''}`}
          style={{ fontSize: 10.5, padding: '3px 9px' }}
          onClick={() => {
            setTab('custom');
            setShowCode(false);
          }}
        >
          <Sparkles size={11} /> AI Widget
        </button>

        <button
          type="button"
          className={`btn-pill${tab === 'library' ? ' on' : ''}`}
          style={{ fontSize: 10.5, padding: '3px 9px' }}
          onClick={() => {
            setTab('library');
            setShowCode(false);
          }}
        >
          <FolderOpen size={11} /> Library ({library.length})
        </button>
      </div>

      {/* Main Stage: Library OR Source Code OR Strictly Sandboxed Interactive Iframe */}
      {tab === 'library' ? (
        <div className={`forge-library${expanded ? ' expanded' : ''}`}>
          {library.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 12, textAlign: 'center', padding: 24 }}>
              No saved Forge apps yet. Generate a custom widget or click <b>Save</b> on any preset!
            </div>
          ) : (
            library.map((item) => (
              <div key={item.id} className="forge-lib-card">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text)' }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="btn-pill on"
                    style={{ fontSize: 10.5, padding: '3px 8px' }}
                    onClick={() => {
                      setActiveHtml(item.htmlCode);
                      setActiveTitle(item.title);
                      setActivePrompt(item.prompt);
                      setTab('custom');
                    }}
                  >
                    Run
                  </button>
                  <button
                    type="button"
                    className="btn-pill"
                    style={{ fontSize: 10.5, padding: '3px 7px' }}
                    onClick={() => {
                      const nextName = window.prompt('Rename Forge app:', item.title);
                      if (nextName) setLibrary(renameForgeAppInLibrary(item.id, nextName));
                    }}
                    title="Rename"
                  >
                    <Pencil size={11} />
                  </button>
                  <button
                    type="button"
                    className="btn-pill danger"
                    style={{ fontSize: 10.5, padding: '3px 7px' }}
                    onClick={() => setLibrary(deleteForgeAppFromLibrary(item.id))}
                    title="Delete"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : showCode ? (
        <div className={`forge-code-box${expanded ? ' expanded' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>
              SANDBOXED HTML/JS SOURCE
            </span>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 10, padding: '2px 8px' }}
              onClick={() => {
                void navigator.clipboard.writeText(currentSourceText);
                onToast('Source code copied!', 'ok');
              }}
            >
              <Copy size={11} /> Copy
            </button>
          </div>
          <pre className="forge-pre">{currentSourceText || '// No source generated yet.'}</pre>
        </div>
      ) : (
        <div className={`forge-frame-shell${expanded ? ' expanded' : ''}`}>
          <iframe
            title="J.A.R.V.I.S. Hologram Forge Sandbox"
            sandbox="allow-scripts"
            srcDoc={currentSrcDoc}
            className="forge-iframe"
          />
        </div>
      )}

      {/* Action Strip & Prompt Composer */}
      <div className="hololab-controls-row">
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            type="button"
            className="btn-pill"
            style={{ fontSize: 10.5, padding: '3px 9px' }}
            onClick={handleSaveToLibrary}
          >
            <BookmarkPlus size={11} /> Save
          </button>
          <button
            type="button"
            className={`btn-pill${showCode ? ' on' : ''}`}
            style={{ fontSize: 10.5, padding: '3px 9px' }}
            onClick={() => setShowCode((v) => !v)}
            disabled={tab === 'library'}
          >
            <Code2 size={11} /> {showCode ? 'Run View' : 'Code'}
          </button>
        </div>

        <button
          type="button"
          className="btn-pill"
          style={{ fontSize: 10.5, padding: '3px 8px' }}
          onClick={onToggleExpand}
        >
          {expanded ? <Minimize2 size={11} /> : <Expand size={11} />}
        </button>
      </div>

      <div className="forge-prompt-row">
        <input
          className="field"
          style={{ fontSize: 11.5, padding: '6px 10px' }}
          value={forgeInput}
          onChange={(e) => setForgeInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleForgeSubmit();
          }}
          placeholder="Forge a new simulation or widget (e.g. Ohm's Law, Chess Clock)..."
        />
        <button
          type="button"
          className="btn-pill on"
          style={{ fontSize: 11, padding: '6px 11px' }}
          onClick={handleForgeSubmit}
        >
          <Send size={11} /> Forge
        </button>
      </div>
    </div>
  );
}
