import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { FileText } from 'lucide-react';
import type { ChatMessage } from '../types/jarvis';

interface MarkdownMessageProps {
  message: ChatMessage;
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-([\w-]+)/.exec(className || '');
  const language = langMatch?.[1] || 'code';
  const rawCode = String(children).replace(/\n$/, '');

  const handleCopy = () => {
    void navigator.clipboard?.writeText(rawCode).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="code-wrap">
      <div className="code-head">
        <span>{language}</span>
        <button type="button" className="copy-btn" onClick={handleCopy}>
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <pre>
        <code className={className}>{rawCode}</code>
      </pre>
    </div>
  );
}

export function MarkdownMessage({ message }: MarkdownMessageProps) {
  const isJarvis = message.role === 'jarvis';
  const hasTelemetry =
    isJarvis &&
    Boolean(
      message.hudTag ||
        (message.apps && message.apps.length > 0) ||
        message.guardian?.decision ||
        message.execMs ||
        message.queuedOffline
    );

  return (
    <div className={`msg ${message.role}`}>
      <div className="bubble">
        {message.previewDataUrl && (
          <img src={message.previewDataUrl} alt="Visual capture" className="vision-thumb" />
        )}

        {isJarvis ? (
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={{
              a: ({ href, children }) => (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ),
              pre: ({ children }) => <>{children}</>,
              code: ({ className, children, ...rest }) => {
                const text = String(children ?? '');
                const isBlock = Boolean(className) || text.includes('\n');
                if (isBlock) {
                  return <CodeBlock className={className}>{children}</CodeBlock>;
                }
                return (
                  <code className={className} {...rest}>
                    {children}
                  </code>
                );
              },
            }}
          >
            {message.text}
          </ReactMarkdown>
        ) : (
          <div style={{ whiteSpace: 'pre-wrap' }}>{message.text}</div>
        )}

        {message.fileUrl && (
          <a
            href={message.fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pdf-card"
          >
            <FileText size={15} />
            <span>Open Generated File / PDF</span>
          </a>
        )}
      </div>

      {hasTelemetry && (
        <div className="telemetry-row">
          {message.hudTag && <span className="tele-chip">{message.hudTag}</span>}
          {message.apps?.map((app, i) => {
            const isErr = app.status === 'error' || app.status === 'blocked';
            return (
              <span key={`${app.name}_${i}`} className={`tele-chip ${isErr ? 'err' : 'ok'}`}>
                {app.name}
              </span>
            );
          })}
          {message.guardian?.decision && (
            <span
              className={`tele-chip ${message.guardian.decision === 'LOCKDOWN' ? 'err' : 'ok'}`}
            >
              Shield: {message.guardian.decision}
            </span>
          )}
          {typeof message.execMs === 'number' && message.execMs > 0 && (
            <span className="tele-chip">{Math.round(message.execMs)} ms</span>
          )}
          {message.queuedOffline && (
            <span className="tele-chip err">Queued Offline</span>
          )}
        </div>
      )}
    </div>
  );
}
