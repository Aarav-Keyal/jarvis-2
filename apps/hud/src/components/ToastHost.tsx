import type { ToastItem } from '../types/jarvis';

interface ToastHostProps {
  toasts: ToastItem[];
}

export function ToastHost({ toasts }: ToastHostProps) {
  if (!toasts.length) return null;

  return (
    <div className="toast-host" role="status" aria-live="polite">
      {toasts.map((t) => {
        const borderColor =
          t.tone === 'err'
            ? 'rgba(239, 68, 68, 0.7)'
            : t.tone === 'ok'
              ? 'rgba(16, 232, 152, 0.65)'
              : undefined;

        return (
          <div key={t.id} className="toast-item" style={borderColor ? { borderColor } : undefined}>
            {t.message}
          </div>
        );
      })}
    </div>
  );
}
