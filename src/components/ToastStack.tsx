import { AnimatePresence, motion } from 'motion/react';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
  command?: string | null;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  const visible = toasts.slice(0, 3);
  if (visible.length === 0) return null;

  return (
    <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      <AnimatePresence initial={false}>
        {visible.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 18, scale: 0.96 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className={`toast-card toast-${toast.tone}`}
            role={toast.tone === 'error' ? 'alert' : 'status'}
          >
            <div className="toast-body">
              <p className="toast-msg">{toast.message.replace(/`/g, '')}</p>
              {toast.command && <code className="toast-cmd">$ {toast.command}</code>}
            </div>
            <button
              type="button"
              className="btn-icon toast-close"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
