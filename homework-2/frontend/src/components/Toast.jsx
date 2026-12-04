/**
 * Toast notifications. Success/info toasts are announced politely; errors use
 * role="alert" and stay on screen longer. Every toast has a close button.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icon from './Icon';

const ToastContext = createContext(null);

const DURATION = { success: 4000, info: 4000, error: 7000 };
const ICON = { success: 'checkCircle', info: 'info', error: 'alert' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback((type, title, message) => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-3), { id, type, title, message }]);
    setTimeout(() => dismiss(id), DURATION[type]);
  }, [dismiss]);

  const toast = useMemo(() => ({
    success: (title, message) => show('success', title, message),
    error: (title, message) => show('error', title, message),
    info: (title, message) => show('info', title, message),
  }), [show]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-region" aria-live="polite" aria-relevant="additions">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            <Icon name={ICON[t.type]} size={20} className="toast-icon" />
            <div className="toast-body">
              <p className="toast-title">{t.title}</p>
              {t.message && <p className="toast-message">{t.message}</p>}
            </div>
            <button type="button" className="icon-btn" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
