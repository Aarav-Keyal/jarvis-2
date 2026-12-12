import { useRef, type ChangeEvent, type KeyboardEvent } from 'react';
import { AudioLines, Camera, ImagePlus, Mic, Send } from 'lucide-react';

interface CommandDockProps {
  prompt: string;
  busy: boolean;
  recording: boolean;
  liveMode: boolean;
  onPromptChange: (value: string) => void;
  onSend: () => void;
  onCameraVision: () => void;
  onUploadPhoto: (file: File) => void;
  onMicTap: () => void;
  onToggleLive: () => void;
  fileInputTriggerRef?: { current: (() => void) | null };
}

/**
 * Zen Minimalist Floating Glass Command Capsule (Speaking & Texting):
 * Clean single-row bar: [ 🖼️ ] [ 📷 ] [ Ask J.A.R.V.I.S. ... ] [ 🎙️ ] [ ➤ ]
 * Zero permanent clutter chips; every feature activates via voice or Top-Right ✨ Features.
 */
export function CommandDock({
  prompt,
  busy,
  recording,
  liveMode,
  onPromptChange,
  onSend,
  onCameraVision,
  onUploadPhoto,
  onMicTap,
  onToggleLive,
  fileInputTriggerRef,
}: CommandDockProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  if (fileInputTriggerRef) {
    fileInputTriggerRef.current = () => fileInputRef.current?.click();
  }

  const handleTextareaChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.target;
    onPromptChange(el.value);
    el.style.height = 'auto';
    el.style.height = `${Math.min(100, el.scrollHeight)}px`;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onUploadPhoto(file);
  };

  return (
    <footer className="dock zen-dock">
      <div className="liquid-glass input-row">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        <button
          type="button"
          className="dock-btn"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          title="Upload Photo / Homework / Screenshot for Vision Analysis"
          aria-label="Upload Photo"
        >
          <ImagePlus size={17} />
        </button>

        <button
          type="button"
          className="dock-btn"
          disabled={busy}
          onClick={onCameraVision}
          title="Snap 1 Camera Frame (Vision Studio / Webcam / Phone)"
          aria-label="Camera Snap"
        >
          <Camera size={17} />
        </button>

        <textarea
          ref={textareaRef}
          className="prompt-textarea"
          rows={1}
          value={prompt}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          placeholder="Ask J.A.R.V.I.S..."
        />

        <button
          type="button"
          className={`dock-btn live-dock-btn${liveMode ? ' live-active' : ''}`}
          onClick={onToggleLive}
          title={liveMode ? 'End J.A.R.V.I.S. LIVE' : 'Start J.A.R.V.I.S. LIVE Continuous Conversation'}
          aria-label="Toggle J.A.R.V.I.S. LIVE"
        >
          <AudioLines size={17} />
        </button>

        <button
          type="button"
          className={`dock-btn${recording ? ' recording' : ''}`}
          onClick={onMicTap}
          title={recording ? 'Stop Listening' : 'Tap to Speak'}
          aria-label="Speak Command"
        >
          <Mic size={17} />
        </button>

        <button
          type="button"
          className="dock-btn primary"
          disabled={busy || !prompt.trim()}
          onClick={() => {
            onSend();
            if (textareaRef.current) {
              textareaRef.current.style.height = 'auto';
            }
          }}
          title="Send Command"
          aria-label="Send"
        >
          <Send size={16} />
        </button>
      </div>
    </footer>
  );
}
