import { useEffect, useRef } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { ChatMessage } from '../types/jarvis';
import { MarkdownMessage } from './MarkdownMessage';

interface TextingStageProps {
  visible: boolean;
  hudTag: string;
  subtitle: string;
  messages: ChatMessage[];
  onTapOrb: () => void;
  onExportMarkdown: () => void;
  onClearChat: () => void;
}

export function TextingStage({
  visible,
  hudTag,
  subtitle,
  messages,
  onTapOrb,
  onExportMarkdown,
  onClearChat,
}: TextingStageProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const el = scrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [messages.length, visible]);

  if (!visible) return null;

  return (
    <section className="texting-stage" aria-label="Texting Workspace">
      <div className="liquid-glass-warm texting-glass-box">
        <div className="mini-reactor-bar">
          <div className="mini-reactor-left">
            <div
              className="mini-orb"
              role="button"
              tabIndex={0}
              title="Tap to Speak"
              aria-label="Tap to Speak"
              onClick={onTapOrb}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onTapOrb();
                }
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '0.8px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {hudTag}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {subtitle}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 11, padding: '4px 9px' }}
              onClick={onExportMarkdown}
              title="Export chat transcript as Markdown"
            >
              <Download size={12} />
              <span className="hide-sm">Export .md</span>
            </button>
            <button
              type="button"
              className="btn-pill"
              style={{ fontSize: 11, padding: '4px 9px' }}
              onClick={onClearChat}
              title="Clear chat history"
            >
              <Trash2 size={12} />
              <span className="hide-sm">Clear</span>
            </button>
          </div>
        </div>

        <div className="chat-scroll" ref={scrollRef}>
          {messages.map((msg) => (
            <MarkdownMessage key={msg.id} message={msg} />
          ))}
        </div>
      </div>
    </section>
  );
}
